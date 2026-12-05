"""Verify the official WhatsApp provider without live credentials or billing."""

import asyncio
import hashlib
import hmac
import json
from unittest.mock import AsyncMock

import httpx
from fastapi.testclient import TestClient
from pydantic import SecretStr
from pytest import MonkeyPatch

from app.api.v1 import webhooks
from app.main import app

URI = "/api/v1/webhooks/whatsapp-cloud"


def configure(monkeypatch: MonkeyPatch) -> None:
    values = {
        "WHATSAPP_PROVIDER": "cloud",
        "WHATSAPP_CLOUD_PHONE_ID": "123456",
        "WHATSAPP_CLOUD_VERIFY_TOKEN": SecretStr("verification"),
        "WHATSAPP_CLOUD_APP_SECRET": SecretStr("synthetic"),
    }
    for name, value in values.items():
        monkeypatch.setattr(webhooks.settings, name, value, raising=False)


def test_cloud_verification_checks_token_and_echoes_provider_challenge(monkeypatch: MonkeyPatch) -> None:
    configure(monkeypatch)
    client = TestClient(app)
    params = {"hub.mode": "subscribe", "hub.challenge": "0123", "hub.verify_token": "verification"}
    assert client.get(URI, params=params).text == "0123"
    assert client.get(URI, params={**params, "hub.verify_token": "wrong"}).status_code == 403


def test_cloud_only_enqueues_signed_text_for_configured_sender(monkeypatch: MonkeyPatch) -> None:
    configure(monkeypatch)
    enqueue = AsyncMock(return_value=True)
    monkeypatch.setattr(webhooks, "enqueue_event", enqueue)
    monkeypatch.setitem(app.dependency_overrides, webhooks.get_webhook_redis, lambda: AsyncMock())
    value = {
        "metadata": {"phone_number_id": "123456"},
        "messages": [{"id": "message-1", "from": "51900000000", "type": "text", "text": {"body": "tareas"}}],
    }
    data = json.dumps({"object": "whatsapp_business_account", "entry": [{
        "changes": [{"field": "messages", "value": value}, {
            "field": "messages", "value": {**value, "metadata": {"phone_number_id": "654321"}},
        }],
    }]}).encode()
    signature = hmac.new(b"synthetic", data, hashlib.sha256).hexdigest()
    client = TestClient(app)
    assert client.post(URI, content=data, headers={"X-Hub-Signature-256": "sha256=bad"}).status_code == 401
    assert client.post(URI, content=data, headers={"X-Hub-Signature-256": "sha256=" + signature}).status_code == 200
    enqueue.assert_awaited_once()
    queued = enqueue.await_args.args[1]
    assert queued.payload.data.key.remoteJid == "51900000000@s.whatsapp.net"
    assert queued.payload.data.message["conversation"] == "tareas"


def test_cloud_reminder_uses_approved_utility_template(monkeypatch: MonkeyPatch) -> None:
    from app.services.messaging.gateway import WhatsAppCloudGateway

    post = AsyncMock(return_value=httpx.Response(200, json={"messages": [{"id": "accepted"}]}))
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    gateway = WhatsAppCloudGateway(
        phone_id="123456", api_version="v26.0", token="synthetic", reminder_template="campusunsa_due",
    )
    assert asyncio.run(gateway.send_deadline("+51900000000", "Report", "Redes", "03/12 20:00", None))
    payload = post.await_args.kwargs["json"]
    assert payload["to"] == "51900000000"
    assert payload["type"] == "template"
    assert payload["template"]["name"] == "campusunsa_due"
    assert len(payload["template"]["components"][0]["parameters"]) == 4

def test_cloud_verification_token_is_redacted_from_uvicorn_logs() -> None:
    import logging

    from app.services.messaging.whatsapp_cloud import CloudVerificationAccessFilter

    record = logging.LogRecord(
        "uvicorn.access", logging.INFO, __file__, 1, "%s %s %s %s %s",
        ("127.0.0.1", "GET", URI + "?hub.verify_token=fake&hub.challenge=123", "1.1", 200), None,
    )
    assert CloudVerificationAccessFilter().filter(record)
    assert "fake" not in record.getMessage()
    assert URI in record.getMessage()
