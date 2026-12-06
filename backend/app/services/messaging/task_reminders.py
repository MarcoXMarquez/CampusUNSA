"""Deliver due-date reminders on the active channel without duplicate jobs."""

import asyncio
import logging
from collections.abc import Awaitable
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, exists, literal, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.classroom import ClassroomAssignment, CourseCatalog
from app.models.task_reminder import TaskReminderDelivery
from app.models.user import User
from app.schemas.otp import OtpChannel
from app.services.messaging.gateway import MessagingGatewayProtocol, WhatsAppCloudGateway
from app.services.messaging.task_queries import assignment_link
from app.services.messaging.task_text import clean_title, deadline_in_lima, evolution_recipient, linked_identifier

logger = logging.getLogger(__name__)
MAX_ATTEMPTS = 5


async def _send(operation: Awaitable[bool]) -> bool:
    try:
        async with asyncio.timeout(12):
            return await operation
    except Exception as error:
        logger.warning("Task reminder provider failed (%s)", type(error).__name__)
        return False


def dispatch_task_reminder(
    db: Session, gateway: MessagingGatewayProtocol, channel: OtpChannel, now: datetime,
) -> bool:
    """Lock one eligible assignment and verify the current pairing before delivery."""
    identifier = (
        evolution_recipient()
        if channel == "whatsapp" and not isinstance(gateway, WhatsAppCloudGateway)
        else linked_identifier(channel)
    )
    due_date = ClassroomAssignment.due_date
    window = (
        literal(1440) if channel == "whatsapp"
        else case((due_date <= now + timedelta(hours=1), 60), else_=1440)
    )
    window_matches = TaskReminderDelivery.minutes_before == window
    if channel == "whatsapp":
        # A previously delivered legacy one-hour reminder counts for the same deadline.
        window_matches = or_(window_matches, (
            (TaskReminderDelivery.minutes_before == 60) & TaskReminderDelivery.sent_at.is_not(None)
        ))
    suppressed = exists(
        select(TaskReminderDelivery.assignment_id).where(
            TaskReminderDelivery.assignment_id == ClassroomAssignment.id,
            TaskReminderDelivery.due_date == due_date,
            TaskReminderDelivery.channel == channel,
            window_matches,
            or_(
                TaskReminderDelivery.sent_at.is_not(None),
                TaskReminderDelivery.attempts >= MAX_ATTEMPTS,
                TaskReminderDelivery.next_attempt_at > now,
            ),
        )
    )
    row = db.execute(
        select(ClassroomAssignment, window.label("minutes_before"))
        .join(User, User.id == ClassroomAssignment.user_id)
        .where(
            ClassroomAssignment.is_completed.is_(False),
            ClassroomAssignment.state == "PUBLISHED",
            due_date > now,
            due_date <= now + timedelta(days=1),
            User.is_active.is_(True),
            User.role == "student",
            identifier.is_not(None),
            ~suppressed,
        )
        .order_by(due_date, ClassroomAssignment.id)
        .limit(1)
        .with_for_update(of=ClassroomAssignment, skip_locked=True)
    ).first()
    if row is None:
        db.rollback()
        return False

    assignment, minutes_before = row
    recipient = db.scalar(
        select(identifier)
        .where(User.id == assignment.user_id, User.is_active.is_(True), User.role == "student")
        .with_for_update(of=User)
    )
    if not recipient or assignment.due_date is None:
        db.rollback()
        return False

    key = (assignment.id, assignment.due_date, channel, minutes_before)
    delivery = db.get(TaskReminderDelivery, key)
    if delivery is None:
        delivery = TaskReminderDelivery(
            assignment_id=assignment.id, due_date=assignment.due_date, channel=channel,
            minutes_before=minutes_before, attempts=0, next_attempt_at=now,
        )
        db.add(delivery)
    elif delivery.sent_at or delivery.attempts >= MAX_ATTEMPTS or deadline_in_lima(delivery.next_attempt_at) > now:
        db.rollback()
        return False
    local_due = deadline_in_lima(assignment.due_date)
    message = (
        f"Recordatorio de CampusUNSA: {clean_title(assignment.title)} "
        f"vence el {local_due:%d/%m a las %H:%M} (hora de Lima)."
    )
    course = db.get(CourseCatalog, assignment.course_code) if assignment.course_code else None
    course_name = course.official_name if course else assignment.reported_course
    if not course_name and assignment.source is not None:
        course_name = assignment.source.raw_name
    if course_name:
        message += "\nCurso: " + clean_title(course_name)
    link = assignment_link(assignment)
    if link:
        message += "\n" + link
    if isinstance(gateway, WhatsAppCloudGateway):
        operation = gateway.send_deadline(
            recipient, clean_title(assignment.title), clean_title(course_name) if course_name else None,
            f"{local_due:%d/%m a las %H:%M} (hora de Lima)", link,
        )
    else:
        operation = gateway.send_text(recipient, message)
    if asyncio.run(_send(operation)):
        delivery.sent_at = now
    else:
        delivery.attempts += 1
        delivery.next_attempt_at = now + timedelta(seconds=30 * 2 ** (delivery.attempts - 1))
    db.commit()
    return True


def _delivery_cycle(gateway: MessagingGatewayProtocol, channel: OtpChannel) -> bool:
    with SessionLocal() as db:
        return dispatch_task_reminder(db, gateway, channel, datetime.now(timezone.utc))


async def run_task_reminder_worker(
    gateway: MessagingGatewayProtocol, channel: OtpChannel, stopping: asyncio.Event,
) -> None:
    while not stopping.is_set():
        try:
            if await asyncio.to_thread(_delivery_cycle, gateway, channel):
                continue
        except SQLAlchemyError as error:
            logger.warning("Task reminder storage unavailable (%s)", type(error).__name__)
        try:
            await asyncio.wait_for(stopping.wait(), timeout=20)
        except TimeoutError:
            pass
