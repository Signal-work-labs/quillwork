"""Slack webhook endpoints: per-user URL token routes signed interactions and DM events."""
import hashlib
import json
import time
import urllib.parse

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decrypt
from app.models import SlackDelivery, User
from app.services import slack as svc

router = APIRouter(prefix="/slack", tags=["slack"])


async def _verified_user(webhook_token: str, request: Request, db: AsyncSession) -> tuple[User, bytes]:
    user = (await db.execute(select(User).where(User.slack_webhook_token == webhook_token))).scalar_one_or_none()
    if not user or not user.slack_signing_secret_enc:
        raise HTTPException(401, "Bad Slack signature")
    buffer = bytearray()
    async for chunk in request.stream():
        if len(buffer) + len(chunk) > 256 * 1024:
            raise HTTPException(413, "Slack payload too large")
        buffer.extend(chunk)
    body = bytes(buffer)
    if not svc.verify_signature(decrypt(user.slack_signing_secret_enc), request.headers, body):
        raise HTTPException(401, "Bad Slack signature")
    return user, body



async def _claim_delivery(db: AsyncSession, user_id: int, route: str, identity: bytes) -> bool:
    # Deduplicate authenticated deliveries in the DB across all workers. Retain beyond the signature window.
    fingerprint = hashlib.sha256(f"{user_id}:{route}:".encode() + identity).hexdigest()
    now = int(time.time())
    await db.execute(delete(SlackDelivery).where(SlackDelivery.expires_at <= now))
    inserted = await db.scalar(insert(SlackDelivery).values(
        fingerprint=fingerprint, expires_at=now + 60 * 60
    ).on_conflict_do_nothing().returning(SlackDelivery.fingerprint))
    await db.commit()
    return inserted is not None


@router.post("/{webhook_token}/actions")
async def slack_actions(
    webhook_token: str, request: Request, background: BackgroundTasks, db: AsyncSession = Depends(get_db)
):
    user, body = await _verified_user(webhook_token, request, db)
    try:
        payload = json.loads(urllib.parse.parse_qs(body.decode()).get("payload", ["{}"])[0])
    except ValueError:
        raise HTTPException(400, "Bad payload") from None
    if not isinstance(payload, dict):
        raise HTTPException(400, "Bad payload")
    if await _claim_delivery(db, user.id, "actions", body):
        background.add_task(svc.handle_interaction, user.id, payload)
    return Response(status_code=200)


@router.post("/{webhook_token}/events")
async def slack_events(
    webhook_token: str, request: Request, background: BackgroundTasks, db: AsyncSession = Depends(get_db)
):
    user, body = await _verified_user(webhook_token, request, db)
    try:
        payload = json.loads(body.decode())
    except ValueError:
        raise HTTPException(400, "Bad payload") from None
    if not isinstance(payload, dict):
        raise HTTPException(400, "Bad payload")
    if payload.get("type") == "url_verification":
        return {"challenge": payload.get("challenge", "")}
    if request.headers.get("x-slack-retry-num"):
        return {"ok": True}
    if payload.get("type") == "event_callback":
        event_id = payload.get("event_id")
        identity = event_id.encode() if isinstance(event_id, str) and event_id else body
        if await _claim_delivery(db, user.id, "events", identity):
            background.add_task(svc.handle_event, user.id, payload)
    return {"ok": True}
