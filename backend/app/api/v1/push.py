"""Authenticated W3C Web Push subscription and live test notification endpoints."""

from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.security import validate_institutional_email
from app.models.push_subscription import PushSubscription
from app.models.user import User
from app.schemas.push import (
    PushConfigResponse,
    PushSubscriptionCreate,
    PushSubscriptionDelete,
    PushSubscriptionResponse,
    PushTestResponse,
)
from app.services.messaging.web_push import (
    PushPayload,
    build_web_push_sender,
    validate_push_endpoint,
)

router = APIRouter()
Database = Annotated[Session, Depends(get_db)]
AuthenticatedUser = Annotated[User, Depends(get_current_user)]


@router.get("/config", response_model=PushConfigResponse)
def get_push_config(
    db: Database,
    current_user: AuthenticatedUser,
) -> PushConfigResponse:
    """Return VAPID public key availability and active subscription count for this student."""
    validate_institutional_email(current_user.email)
    sender = build_web_push_sender(settings)
    count = db.scalar(
        select(func.count(PushSubscription.id)).where(
            PushSubscription.user_id == current_user.id
        )
    ) or 0
    return PushConfigResponse(
        configured=sender is not None,
        public_key=sender.public_key_b64 if sender is not None else None,
        subscription_count=int(count),
    )


@router.post(
    "/subscriptions",
    response_model=PushSubscriptionResponse,
    status_code=status.HTTP_201_CREATED,
)
def upsert_push_subscription(
    payload: PushSubscriptionCreate,
    request: Request,
    db: Database,
    current_user: AuthenticatedUser,
) -> PushSubscriptionResponse:
    """Register or update a browser/PWA push subscription for the authenticated student."""
    validate_institutional_email(current_user.email)
    try:
        endpoint = validate_push_endpoint(payload.endpoint)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    user_agent = (request.headers.get("user-agent") or "")[:255] or None
    existing = db.scalar(
        select(PushSubscription).where(PushSubscription.endpoint == endpoint)
    )
    if existing is None:
        db.add(
            PushSubscription(
                user_id=current_user.id,
                endpoint=endpoint,
                p256dh=payload.p256dh.strip(),
                auth=payload.auth.strip(),
                user_agent=user_agent,
            )
        )
    else:
        existing.user_id = current_user.id
        existing.p256dh = payload.p256dh.strip()
        existing.auth = payload.auth.strip()
        existing.user_agent = user_agent
    db.commit()

    count = db.scalar(
        select(func.count(PushSubscription.id)).where(
            PushSubscription.user_id == current_user.id
        )
    ) or 0
    return PushSubscriptionResponse(subscribed=True, subscription_count=int(count))


@router.delete("/subscriptions", status_code=status.HTTP_204_NO_CONTENT)
def delete_push_subscription(
    payload: PushSubscriptionDelete,
    db: Database,
    current_user: AuthenticatedUser,
) -> Response:
    """Remove a specific push subscription owned by the authenticated student."""
    validate_institutional_email(current_user.email)
    existing = db.scalar(
        select(PushSubscription).where(
            PushSubscription.user_id == current_user.id,
            PushSubscription.endpoint == payload.endpoint.strip(),
        )
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/test", response_model=PushTestResponse)
async def send_test_push_notification(
    db: Database,
    current_user: AuthenticatedUser,
) -> PushTestResponse:
    """Send an immediate verification push notification to all registered devices."""
    validate_institutional_email(current_user.email)
    sender = build_web_push_sender(settings)
    if sender is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Web Push notifications are not configured on the server.",
        )

    subscriptions = list(
        db.scalars(
            select(PushSubscription).where(PushSubscription.user_id == current_user.id)
        )
    )
    if not subscriptions:
        return PushTestResponse(sent=0, removed=0, failed=0)

    payload = PushPayload(
        title="CampusUNSA · Notificaciones activas",
        body="Te avisaremos 24 h, 1 h y 15 min antes de cada entrega pendiente.",
        url="/",
        tag="campusunsa-test",
    )
    sent = 0
    removed = 0
    failed = 0
    now = datetime.now(timezone.utc)
    for subscription in subscriptions:
        outcome = await sender.send_to_subscription(subscription, payload)
        if outcome == "sent":
            sent += 1
            subscription.last_used_at = now
        elif outcome == "gone":
            removed += 1
            db.delete(subscription)
        else:
            failed += 1
    db.commit()
    return PushTestResponse(sent=sent, removed=removed, failed=failed)
