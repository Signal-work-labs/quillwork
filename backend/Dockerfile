# syntax=docker/dockerfile:1
# Official Python 3.13.18, same interpreter version as the prior Debian image.
# Both runtime and tests use the same image and signed Alpine package updates.
FROM python:3.13.18-alpine3.24@sha256:9ef1a599f863231c3d91e941389bfdc4a2d6070557243d54df1a4e57015b960e AS base
RUN apk upgrade --no-cache && apk add --no-cache tzdata \
    && addgroup -g 1000 quill && adduser -D -u 1000 -G quill quill \
    && mkdir -p /data && chown quill:quill /data

FROM base AS build
COPY --from=ghcr.io/astral-sh/uv:0.11@sha256:77280f2f771df71f90786c314fe1bbc1e023feac652969bbf139c280babf2eb7 /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY app ./app
COPY alembic ./alembic
COPY alembic.ini ./
RUN uv sync --frozen --no-dev

FROM base AS runtime
WORKDIR /app
COPY --from=build --chown=quill:quill /app /app
USER quill
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 DATA_DIR=/data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"
# Migrations first, so a new image never runs against an old schema.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]

# CI-only target inherits the exact candidate runtime and adds locked test tooling.
FROM runtime AS test
USER root
COPY --from=build /usr/local/bin/uv /usr/local/bin/uv
RUN UV_NO_CACHE=1 UV_LINK_MODE=copy uv sync --frozen --all-groups \
    && chown -R quill:quill /app
USER quill

# Default deploy target: never ship the CI-only tools.
FROM runtime AS production
