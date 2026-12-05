"""Redis-locked, time-bounded sweep for reminders, ticket notices, and queued webhook retries."""

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from uuid import uuid4

from pydantic import BaseModel
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.api.v1.nlp import get_task_parser
from app.core.config import settings
from app.services.messaging.factory import (
    build_telegram_gateway,
    build_whatsapp_gateway,
    is_whatsapp_reminders_enabled,
    is_whatsapp_task_ingress_configured,
)
from app.services.messaging.gateway import EvolutionWhatsAppGateway
from app.services.messaging.task_reminders import _delivery_cycle as run_reminder_once
from app.services.messaging.web_push import build_web_push_sender
from app.services.messaging.web_push_reminders import run_web_push_reminder_once
from app.services.messaging.webhook_queue import TELEGRAM_QUEUE_NAMESPACE
from app.services.messaging.whatsapp_worker import (
    WhatsAppTaskQueue,
    process_one,
    process_telegram_one,
)
from app.services.ticket_notifications import run_delivery_cycle as run_ticket_notice_once

logger = logging.getLogger(__name__)
DISPATCH_LOCK_KEY = "jobs:dispatch:lock"
DISPATCH_LOCK_TTL_SECONDS = 55

_RELEASE_LOCK = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
"""


class DispatchSummary(BaseModel):
    acquired_lock: bool
    telegram_tasks: int = 0
    whatsapp_tasks: int = 0
    telegram_reminders: int = 0
    whatsapp_reminders: int = 0
    web_push_reminders: int = 0
    ticket_notices: int = 0
    elapsed_ms: int = 0


async def _drain_step(
    operation: Callable[[], Awaitable[bool]],
    limit: int,
    deadline: float,
    label: str,
) -> int:
    processed = 0
    while processed < limit and time.monotonic() < deadline:
        try:
            did_work = await operation()
        except Exception as error:
            logger.warning("Scheduled dispatch step %s failed (%s)", label, type(error).__name__)
            break
        if not did_work:
            break
        processed += 1
    return processed


async def run_scheduled_dispatch(client: Redis) -> DispatchSummary:
    """Acquire a short Redis mutex and drain due reminders, tickets, and queued retries."""
    started = time.monotonic()
    owner = uuid4().hex
    try:
        acquired = bool(await client.set(DISPATCH_LOCK_KEY, owner, nx=True, ex=DISPATCH_LOCK_TTL_SECONDS))
    except RedisError as error:
        logger.warning("Scheduled dispatch lock unavailable (%s)", type(error).__name__)
        return DispatchSummary(acquired_lock=False, elapsed_ms=int((time.monotonic() - started) * 1000))

    if not acquired:
        return DispatchSummary(acquired_lock=False, elapsed_ms=int((time.monotonic() - started) * 1000))

    summary = DispatchSummary(acquired_lock=True)
    max_items = settings.INTERNAL_DISPATCH_MAX_ITEMS
    deadline = started + settings.INTERNAL_DISPATCH_TIME_BUDGET_SECONDS

    def remaining() -> int:
        total = (
            summary.telegram_tasks
            + summary.whatsapp_tasks
            + summary.telegram_reminders
            + summary.whatsapp_reminders
            + summary.web_push_reminders
            + summary.ticket_notices
        )
        return max(0, max_items - total)

    try:
        parser = get_task_parser()
        telegram_gateway = build_telegram_gateway(settings)
        whatsapp_gateway = build_whatsapp_gateway(settings)

        if telegram_gateway is not None:
            tg_queue = WhatsAppTaskQueue(client, namespace=TELEGRAM_QUEUE_NAMESPACE)
            summary.telegram_tasks = await _drain_step(
                lambda: process_telegram_one(tg_queue, parser, telegram_gateway),
                remaining(),
                deadline,
                "telegram_tasks",
            )

        if whatsapp_gateway is not None and is_whatsapp_task_ingress_configured(settings):
            wa_queue = WhatsAppTaskQueue(client)
            summary.whatsapp_tasks = await _drain_step(
                lambda: process_one(wa_queue, parser, whatsapp_gateway),
                remaining(),
                deadline,
                "whatsapp_tasks",
            )

        if telegram_gateway is not None and settings.TASK_REMINDERS_ENABLED:
            summary.telegram_reminders = await _drain_step(
                lambda: asyncio.to_thread(run_reminder_once, telegram_gateway, "telegram"),
                remaining(),
                deadline,
                "telegram_reminders",
            )

        if whatsapp_gateway is not None and is_whatsapp_reminders_enabled(whatsapp_gateway, settings):
            summary.whatsapp_reminders = await _drain_step(
                lambda: asyncio.to_thread(run_reminder_once, whatsapp_gateway, "whatsapp"),
                remaining(),
                deadline,
                "whatsapp_reminders",
            )

        if isinstance(whatsapp_gateway, EvolutionWhatsAppGateway):
            summary.ticket_notices = await _drain_step(
                lambda: asyncio.to_thread(run_ticket_notice_once, whatsapp_gateway),
                remaining(),
                deadline,
                "ticket_notices",
            )

        web_push_sender = build_web_push_sender(settings)
        if web_push_sender is not None and settings.TASK_REMINDERS_ENABLED:
            summary.web_push_reminders = await _drain_step(
                lambda: asyncio.to_thread(run_web_push_reminder_once, web_push_sender),
                remaining(),
                deadline,
                "web_push_reminders",
            )
    finally:
        try:
            await client.eval(_RELEASE_LOCK, 1, DISPATCH_LOCK_KEY, owner)
        except RedisError:
            pass

    summary.elapsed_ms = int((time.monotonic() - started) * 1000)
    return summary
