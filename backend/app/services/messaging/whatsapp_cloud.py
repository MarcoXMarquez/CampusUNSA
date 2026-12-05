"""Validate and map Meta Cloud text callbacks to the existing inbound queue contract."""

import logging
import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.webhook import EvolutionMessageEvent, QueuedWhatsAppEvent


class CloudVerificationAccessFilter(logging.Filter):
    """Remove the Cloud webhook verification query from Uvicorn access logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple) and len(record.args) == 5:
            remote, method, target, protocol, status = record.args
            if isinstance(target, str):
                path, _, _ = target.partition("?")
                if path.endswith("/webhooks/whatsapp-cloud"):
                    record.args = (remote, method, path, protocol, status)
        return True


class CloudText(BaseModel):
    body: str = Field(min_length=1, max_length=4096)


class CloudMessage(BaseModel):
    id: str = Field(min_length=1, max_length=512)
    sender: str = Field(alias="from", pattern=r"^[1-9][0-9]{7,14}$")
    type: str
    text: CloudText | None = None


class CloudMetadata(BaseModel):
    phone_number_id: str


class CloudValue(BaseModel):
    metadata: CloudMetadata | None = None
    messages: list[CloudMessage] = Field(default_factory=list)


class CloudChange(BaseModel):
    field: str
    value: CloudValue


class CloudEntry(BaseModel):
    changes: list[CloudChange]


class CloudWebhook(BaseModel):
    object: Literal["whatsapp_business_account"]
    entry: list[CloudEntry]

    def inbound_events(self, phone_id: str, now: datetime) -> list[QueuedWhatsAppEvent]:
        events = []
        for entry in self.entry:
            for change in entry.changes:
                metadata = change.value.metadata
                if change.field != "messages" or metadata is None or metadata.phone_number_id != phone_id:
                    continue
                for message in change.value.messages:
                    if message.type != "text" or message.text is None or not message.text.body.strip():
                        continue
                    events.append(QueuedWhatsAppEvent(
                        received_at=now,
                        payload=EvolutionMessageEvent.model_validate({
                            "event": "messages.upsert", "instance": f"cloud:{phone_id}",
                            "data": {
                                "key": {
                                    "id": message.id, "remoteJid": message.sender + "@s.whatsapp.net", "fromMe": False,
                                },
                                "message": {"conversation": message.text.body},
                            },
                        }),
                    ))
        return events


def valid_challenge(challenge: str) -> bool:
    return bool(re.fullmatch(r"[0-9]{1,64}", challenge))
