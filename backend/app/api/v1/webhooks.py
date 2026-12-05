"""US-09 fast, authenticated Evolution webhook ingestion."""

import asyncio
import hashlib
import hmac
import json
import logging
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import JsonValue, ValidationError
from starlette.concurrency import run_in_threadpool
from redis import Redis as SyncRedis
from redis.asyncio import Redis
from sqlalchemy.orm import Session
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis
from app.services.messaging.dispatch import (
    dispatch_telegram_inbound,
    dispatch_whatsapp_inbound,
)
from app.services.messaging.telegram import (
    TelegramReply,
    TelegramUpdate,
    build_telegram_reply,
    get_telegram_task,
)
from app.services.messaging.whatsapp_cloud import CloudWebhook, valid_challenge
from app.schemas.webhook import (
    DeadLetterWebhook,
    EvolutionMessageEvent,
    QueuedWhatsAppEvent,
    WebhookAcknowledgment,
)
from app.services.messaging.webhook_queue import (
    DEAD_LETTER_QUEUE,
    enqueue_event,
    enqueue_telegram_task,
    get_webhook_redis,
)

logger = logging.getLogger(__name__)
router = APIRouter()
MAX_BODY_BYTES = 256 * 1024
QUEUE_TIMEOUT_SECONDS = (
    2.0
    if settings.REDIS_URL.startswith("rediss://")
    else settings.WEBHOOK_QUEUE_TIMEOUT_SECONDS
)
_SENSITIVE_FIELDS = frozenset(
    {"apikey", "api_key", "authorization", "password", "secret", "token", "headers"}
)


async def require_webhook_key(apikey: Annotated[str | None, Header()] = None) -> None:
    """Reject unauthenticated requests before reading or validating their body."""
    expected = settings.EVOLUTION_WEBHOOK_API_KEY.get_secret_value()
    if settings.WHATSAPP_PROVIDER != "evolution" or not expected:
        raise HTTPException(
            503,
            detail={
                "code": "WEBHOOK_NOT_CONFIGURED",
                "message": "Webhook authentication is not configured.",
            },
        )
    if apikey is None or not hmac.compare_digest(
        apikey.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(
            401,
            detail={
                "code": "INVALID_WEBHOOK_KEY",
                "message": "A valid webhook API key is required.",
            },
        )


def redact_payload(value: JsonValue) -> JsonValue:
    """Avoid persisting provider authentication metadata in processing queues."""
    if isinstance(value, dict):
        return {
            key: redact_payload(item)
            for key, item in value.items()
            if key.lower() not in _SENSITIVE_FIELDS
        }
    if isinstance(value, list):
        return [redact_payload(item) for item in value]
    return value


def reject_nonfinite(value: str) -> None:
    """JSON NaN and Infinity are invalid payload values."""
    raise ValueError("Non-finite JSON number")


@router.post(
    "/whatsapp",
    response_model=WebhookAcknowledgment,
    dependencies=[Depends(require_webhook_key)],
)
async def receive_whatsapp_webhook(
    request: Request,
    client: Annotated[Redis, Depends(get_webhook_redis)],
) -> WebhookAcknowledgment:
    """Acknowledge only events persisted in Redis, without running NLP inline."""
    body = bytearray()
    try:
        async with asyncio.timeout(settings.BODY_READ_TIMEOUT_SECONDS):
            async for chunk in request.stream():
                if len(body) + len(chunk) > MAX_BODY_BYTES:
                    raise HTTPException(
                        413,
                        detail={
                            "code": "WEBHOOK_TOO_LARGE",
                            "message": "Webhook exceeds the 256 KiB limit.",
                        },
                    )

                body.extend(chunk)
    except TimeoutError as exc:
        raise HTTPException(
            408,
            detail={
                "code": "REQUEST_TIMEOUT",
                "message": "Webhook request body read timed out.",
            },
        ) from exc

    received_at = datetime.now(timezone.utc)
    try:
        raw: JsonValue = json.loads(body, parse_constant=reject_nonfinite)
        payload = redact_payload(raw)
    except (ValueError, UnicodeError, RecursionError):
        # Invalid JSON cannot be reliably redacted. Keep a digest for correlation.
        dead_letter = DeadLetterWebhook(
            received_at=received_at,
            reason="INVALID_JSON",
            body_sha256=hashlib.sha256(body).hexdigest(),
        )
    else:
        event_name = payload.get("event") if isinstance(payload, dict) else None
        if (
            isinstance(event_name, str)
            and event_name.lower().replace("_", ".") != "messages.upsert"
        ):
            return WebhookAcknowledgment(status="ignored")
        try:
            event = EvolutionMessageEvent.model_validate(payload)
            if event.instance != settings.EVOLUTION_INSTANCE_NAME:
                raise ValueError("Unexpected Evolution instance")
        except (ValidationError, ValueError):
            dead_letter = DeadLetterWebhook(
                received_at=received_at,
                reason="INVALID_PAYLOAD",
                payload=payload,
            )
        else:
            if event.data.key.fromMe:
                return WebhookAcknowledgment(status="ignored")
            try:
                async with asyncio.timeout(QUEUE_TIMEOUT_SECONDS):
                    queued = await enqueue_event(
                        client,
                        QueuedWhatsAppEvent(received_at=received_at, payload=event),
                    )
            except (RedisError, TimeoutError) as exc:
                raise queue_unavailable(exc) from None
            if queued:
                await dispatch_whatsapp_inbound(client)
            return WebhookAcknowledgment(status="queued" if queued else "duplicate")

    try:
        async with asyncio.timeout(QUEUE_TIMEOUT_SECONDS):
            await client.lpush(DEAD_LETTER_QUEUE, dead_letter.model_dump_json())
            await client.ltrim(DEAD_LETTER_QUEUE, 0, 499)
            await client.expire(DEAD_LETTER_QUEUE, 604800)
    except (RedisError, TimeoutError) as exc:
        raise queue_unavailable(exc) from None
    return WebhookAcknowledgment(status="dead_lettered")


def queue_unavailable(error: Exception) -> HTTPException:
    logger.warning("Webhook Redis admission failed (%s)", type(error).__name__)
    return HTTPException(
        503,
        headers={"Retry-After": "1"},
        detail={
            "code": "WEBHOOK_QUEUE_UNAVAILABLE",
            "message": "The webhook queue is unavailable. Retry the delivery.",
        },
    )


@router.get("/whatsapp-cloud", response_class=PlainTextResponse)
async def verify_whatsapp_cloud_webhook(
    mode: Annotated[str, Query(alias="hub.mode")] = "",
    challenge: Annotated[str, Query(alias="hub.challenge")] = "",
    token: Annotated[str, Query(alias="hub.verify_token")] = "",
) -> str:
    expected = settings.WHATSAPP_CLOUD_VERIFY_TOKEN.get_secret_value()
    if settings.WHATSAPP_PROVIDER != "cloud" or not expected:
        raise HTTPException(503, detail="WhatsApp Cloud webhook is not configured.")
    if mode != "subscribe" or not valid_challenge(challenge) or not hmac.compare_digest(token.encode(), expected.encode()):
        raise HTTPException(403, detail="WhatsApp Cloud verification failed.")
    return challenge


@router.post("/whatsapp-cloud")
async def receive_whatsapp_cloud_webhook(
    request: Request,
    client: Annotated[Redis, Depends(get_webhook_redis)],
    signature: Annotated[str, Header(alias="X-Hub-Signature-256")] = "",
) -> dict[str, bool]:
    secret = settings.WHATSAPP_CLOUD_APP_SECRET.get_secret_value()
    phone_id = settings.WHATSAPP_CLOUD_PHONE_ID
    if settings.WHATSAPP_PROVIDER != "cloud" or not secret or not phone_id:
        raise HTTPException(503, detail="WhatsApp Cloud webhook is not configured.")
    body = bytearray()
    try:
        async with asyncio.timeout(settings.BODY_READ_TIMEOUT_SECONDS):
            async for chunk in request.stream():
                if len(body) + len(chunk) > MAX_BODY_BYTES:
                    raise HTTPException(413, detail="WhatsApp Cloud payload exceeds the 256 KiB limit.")
                body.extend(chunk)
    except TimeoutError:
        raise HTTPException(408, detail="WhatsApp Cloud request body read timed out.") from None
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature.encode(), f"sha256={expected}".encode()):
        raise HTTPException(401, detail="Invalid WhatsApp Cloud signature.")
    try:
        events = CloudWebhook.model_validate_json(body).inbound_events(phone_id, datetime.now(timezone.utc))
    except ValidationError:
        raise HTTPException(422, detail="Invalid WhatsApp Cloud payload.") from None
    queued_count = 0
    try:
        async with asyncio.timeout(QUEUE_TIMEOUT_SECONDS):
            for event in events:
                if await enqueue_event(client, event):
                    queued_count += 1
    except (RedisError, TimeoutError) as error:
        raise queue_unavailable(error) from None
    for _ in range(min(queued_count, 5)):
        await dispatch_whatsapp_inbound(client)
    return {"ok": True}


async def require_telegram_secret(
    supplied: Annotated[str | None, Header(alias="X-Telegram-Bot-Api-Secret-Token")] = None,
) -> None:
    expected = settings.TELEGRAM_WEBHOOK_SECRET.get_secret_value()
    if not expected:
        raise HTTPException(503, detail="Telegram webhook is not configured.")
    if supplied is None or not hmac.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(401, detail="Invalid Telegram webhook secret.")


@router.post("/telegram", dependencies=[Depends(require_telegram_secret)])
async def receive_telegram_webhook(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    redis: Annotated[SyncRedis, Depends(get_redis)],
    client: Annotated[Redis, Depends(get_webhook_redis)],
) -> TelegramReply | dict[str, bool]:
    body = bytearray()
    try:
        async with asyncio.timeout(settings.BODY_READ_TIMEOUT_SECONDS):
            async for chunk in request.stream():
                if len(body) + len(chunk) > MAX_BODY_BYTES:
                    raise HTTPException(413, detail="Telegram update exceeds the 256 KiB limit.")
                body.extend(chunk)
    except TimeoutError:
        raise HTTPException(408, detail="Telegram request body read timed out.") from None
    try:
        update = TelegramUpdate.model_validate_json(body)
    except ValidationError:
        raise HTTPException(422, detail="Invalid Telegram update.") from None
    task = get_telegram_task(update, datetime.now(timezone.utc))
    if task is not None:
        if not settings.TELEGRAM_BOT_TOKEN.get_secret_value():
            raise HTTPException(503, detail="Telegram task delivery is not configured.")
        try:
            async with asyncio.timeout(QUEUE_TIMEOUT_SECONDS):
                queued = await enqueue_telegram_task(client, task)
        except (RedisError, TimeoutError) as exc:
            raise queue_unavailable(exc) from None
        if queued:
            await dispatch_telegram_inbound(client)
        return {"ok": True}

    reply = await run_in_threadpool(build_telegram_reply, update, db, redis)
    return reply if reply is not None else {"ok": True}
