"""Bounded inline webhook dispatch for serverless deployments with Redis retry fallback."""

import asyncio
import logging

from redis.asyncio import Redis

from app.api.v1.nlp import get_task_parser
from app.core.config import settings
from app.services.messaging.factory import (
    build_telegram_gateway,
    build_whatsapp_gateway,
    is_whatsapp_task_ingress_configured,
)
from app.services.messaging.webhook_queue import TELEGRAM_QUEUE_NAMESPACE
from app.services.messaging.whatsapp_worker import (
    WhatsAppTaskQueue,
    process_one,
    process_telegram_one,
)

logger = logging.getLogger(__name__)


async def dispatch_whatsapp_inbound(client: Redis) -> bool:
    """Process one queued WhatsApp task inline in serverless mode; leave retries in Redis on failure."""
    if not settings.is_serverless or not is_whatsapp_task_ingress_configured(settings):
        return False
    gateway = build_whatsapp_gateway(settings)
    if gateway is None:
        return False
    queue = WhatsAppTaskQueue(client)
    try:
        async with asyncio.timeout(settings.SERVERLESS_INLINE_TIMEOUT_SECONDS):
            return await process_one(queue, get_task_parser(), gateway)
    except Exception as error:
        logger.warning("Serverless WhatsApp inline dispatch deferred (%s)", type(error).__name__)
        return False


async def dispatch_telegram_inbound(client: Redis) -> bool:
    """Process one queued Telegram task inline in serverless mode; leave retries in Redis on failure."""
    if not settings.is_serverless:
        return False
    gateway = build_telegram_gateway(settings)
    if gateway is None:
        return False
    queue = WhatsAppTaskQueue(client, namespace=TELEGRAM_QUEUE_NAMESPACE)
    try:
        async with asyncio.timeout(settings.SERVERLESS_INLINE_TIMEOUT_SECONDS):
            return await process_telegram_one(queue, get_task_parser(), gateway)
    except Exception as error:
        logger.warning("Serverless Telegram inline dispatch deferred (%s)", type(error).__name__)
        return False
