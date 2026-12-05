"""TDD tests for dual-mode (server vs serverless) runtime, DB pooling, Redis, and upload ceilings."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from sqlalchemy.pool import NullPool, QueuePool

from app.core.config import Settings
from app.core.database import build_engine
from app.core.runtime import build_lifespan
from app.services.lost_found_media import InvalidPhoto, prepare_photo
from app.services.messaging.webhook_queue import get_webhook_redis
from app.services.regulations import InvalidRegulation, parse_regulation_pdf


def _prod_base(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "ENVIRONMENT": "production",
        "DEBUG": False,
        "SECRET_KEY": "a" * 32,
        "ENCRYPTION_KEY": "b" * 32,
        "POSTGRES_PASSWORD": "strong_prod_password",
    }
    base.update(overrides)
    return base


def test_settings_defaults_to_server_mode_and_standard_upload_limits() -> None:
    cfg = Settings()
    assert cfg.RUNTIME_MODE == "server"
    assert cfg.is_serverless is False
    assert cfg.effective_max_photo_bytes == 4 * 1024 * 1024
    assert cfg.effective_max_pdf_bytes == 8 * 1024 * 1024


def test_settings_serverless_mode_applies_tighter_upload_limits_and_cron_secret_guard() -> None:
    with pytest.raises(ValueError, match="INTERNAL_CRON_SECRET"):
        Settings(**_prod_base(RUNTIME_MODE="serverless", INTERNAL_CRON_SECRET="short"))

    cfg = Settings(**_prod_base(RUNTIME_MODE="serverless", INTERNAL_CRON_SECRET="c" * 32))
    assert cfg.is_serverless is True
    assert cfg.effective_max_photo_bytes == 3 * 1024 * 1024
    assert cfg.effective_max_pdf_bytes == 4 * 1024 * 1024
    assert cfg.effective_max_photo_base64_bytes == ((3 * 1024 * 1024 + 2) // 3) * 4


def test_build_engine_selects_null_pool_for_serverless_and_queue_pool_for_server() -> None:
    db_url = "postgresql://postgres:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres"
    serverless_cfg = Settings(
        **_prod_base(
            RUNTIME_MODE="serverless",
            INTERNAL_CRON_SECRET="c" * 32,
            DATABASE_URL=db_url,
        )
    )
    server_cfg = Settings(**_prod_base(RUNTIME_MODE="server", DATABASE_URL=db_url))

    serverless_engine = build_engine(serverless_cfg)
    server_engine = build_engine(server_cfg)
    try:
        assert isinstance(serverless_engine.pool, NullPool)
        assert isinstance(server_engine.pool, QueuePool)
    finally:
        serverless_engine.dispose()
        server_engine.dispose()


def test_build_lifespan_skips_background_workers_in_serverless_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg = Settings(
        **_prod_base(
            RUNTIME_MODE="serverless",
            INTERNAL_CRON_SECRET="c" * 32,
            TELEGRAM_BOT_TOKEN="123:abc",
            TELEGRAM_WEBHOOK_SECRET="secret-token",
        )
    )
    spawned = MagicMock()
    monkeypatch.setattr("app.core.runtime.asyncio.create_task", spawned)

    async def _exercise() -> None:
        app = FastAPI()
        lifespan = build_lifespan(cfg)
        async with lifespan(app):
            assert not hasattr(app.state, "webhook_redis")

    asyncio.run(_exercise())
    spawned.assert_not_called()


def test_get_webhook_redis_yields_and_closes_scoped_client_in_serverless_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_client = AsyncMock()
    factory = MagicMock(return_value=fake_client)
    monkeypatch.setattr("app.services.messaging.webhook_queue.create_async_redis", factory)
    monkeypatch.setattr("app.services.messaging.webhook_queue.settings.RUNTIME_MODE", "serverless")

    async def _exercise() -> None:
        request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace()))
        gen = get_webhook_redis(request)  # type: ignore[arg-type]
        client = await anext(gen)
        assert client is fake_client
        with pytest.raises(StopAsyncIteration):
            await anext(gen)

    asyncio.run(_exercise())
    factory.assert_called_once()
    fake_client.aclose.assert_awaited_once()


def test_upload_helpers_respect_explicit_serverless_byte_ceilings() -> None:
    oversized_b64 = "A" * (((3 * 1024 * 1024 + 1 + 2) // 3) * 4 + 4)
    with pytest.raises(InvalidPhoto, match="byte limit"):
        prepare_photo(oversized_b64, max_bytes=3 * 1024 * 1024)

    oversized_pdf = b"%PDF-" + (b"0" * (4 * 1024 * 1024))
    with pytest.raises(InvalidRegulation, match="valid PDF"):
        parse_regulation_pdf(oversized_pdf, "0001-2026", max_bytes=4 * 1024 * 1024)
