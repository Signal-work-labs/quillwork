"""Reading a link a user put in an idea. Users choose the URL, so the server must never be steered at internal addresses."""
import asyncio
import ipaddress
import socket
import urllib.parse

import httpx

from app.services.writing import URL, page_text

MAX_BYTES, MAX_REDIRECTS = 2_000_000, 3


async def _public_host(host: str, port: int) -> list[str]:
    """Raise unless every address the host resolves to is public (no loopback, private, link-local, metadata, ...)."""
    try:
        infos = await asyncio.wait_for(asyncio.to_thread(socket.getaddrinfo, host, port, type=socket.SOCK_STREAM), timeout=5)
    except (OSError, TimeoutError):
        raise ValueError(f"cannot resolve {host}") from None
    addresses = []
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if not ip.is_global or ip.is_multicast or ip.is_reserved or getattr(ip, "scope_id", None):
            raise ValueError(f"{host} is not a public address")
        if str(ip) not in addresses:
            addresses.append(str(ip))
    if not addresses:
        raise ValueError("no public address found")
    return addresses


async def check_url(url: str) -> list[str]:
    u = urllib.parse.urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname or u.username is not None or u.password is not None:
        raise ValueError("only http and https links")
    if u.port not in (None, 80, 443):
        raise ValueError("only standard web ports")
    return await _public_host(u.hostname, u.port or (443 if u.scheme == "https" else 80))


class _PinnedTransport(httpx.AsyncBaseTransport):
    def __init__(self, inner: httpx.AsyncBaseTransport | None = None):
        self.inner = inner or httpx.AsyncHTTPTransport(
            trust_env=False, limits=httpx.Limits(max_connections=10, max_keepalive_connections=0)
        )

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        addresses = await check_url(str(request.url))
        # Never resolve again at connect time. HTTP Host and certificate identity stay on the original name.
        host = request.url.raw_host.decode("ascii")
        for ip in addresses[:2]:
            wire = httpx.Request(
                request.method, request.url.copy_with(host=ip), headers=request.headers, stream=request.stream,
                extensions={**request.extensions, "sni_hostname": host},
            )
            try:
                return await self.inner.handle_async_request(wire)
            except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
                failure = exc
        raise failure

    async def aclose(self) -> None:
        await self.inner.aclose()


async def read_link(url: str, transport: httpx.AsyncBaseTransport | None = None) -> str:
    headers = {"User-Agent": "Mozilla/5.0 (compatible; Quillwork/1.0)", "Accept-Encoding": "identity"}
    async with httpx.AsyncClient(timeout=15, follow_redirects=False, trust_env=False,
                                 transport=_PinnedTransport(transport), headers=headers) as client:
        for _ in range(MAX_REDIRECTS + 1):
            async with client.stream("GET", url) as r:
                if r.is_redirect:
                    url = urllib.parse.urljoin(url, r.headers.get("location", ""))
                    continue  # every hop is checked again
                r.raise_for_status()
                kind = r.headers.get("content-type", "").split(";")[0].strip().lower()
                if kind not in ("text/html", "text/plain", "application/xhtml+xml"):
                    raise ValueError(f"not a web page ({kind or 'unknown type'})")
                if r.headers.get("content-encoding", "identity").lower() != "identity":
                    raise ValueError("compressed response not supported")
                raw = bytearray()
                async for chunk in r.aiter_bytes(chunk_size=65536):
                    raw.extend(chunk[:MAX_BYTES - len(raw)])
                    if len(raw) >= MAX_BYTES:
                        break
                text = raw.decode(r.encoding or "utf-8", errors="replace")
                break
        else:
            raise ValueError("too many redirects")
    text = text[:8000] if kind == "text/plain" else page_text(text)
    if len(text) < 500:
        raise ValueError("page has almost no readable text")
    return text


async def link_source(idea: str | None) -> tuple[str, str | None] | None:
    """(url, page text or None) for the first link in an idea; None when it has no link. Failures just drop the text."""
    m = idea and URL.search(idea)
    if not m:
        return None
    url = m[0].rstrip(".,;:!?)]'\"")
    try:
        return url, await read_link(url)
    except (ValueError, httpx.HTTPError):  # unreadable or refused: write from the note alone
        return url, None
