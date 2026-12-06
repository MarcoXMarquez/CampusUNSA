"""Recoverable consumer for the versioned WhatsApp ingress queue."""

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import TypeVar
from uuid import uuid4

from pydantic import ValidationError
import redis as sync_redis
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.database import SessionLocal
from app.schemas.webhook import QueuedWhatsAppEvent
from app.services.messaging.gateway import MessagingGatewayProtocol
from app.services.messaging.otp_service import ChannelIdentifierConflictError, OTPService, OtpError
from app.services.messaging.telegram import QueuedTelegramTask
from app.services.tasks.task_parser import NLPTaskParserService
from app.services.tasks.whatsapp import TaskService, direct_sender_and_otp

logger = logging.getLogger(__name__)
Event = TypeVar("Event", QueuedWhatsAppEvent, QueuedTelegramTask)

_CLAIM = """
local now = tonumber(redis.call('TIME')[1])
local expired = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', now, 'LIMIT', 0, 1)[1]
local job
if expired then
    job = cjson.decode(expired)
    if job.attempt >= 3 then
        redis.call('LPUSH', KEYS[3], cjson.encode({reason='RETRIES_EXHAUSTED', event=job.raw}))
        redis.call('LTRIM', KEYS[3], 0, 499)
        redis.call('EXPIRE', KEYS[3], 604800)
        redis.call('ZREM', KEYS[2], expired)
        return false
    end
else
    local raw = redis.call('LINDEX', KEYS[1], -1)
    if not raw then
        return false
    end
    job = {raw=raw, attempt=0}
end
job.attempt = job.attempt + 1
job.claim_id = ARGV[1]
local member = cjson.encode(job)
redis.call('ZADD', KEYS[2], now + tonumber(ARGV[2]), member)
if expired then
    redis.call('ZREM', KEYS[2], expired)
else
    redis.call('RPOP', KEYS[1])
end
return member
"""

_RETRY = """
local now = tonumber(redis.call('TIME')[1])
return redis.call('ZADD', KEYS[1], 'XX', now + tonumber(ARGV[1]), ARGV[2])
"""

_DISCARD = """
if redis.call('ZSCORE', KEYS[1], ARGV[1]) then
    redis.call('LPUSH', KEYS[2], ARGV[2])
    redis.call('LTRIM', KEYS[2], 0, 499)
    redis.call('EXPIRE', KEYS[2], 604800)
    redis.call('ZREM', KEYS[1], ARGV[1])
end
"""


@dataclass(frozen=True)
class DeliveryClaim:
    member: str
    raw: str
    attempt: int


class WhatsAppTaskQueue:
    """Atomically claim records with expiring visibility and bounded retries."""

    def __init__(
        self, redis: Redis, *, namespace: str = "webhook:whatsapp", lease_seconds: int = 120
    ) -> None:
        self.redis = redis
        self.pending = f"{namespace}:pending"
        self.inflight = f"{namespace}:processing"
        self.dead_letter = f"{namespace}:processing-dead-letter"
        self.lease_seconds = lease_seconds

    async def claim(self) -> DeliveryClaim | None:
        member = await self.redis.eval(
            _CLAIM, 3, self.pending, self.inflight, self.dead_letter,
            uuid4().hex, self.lease_seconds,
        )
        if member is None:
            return None
        job = json.loads(member)
        return DeliveryClaim(member, job["raw"], job["attempt"])

    async def ack(self, claim: DeliveryClaim) -> None:
        await self.redis.zrem(self.inflight, claim.member)

    async def retry(self, claim: DeliveryClaim, *, delay_seconds: int) -> None:
        await self.redis.eval(_RETRY, 1, self.inflight, delay_seconds, claim.member)

    async def discard_invalid(self, claim: DeliveryClaim) -> None:
        await self.redis.eval(
            _DISCARD, 2, self.inflight, self.dead_letter, claim.member,
            '{"reason":"INVALID_QUEUE_RECORD"}',
        )


def _sync_redis() -> sync_redis.Redis:
    return sync_redis.Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=settings.REDIS_SOCKET_TIMEOUT_SECONDS,
        socket_timeout=settings.REDIS_SOCKET_TIMEOUT_SECONDS,
    )


def _verify_inbound_otp(recipient: str, code: str) -> str:
    redis_client = _sync_redis()
    try:
        with SessionLocal() as db:
            try:
                OTPService.verify_inbound_channel_otp(
                    db=db,
                    redis_client=redis_client,
                    channel="whatsapp",
                    identifier=recipient,
                    submitted_code=code,
                )
                return "Cuenta de CampusUNSA vinculada correctamente a este numero de WhatsApp."
            except ChannelIdentifierConflictError:
                return "Este numero de WhatsApp ya esta vinculado a otra cuenta institucional."
            except OtpError:
                return "Codigo de vinculacion invalido o vencido. Genera uno nuevo desde CampusUNSA."
    finally:
        redis_client.close()


def _process(
    event: QueuedWhatsAppEvent, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol
) -> None:
    otp_pair = direct_sender_and_otp(event)
    if otp_pair is not None:
        recipient, code = otp_pair
        reply = _verify_inbound_otp(recipient, code)
        asyncio.run(gateway.send_text(recipient, reply))
        return
    # This thread owns both its SQLAlchemy session and its outbound I/O.
    with SessionLocal() as db, _sync_redis() as redis:
        asyncio.run(TaskService(db, parser, gateway, redis=redis).create_from_whatsapp(event))


def _process_telegram(
    event: QueuedTelegramTask, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol,
) -> None:
    with SessionLocal() as db, _sync_redis() as redis:
        result = asyncio.run(TaskService(db, parser, gateway, redis=redis).create_from_telegram(
            event.update_id, str(event.chat_id), event.text, event.received_at,
        ))
    if result == "unlinked":
        asyncio.run(gateway.send_text(
            str(event.chat_id), "Vincula Telegram en CampusUNSA para guardar tus tareas.",
        ))


async def _process_claim(
    queue: WhatsAppTaskQueue,
    parser: NLPTaskParserService,
    gateway: MessagingGatewayProtocol,
    decode: Callable[[str], Event],
    handle: Callable[[Event, NLPTaskParserService, MessagingGatewayProtocol], None],
) -> bool:
    """Process one claimed record and acknowledge it only after its transaction commits."""
    claim = await queue.claim()
    if claim is None:
        return False
    try:
        event = decode(claim.raw)
    except ValidationError:
        await queue.discard_invalid(claim)
        return True
    try:
        await asyncio.to_thread(handle, event, parser, gateway)
    except Exception as error:
        logger.warning("Messaging task processing failed (%s)", type(error).__name__)
        await queue.retry(claim, delay_seconds=2 ** claim.attempt)
    else:
        await queue.ack(claim)
    return True


async def process_one(
    queue: WhatsAppTaskQueue, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol,
) -> bool:
    return await _process_claim(queue, parser, gateway, QueuedWhatsAppEvent.model_validate_json, _process)


async def process_telegram_one(
    queue: WhatsAppTaskQueue, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol,
) -> bool:
    return await _process_claim(
        queue, parser, gateway, QueuedTelegramTask.model_validate_json, _process_telegram,
    )


async def _run_task_worker(
    queue: WhatsAppTaskQueue,
    parser: NLPTaskParserService,
    gateway: MessagingGatewayProtocol,
    stopping: asyncio.Event,
    process: Callable[[WhatsAppTaskQueue, NLPTaskParserService, MessagingGatewayProtocol], Awaitable[bool]],
) -> None:
    """Poll for new or recoverable work until the application shuts down."""
    while not stopping.is_set():
        try:
            if await process(queue, parser, gateway):
                continue
        except RedisError as error:
            logger.warning("Messaging task queue unavailable (%s)", type(error).__name__)
        try:
            await asyncio.wait_for(stopping.wait(), timeout=1)
        except TimeoutError:
            pass


async def run_whatsapp_task_worker(
    queue: WhatsAppTaskQueue, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol,
    stopping: asyncio.Event,
) -> None:
    await _run_task_worker(queue, parser, gateway, stopping, process_one)


async def run_telegram_task_worker(
    queue: WhatsAppTaskQueue, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol,
    stopping: asyncio.Event,
) -> None:
    await _run_task_worker(queue, parser, gateway, stopping, process_telegram_one)
