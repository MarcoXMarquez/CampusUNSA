"""Pydantic v2 contracts for PWA Web Push subscription management."""

from pydantic import BaseModel, Field


class PushPreferencesPayload(BaseModel):
    remind_24h: bool = True
    remind_1h: bool = True
    remind_15m: bool = True


class PushConfigResponse(BaseModel):
    configured: bool
    public_key: str | None = None
    subscription_count: int = 0
    preferences: PushPreferencesPayload = Field(default_factory=PushPreferencesPayload)


class PushSubscriptionCreate(BaseModel):
    endpoint: str = Field(min_length=16, max_length=2048)
    p256dh: str = Field(min_length=16, max_length=256)
    auth: str = Field(min_length=8, max_length=128)


class PushSubscriptionDelete(BaseModel):
    endpoint: str = Field(min_length=16, max_length=2048)


class PushSubscriptionResponse(BaseModel):
    subscribed: bool = True
    subscription_count: int


class PushTestResponse(BaseModel):
    sent: int
    removed: int = 0
    failed: int = 0
