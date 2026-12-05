"""Application lifespan factory supporting long-lived servers and stateless serverless runtimes."""

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
import sys
from typing import Any

from fastapi import FastAPI

from app.api.v1.nlp import get_task_parser
from app.core.config import Settings, settings
from app.core.redis import create_async_redis
from app.services.messaging.factory import (
    build_telegram_gateway,
    build_whatsapp_gateway,
    is_whatsapp_reminders_enabled,
    is_whatsapp_task_ingress_configured,
)
from app.services.messaging.gateway import EvolutionWhatsAppGateway
from app.services.messaging.task_reminders import run_task_reminder_worker
from app.services.messaging.web_push import build_web_push_sender
from app.services.messaging.web_push_reminders import run_web_push_reminder_worker
from app.services.messaging.webhook_queue import TELEGRAM_QUEUE_NAMESPACE
from app.services.messaging.whatsapp_worker import (
    WhatsAppTaskQueue,
    run_telegram_task_worker,
    run_whatsapp_task_worker,
)
from app.services.ticket_notifications import run_ticket_notice_worker

LifespanFactory = Callable[[FastAPI], AbstractAsyncContextManager[None]]


def _resolve_hook(name: str, default: Any) -> Any:
    main_mod = sys.modules.get("app.main")
    if main_mod is not None and hasattr(main_mod, name):
        return getattr(main_mod, name)
    return default


def build_lifespan(app_settings: Settings = settings) -> LifespanFactory:
    """Build a FastAPI lifespan context tuned for either server or serverless execution."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if app_settings.is_serverless:
            await app.router.startup()
            try:
                yield
            finally:
                await app.router.shutdown()
            return

        main_mod = sys.modules.get("app.main")
        if main_mod is not None and hasattr(main_mod, "Redis"):
            client = main_mod.Redis.from_url(
                app_settings.REDIS_URL,
                decode_responses=True,
                socket_connect_timeout=app_settings.REDIS_SOCKET_TIMEOUT_SECONDS,
                socket_timeout=app_settings.REDIS_SOCKET_TIMEOUT_SECONDS,
            )
        else:
            client = create_async_redis(app_settings)
        app.state.webhook_redis = client
        try:
            await app.router.startup()
            stopping = asyncio.Event()
            workers: list[asyncio.Task[None]] = []
            try:
                task_parser_fn = _resolve_hook("get_task_parser", get_task_parser)
                wa_worker_fn = _resolve_hook("run_whatsapp_task_worker", run_whatsapp_task_worker)
                ticket_worker_fn = _resolve_hook("run_ticket_notice_worker", run_ticket_notice_worker)
                reminder_worker_fn = _resolve_hook("run_task_reminder_worker", run_task_reminder_worker)
                evo_cls = _resolve_hook("EvolutionWhatsAppGateway", EvolutionWhatsAppGateway)

                whatsapp_gateway: Any = None
                if app_settings.WHATSAPP_PROVIDER == "evolution":
                    evolution_key = app_settings.EVOLUTION_API_KEY.get_secret_value()
                    if evolution_key:
                        whatsapp_gateway = evo_cls(
                            base_url=app_settings.EVOLUTION_API_URL,
                            instance_name=app_settings.EVOLUTION_INSTANCE_NAME,
                            api_key=evolution_key,
                        )
                else:
                    whatsapp_gateway = build_whatsapp_gateway(app_settings)

                if whatsapp_gateway is not None:
                    if is_whatsapp_task_ingress_configured(app_settings):
                        workers.append(
                            asyncio.create_task(
                                wa_worker_fn(
                                    WhatsAppTaskQueue(client),
                                    task_parser_fn(),
                                    whatsapp_gateway,
                                    stopping,
                                )
                            )
                        )
                    if app_settings.WHATSAPP_PROVIDER == "evolution":
                        workers.append(
                            asyncio.create_task(ticket_worker_fn(whatsapp_gateway, stopping))
                        )
                    if is_whatsapp_reminders_enabled(whatsapp_gateway, app_settings):
                        workers.append(
                            asyncio.create_task(
                                reminder_worker_fn(whatsapp_gateway, "whatsapp", stopping)
                            )
                        )

                telegram_gateway = build_telegram_gateway(app_settings)
                if telegram_gateway is not None:
                    tg_worker_fn = _resolve_hook("run_telegram_task_worker", run_telegram_task_worker)
                    workers.append(
                        asyncio.create_task(
                            tg_worker_fn(
                                WhatsAppTaskQueue(client, namespace=TELEGRAM_QUEUE_NAMESPACE),
                                task_parser_fn(),
                                telegram_gateway,
                                stopping,
                            )
                        )
                    )
                    if app_settings.TASK_REMINDERS_ENABLED:
                        workers.append(
                            asyncio.create_task(
                                reminder_worker_fn(telegram_gateway, "telegram", stopping)
                            )
                        )

                web_push_sender = build_web_push_sender(app_settings)
                if web_push_sender is not None and app_settings.TASK_REMINDERS_ENABLED:
                    workers.append(
                        asyncio.create_task(
                            run_web_push_reminder_worker(web_push_sender, stopping)
                        )
                    )
                yield
            finally:
                stopping.set()
                try:
                    if workers:
                        await asyncio.wait(workers)
                        for worker in workers:
                            worker.result()
                finally:
                    await app.router.shutdown()
        finally:
            await client.aclose()

    return lifespan
