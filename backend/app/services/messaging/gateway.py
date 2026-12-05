from __future__ import annotations

import logging
from typing import Protocol

import httpx

logger = logging.getLogger(__name__)


class MessagingGatewayProtocol(Protocol):
    """Outbound text messaging port decoupling domain logic from provider APIs."""

    async def send_text(self, recipient: str, message_text: str) -> bool:
        """Dispatches a plain-text message to the given recipient identifier."""
        ...


class EvolutionWhatsAppGateway:
    """Adapter for Evolution API v2 outbound WhatsApp text dispatch."""

    def __init__(self, *, base_url: str, instance_name: str, api_key: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.instance_name = instance_name
        self.api_key = api_key

    async def send_text(self, recipient: str, message_text: str) -> bool:
        url = f"{self.base_url}/message/sendText/{self.instance_name}"
        clean_number = recipient.strip().lstrip("+")
        payload = {"number": clean_number, "text": message_text}
        headers = {
            "apikey": self.api_key,
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(url, json=payload, headers=headers)
            return response.status_code in (200, 201)
        except httpx.HTTPError as exc:
            logger.warning("Evolution API send_text failed (%s)", type(exc).__name__)
            return False


class WhatsAppCloudGateway:
    """Official Graph API text and approved utility-template delivery."""

    def __init__(
        self, *, phone_id: str, api_version: str, token: str, reminder_template: str, language: str = "es",
    ) -> None:
        self.url = f"https://graph.facebook.com/{api_version}/{phone_id}/messages"
        self.token = token
        self.reminder_template = reminder_template
        self.language = language

    async def _send(self, recipient: str, content: dict[str, object]) -> bool:
        payload = {"messaging_product": "whatsapp", "to": recipient.strip().lstrip("+"), **content}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(self.url, json=payload, headers={"Authorization": f"Bearer {self.token}"})
            if not response.is_success:
                logger.warning("WhatsApp Cloud rejected a message with HTTP %s", response.status_code)
                return False
            body = response.json()
            return isinstance(body, dict) and bool(body.get("messages"))
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("WhatsApp Cloud dispatch failed (%s)", type(exc).__name__)
            return False

    async def send_text(self, recipient: str, message_text: str) -> bool:
        return await self._send(recipient, {"type": "text", "text": {"body": message_text}})

    async def send_deadline(
        self, recipient: str, title: str, course: str | None, deadline: str, link: str | None,
    ) -> bool:
        if not self.reminder_template:
            return False
        fields = [title, course or "Sin curso", deadline, link or "Consulta tu tablero en CampusUNSA."]
        parameters = [{"type": "text", "text": field} for field in fields]
        return await self._send(recipient, {
            "type": "template",
            "template": {
                "name": self.reminder_template,
                "language": {"code": self.language},
                "components": [{"type": "body", "parameters": parameters}],
            },
        })


class TelegramBotGateway:
    """Adapter for official Telegram Bot API outbound text dispatch."""

    def __init__(self, *, bot_token: str) -> None:
        self.bot_token = bot_token

    async def send_text(self, recipient: str, message_text: str) -> bool:
        if not self.bot_token:
            return False
        url = f"https://api.telegram.org/bot{self.bot_token}/sendMessage"
        payload = {"chat_id": recipient, "text": message_text}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.post(url, json=payload)
            if response.status_code != 200:
                return False
            body = response.json()
            return isinstance(body, dict) and body.get("ok") is True
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Telegram Bot API send_text failed (%s)", type(exc).__name__)
            return False
