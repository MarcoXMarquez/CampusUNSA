"""Send committed resolution notices through Evolution and retry failures."""

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.ticket import TicketNotification
from app.models.user import User
from app.services.messaging.gateway import MessagingGatewayProtocol, WhatsAppCloudGateway
from app.services.messaging.task_text import evolution_recipient

logger = logging.getLogger(__name__)
MAX_NOTIFICATION_ATTEMPTS = 8


async def send_resolution(
    gateway: MessagingGatewayProtocol, phone: str, tracking_code: str,
) -> bool:
    try:
        async with asyncio.timeout(12):
            return await gateway.send_text(
                phone, f"Secretarial ticket {tracking_code} has been resolved. View the resolution in CampusUNSA.",
            )
    except Exception as error:
        logger.warning("Ticket WhatsApp delivery failed (%s)", type(error).__name__)
        return False


def dispatch_ticket_notification(db: Session, gateway: MessagingGatewayProtocol) -> bool:
    """Claim one due job without blocking concurrent workers or holding DB locks during HTTP I/O."""
    now = datetime.now(timezone.utc)
    notice = db.scalar(
        select(TicketNotification)
        .where(
            TicketNotification.whatsapp_sent_at.is_(None),
            TicketNotification.next_attempt_at <= now,
            TicketNotification.attempts < MAX_NOTIFICATION_ATTEMPTS,
        )
        .order_by(TicketNotification.next_attempt_at, TicketNotification.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if notice is None:
        db.rollback()
        return False

    notice_id = notice.id
    tracking_code = notice.tracking_code
    identifier = User.phone_number if isinstance(gateway, WhatsAppCloudGateway) else evolution_recipient()
    phone = db.scalar(
        select(identifier).where(
            User.id == notice.student_id,
            User.role == "student",
            User.is_active.is_(True),
        )
    )
    if not phone:
        notice.attempts = MAX_NOTIFICATION_ATTEMPTS
        notice.next_attempt_at = now + timedelta(hours=24)
        db.commit()
        return True

    # Short lease releases the row lock before external HTTP dispatch.
    notice.next_attempt_at = now + timedelta(seconds=30)
    db.commit()

    sent = asyncio.run(send_resolution(gateway, phone, tracking_code))
    locked_notice = db.scalar(select(TicketNotification).where(TicketNotification.id == notice_id))
    if locked_notice is not None:
        if sent:
            locked_notice.whatsapp_sent_at = datetime.now(timezone.utc)
        else:
            locked_notice.attempts += 1
            locked_notice.next_attempt_at = datetime.now(timezone.utc) + timedelta(
                seconds=min(3600, 2 ** min(locked_notice.attempts, 12))
            )
        db.commit()
    return True


def run_delivery_cycle(gateway: MessagingGatewayProtocol) -> bool:
    with SessionLocal() as db:
        return dispatch_ticket_notification(db, gateway)


async def run_ticket_notice_worker(gateway: MessagingGatewayProtocol, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            if await asyncio.to_thread(run_delivery_cycle, gateway):
                continue
        except SQLAlchemyError as error:
            logger.warning("Ticket notification store unavailable (%s)", type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(), timeout=1)
        except TimeoutError:
            pass
