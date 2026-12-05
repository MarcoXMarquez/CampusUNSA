"""Pydantic v2 contracts for PWA Web Push subscription management."""

from pydantic import BaseModel, Field


class PushConfigResponse(BaseModel):
    configured: bool
    public_key: str | None = None
    subscription_count: int = 0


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
