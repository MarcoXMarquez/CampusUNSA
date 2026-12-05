"""TDD tests for bounded inline webhook dispatch in serverless mode vs queue-only in server mode."""

import hashlib
import hmac
import json
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.api.v1 import webhooks
from app.core.config import settings
from app.main import app


def _telegram_task_payload(update_id: int = 101) -> bytes:
    return json.dumps(
        {
            "update_id": update_id,
            "message": {
                "chat": {"id": 555001, "type": "private"},
                "text": "/nueva Entrega final",
            },
        }
    ).encode("utf-8")


def test_telegram_webhook_dispatches_inline_only_for_new_updates_in_serverless_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "RUNTIME_MODE", "serverless")
    monkeypatch.setattr(settings, "TELEGRAM_WEBHOOK_SECRET", SecretStr("tg-secret"))
    monkeypatch.setattr(settings, "TELEGRAM_BOT_TOKEN", SecretStr("tg-token"))

    fake_redis = AsyncMock()
    monkeypatch.setitem(app.dependency_overrides, webhooks.get_webhook_redis, lambda: fake_redis)
    enqueue = AsyncMock(side_effect=[True, False])
    dispatch = AsyncMock(return_value=True)
    monkeypatch.setattr(webhooks, "enqueue_telegram_task", enqueue)
    monkeypatch.setattr(webhooks, "dispatch_telegram_inbound", dispatch)

    try:
        client = TestClient(app)
        headers = {"X-Telegram-Bot-Api-Secret-Token": "tg-secret"}
        assert client.post("/api/v1/webhooks/telegram", content=_telegram_task_payload(1), headers=headers).status_code == 200
        assert client.post("/api/v1/webhooks/telegram", content=_telegram_task_payload(1), headers=headers).status_code == 200
        assert enqueue.await_count == 2
        dispatch.assert_awaited_once_with(fake_redis)
    finally:
        app.dependency_overrides.pop(webhooks.get_webhook_redis, None)


def test_whatsapp_cloud_webhook_dispatches_inline_in_serverless_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "RUNTIME_MODE", "serverless")
    monkeypatch.setattr(settings, "WHATSAPP_PROVIDER", "cloud")
    monkeypatch.setattr(settings, "WHATSAPP_CLOUD_PHONE_ID", "123456")
    monkeypatch.setattr(settings, "WHATSAPP_CLOUD_VERIFY_TOKEN", SecretStr("verify"))
    monkeypatch.setattr(settings, "WHATSAPP_CLOUD_APP_SECRET", SecretStr("synthetic"))

    fake_redis = AsyncMock()
    monkeypatch.setitem(app.dependency_overrides, webhooks.get_webhook_redis, lambda: fake_redis)
    enqueue = AsyncMock(return_value=True)
    dispatch = AsyncMock(return_value=False)
    monkeypatch.setattr(webhooks, "enqueue_event", enqueue)
    monkeypatch.setattr(webhooks, "dispatch_whatsapp_inbound", dispatch)

    body = json.dumps(
        {
            "object": "whatsapp_business_account",
            "entry": [
                {
                    "changes": [
                        {
                            "field": "messages",
                            "value": {
                                "metadata": {"phone_number_id": "123456"},
                                "messages": [
                                    {"id": "m1", "from": "51900000000", "type": "text", "text": {"body": "tareas"}}
                                ],
                            },
                        }
                    ]
                }
            ],
        }
    ).encode("utf-8")
    sig = hmac.new(b"synthetic", body, hashlib.sha256).hexdigest()

    try:
        client = TestClient(app)
        response = client.post(
            "/api/v1/webhooks/whatsapp-cloud",
            content=body,
            headers={"X-Hub-Signature-256": f"sha256={sig}"},
        )
        assert response.status_code == 200
        assert response.json() == {"ok": True}
        dispatch.assert_awaited_once_with(fake_redis)
    finally:
        app.dependency_overrides.pop(webhooks.get_webhook_redis, None)


def test_dispatch_helpers_are_noop_in_server_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    import asyncio
    from app.services.messaging.dispatch import dispatch_telegram_inbound, dispatch_whatsapp_inbound

    monkeypatch.setattr(settings, "RUNTIME_MODE", "server")
    fake_redis = AsyncMock()
    assert asyncio.run(dispatch_telegram_inbound(fake_redis)) is False
    assert asyncio.run(dispatch_whatsapp_inbound(fake_redis)) is False
