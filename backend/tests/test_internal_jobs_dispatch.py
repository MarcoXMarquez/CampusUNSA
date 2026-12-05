"""TDD tests for authenticated internal scheduled job dispatch and Redis mutex locking."""

import asyncio
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.api.v1 import internal_jobs
from app.core.config import settings
from app.main import app
from app.services.jobs.scheduler_dispatch import DispatchSummary, run_scheduled_dispatch
from app.services.messaging.webhook_queue import get_webhook_redis


def test_internal_dispatch_route_is_excluded_from_openapi_schema() -> None:
    assert "/api/v1/internal/jobs/dispatch" not in app.openapi()["paths"]


def test_internal_dispatch_returns_503_when_secret_is_not_configured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "INTERNAL_CRON_SECRET", SecretStr(""))
    client = TestClient(app)
    response = client.post("/api/v1/internal/jobs/dispatch")
    assert response.status_code == 503


def test_internal_dispatch_rejects_missing_or_invalid_bearer_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "INTERNAL_CRON_SECRET", SecretStr("s" * 32))
    client = TestClient(app)
    assert client.post("/api/v1/internal/jobs/dispatch").status_code == 401
    assert (
        client.post(
            "/api/v1/internal/jobs/dispatch",
            headers={"Authorization": "Bearer wrong-token"},
        ).status_code
        == 401
    )


def test_internal_dispatch_runs_sweep_with_valid_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "INTERNAL_CRON_SECRET", SecretStr("s" * 32))
    fake_redis = AsyncMock()
    monkeypatch.setitem(app.dependency_overrides, get_webhook_redis, lambda: fake_redis)
    expected = DispatchSummary(
        acquired_lock=True,
        telegram_tasks=1,
        whatsapp_tasks=2,
        telegram_reminders=3,
        whatsapp_reminders=0,
        ticket_notices=1,
        elapsed_ms=42,
    )
    runner = AsyncMock(return_value=expected)
    monkeypatch.setattr(internal_jobs, "run_scheduled_dispatch", runner)

    try:
        client = TestClient(app)
        response = client.post(
            "/api/v1/internal/jobs/dispatch",
            headers={"Authorization": f"Bearer {'s' * 32}"},
        )
        assert response.status_code == 200
        assert response.json() == expected.model_dump()
        runner.assert_awaited_once_with(fake_redis)
    finally:
        app.dependency_overrides.pop(get_webhook_redis, None)


def test_run_scheduled_dispatch_skips_when_redis_lock_is_held() -> None:
    fake_redis = AsyncMock()
    fake_redis.set.return_value = False

    summary = asyncio.run(run_scheduled_dispatch(fake_redis))
    assert summary.acquired_lock is False
    assert summary.telegram_tasks == 0
    assert summary.whatsapp_tasks == 0
    fake_redis.eval.assert_not_awaited()


def test_run_scheduled_dispatch_respects_max_items_and_releases_owned_lock(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake_redis = AsyncMock()
    fake_redis.set.return_value = True
    fake_redis.eval.return_value = 1

    monkeypatch.setattr(settings, "INTERNAL_DISPATCH_MAX_ITEMS", 3)
    monkeypatch.setattr(settings, "INTERNAL_DISPATCH_TIME_BUDGET_SECONDS", 20.0)
    monkeypatch.setattr(settings, "TASK_REMINDERS_ENABLED", True)
    monkeypatch.setattr(settings, "WHATSAPP_PROVIDER", "evolution")
    monkeypatch.setattr(settings, "WHATSAPP_TASK_WORKER_ENABLED", True)
    monkeypatch.setattr(settings, "EVOLUTION_API_KEY", SecretStr("evo-key"))
    monkeypatch.setattr(settings, "EVOLUTION_WEBHOOK_API_KEY", SecretStr("evo-webhook-secret"))
    monkeypatch.setattr(settings, "TELEGRAM_BOT_TOKEN", SecretStr("tg-token"))
    monkeypatch.setattr(settings, "TELEGRAM_WEBHOOK_SECRET", SecretStr("tg-secret"))

    monkeypatch.setattr(
        "app.services.jobs.scheduler_dispatch.process_telegram_one",
        AsyncMock(side_effect=[True, False]),
    )
    monkeypatch.setattr(
        "app.services.jobs.scheduler_dispatch.process_one",
        AsyncMock(side_effect=[True, True, True]),
    )
    monkeypatch.setattr(
        "app.services.jobs.scheduler_dispatch.get_task_parser",
        MagicMock(return_value=MagicMock()),
    )

    summary = asyncio.run(run_scheduled_dispatch(fake_redis))
    assert summary.acquired_lock is True
    assert summary.telegram_tasks == 1
    assert summary.whatsapp_tasks == 2
    assert summary.telegram_reminders == 0
    fake_redis.eval.assert_awaited_once()
