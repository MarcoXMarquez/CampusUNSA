"""Asynchronous Redis producer with atomic 24-hour delivery deduplication."""

from collections.abc import AsyncIterator
from hashlib import sha256

from fastapi import Request
from redis.asyncio import Redis

from app.core.config import settings
from app.core.redis import create_async_redis
from app.schemas.webhook import QueuedWhatsAppEvent
from app.services.messaging.telegram import QueuedTelegramTask

TELEGRAM_QUEUE_NAMESPACE = "webhook:telegram"
PENDING_QUEUE = "webhook:whatsapp:pending"
DEAD_LETTER_QUEUE = "webhook:whatsapp:dead-letter"
DEDUPLICATION_TTL_SECONDS = 86400

# Push first so an invalid queue type cannot leave an event marked as delivered.
# Redis executes the script atomically, including against concurrent deliveries.
ENQUEUE_EVENT = """
if redis.call('EXISTS', KEYS[2]) == 1 then
    return 0
end
redis.call('LPUSH', KEYS[1], ARGV[1])
redis.call('SET', KEYS[2], '1', 'EX', ARGV[2])
return 1
"""


async def get_webhook_redis(request: Request) -> AsyncIterator[Redis]:
    """Yield the app-scoped async pool in server mode or a loop-safe client in serverless mode."""
    if not settings.is_serverless and hasattr(request.app.state, "webhook_redis"):
        yield request.app.state.webhook_redis
        return
    client = create_async_redis(settings)
    try:
        yield client
    finally:
        await client.aclose()


async def enqueue_event(client: Redis, event: QueuedWhatsAppEvent) -> bool:
    """Store a message once even when Evolution retries its webhook delivery."""
    payload = event.payload
    key = payload.data.key
    identity = "\0".join((payload.instance, key.remoteJid, key.id))
    digest = sha256(identity.encode("utf-8")).hexdigest()
    result = await client.eval(
        ENQUEUE_EVENT,
        2,
        PENDING_QUEUE,
        f"webhook:event:{digest}",
        event.model_dump_json(),
        DEDUPLICATION_TTL_SECONDS,
    )
    return result == 1


async def enqueue_telegram_task(client: Redis, event: QueuedTelegramTask) -> bool:
    """Persist a private task message before acknowledging its Telegram update."""
    result = await client.eval(
        ENQUEUE_EVENT,
        2,
        f"{TELEGRAM_QUEUE_NAMESPACE}:pending",
        f"{TELEGRAM_QUEUE_NAMESPACE}:event:{event.update_id}",
        event.model_dump_json(),
        DEDUPLICATION_TTL_SECONDS,
    )
    return result == 1
