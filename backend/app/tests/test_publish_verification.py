"""Exercise Quillwork publishing with HTTPX's offline transport."""
import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import httpx
import pytest

from app.core.database import SessionLocal
from app.core.security import encrypt
from app.models import LinkedInConnection, Post
from app.services import linkedin, scheduler
from app.tests.conftest import ORIGIN, signed_in


@pytest.fixture
async def queued(db, make_user):
    user = await make_user()
    now = datetime.now(UTC)
    post = Post(user_id=user.id, status="approved", text="A sample LinkedIn post", slot=now - timedelta(minutes=2))
    db.add(post)
    db.add(LinkedInConnection(user_id=user.id, sub="test", name="Test", access_token_enc=encrypt("fake"),
                              expires_at=now + timedelta(days=30)))
    await db.commit()
    return user, post, now


def mock_linkedin(monkeypatch, outcome):
    requests = []

    async def respond(req):
        assert req.method == "POST" and str(req.url) == "https://api.linkedin.com/rest/posts"
        requests.append(req)
        if isinstance(outcome, type) and issubclass(outcome, httpx.HTTPError):
            raise outcome("mock transport failure", request=req)
        if outcome == "cancel":
            raise asyncio.CancelledError
        code, headers = outcome
        return httpx.Response(code, headers=headers)

    def client(**kwargs):
        return httpx.AsyncClient(transport=httpx.MockTransport(respond), **kwargs)

    monkeypatch.setattr(linkedin, "httpx", SimpleNamespace(
        AsyncClient=client, HTTPError=httpx.HTTPError, ConnectTimeout=httpx.ConnectTimeout,
        ConnectError=httpx.ConnectError, PoolTimeout=httpx.PoolTimeout,
    ))
    return requests


async def test_scheduler_timeout_does_not_republish_and_accepts_confirmation(client, queued, monkeypatch):
    user, post, now = queued
    sent = mock_linkedin(monkeypatch, httpx.ReadTimeout)
    assert (await scheduler.tick(now=now)).needs_verification == 1
    assert (await scheduler.tick(now=now)).published == 0
    assert len(sent) == 1
    signed_in(client, user)
    api = f"/api/v1/posts/{post.id}"
    assert (await client.get("/api/v1/posts")).json()[0]["status"] == "needs_verification"
    for action in ("post_now", "approve", "skip", "reschedule", "regenerate"):
        assert (await client.post(f"{api}/{action}", headers=ORIGIN)).status_code >= 400
    bad = await client.post(f"{api}/confirm_published", headers=ORIGIN,
                            json={"linkedin_url": "https://linkedin.com.evil.example/feed/update/urn:li:share:9"})
    assert bad.status_code >= 400
    r = await client.post(f"{api}/confirm_published", headers=ORIGIN, json={
        "linkedin_url": "https://www.linkedin.com/posts/test-example-activity-123456-abc?tracking=1",
    })
    assert r.status_code == 200
    assert r.json()["post"]["linkedin_url"] == "https://www.linkedin.com/feed/update/urn:li:activity:123456/"
    assert (await client.get("/api/v1/posts", params={"view": "history"})).json()[0]["status"] == "published"
    assert len(sent) == 1


async def test_manual_post_requires_explicit_check_and_does_not_automatically_retry(client, queued, monkeypatch):
    user, post, now = queued
    sent = mock_linkedin(monkeypatch, (503, {}))
    signed_in(client, user)
    api = f"/api/v1/posts/{post.id}"
    r = await client.post(f"{api}/post_now", headers=ORIGIN)
    assert r.status_code == 200 and r.json()["post"]["status"] == "needs_verification"
    assert (await client.post(f"{api}/confirm_not_published", headers=ORIGIN)).status_code >= 400
    r = await client.post(f"{api}/confirm_not_published", headers=ORIGIN, json={"checked_not_published": True})
    assert r.status_code == 200 and r.json()["post"]["status"] == "draft" and r.json()["post"]["slot"] is None
    assert await scheduler.tick(now=now) == scheduler.TickResult()
    assert len(sent) == 1
    success = mock_linkedin(monkeypatch, (201, {"x-restli-id": "urn:li:share:88"}))
    r = await client.post(f"{api}/post_now", headers=ORIGIN)
    assert r.status_code == 200 and r.json()["post"]["status"] == "published"
    assert len(success) == 1


async def test_interrupted_publish_attempt_is_durable(db, queued, monkeypatch):
    _, post, now = queued
    mock_linkedin(monkeypatch, "cancel")
    with pytest.raises(asyncio.CancelledError):
        await scheduler._publish_one(SessionLocal, post.id, now)
    await db.refresh(post)
    assert post.status == "publishing"
    assert await scheduler.tick(now=now) == scheduler.TickResult()
    assert (await scheduler.tick(now=now + timedelta(minutes=11))).needs_verification == 1
    await db.refresh(post)
    assert post.status == "needs_verification"


@pytest.mark.parametrize(("outcome", "status"), [
    (httpx.ConnectTimeout, "failed"),
    ((401, {}), "failed"),
    ((429, {}), "failed"),
    ((201, {}), "needs_verification"),
    ((201, {"x-restli-id": "not-a-post-id"}), "needs_verification"),
    ((409, {}), "needs_verification"),
])
async def test_linkedin_create_outcomes(client, queued, monkeypatch, outcome, status):
    user, post, _ = queued
    mock_linkedin(monkeypatch, outcome)
    signed_in(client, user)
    r = await client.post(f"/api/v1/posts/{post.id}/post_now", headers=ORIGIN)
    assert r.status_code == 200 and r.json()["post"]["status"] == status
