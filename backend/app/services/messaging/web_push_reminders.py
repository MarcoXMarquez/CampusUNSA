"""Deliver 24h, 1h, and 15m deadline Web Push reminders across all subscribed student devices."""

import asyncio
from datetime import datetime, timedelta, timezone
import logging

from sqlalchemy import case, exists, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.classroom import ClassroomAssignment, CourseCatalog
from app.models.push_subscription import PushSubscription
from app.models.task_reminder import TaskReminderDelivery
from app.models.user import User
from app.services.messaging.task_text import clean_title, deadline_in_lima
from app.services.messaging.web_push import PushPayload, WebPushSender

logger = logging.getLogger(__name__)
WEB_PUSH_CHANNEL = "web_push"
MAX_ATTEMPTS = 5


def _window_label(minutes_before: int) -> str:
    if minutes_before <= 15:
        return "Vence en 15 min"
    if minutes_before <= 60:
        return "Vence en 1 h"
    return "Vence en 24 h"


def _build_reminder_payload(
    db: Session,
    assignment: ClassroomAssignment,
    minutes_before: int,
) -> PushPayload:
    course = db.get(CourseCatalog, assignment.course_code) if assignment.course_code else None
    course_name = course.official_name if course else assignment.reported_course
    if not course_name and assignment.source is not None:
        course_name = assignment.source.raw_name
    prefix = _window_label(minutes_before)
    title = f"{prefix} · {clean_title(course_name)}" if course_name else f"{prefix} · CampusUNSA"
    local_due = deadline_in_lima(assignment.due_date)
    body = f"{clean_title(assignment.title)} vence el {local_due:%d/%m a las %H:%M} (hora de Lima)."
    return PushPayload(
        title=title,
        body=body,
        url="/",
        tag=f"task-{assignment.id}-{minutes_before}",
    )


async def _deliver_all(
    sender: WebPushSender,
    subscriptions: list[PushSubscription],
    payload: PushPayload,
) -> tuple[int, list[PushSubscription]]:
    sent = 0
    gone: list[PushSubscription] = []
    for subscription in subscriptions:
        outcome = await sender.send_to_subscription(subscription, payload)
        if outcome == "sent":
            sent += 1
        elif outcome == "gone":
            gone.append(subscription)
    return sent, gone


def dispatch_web_push_reminder(
    db: Session,
    sender: WebPushSender,
    now: datetime,
) -> bool:
    """Lock one eligible assignment and send a Web Push reminder for 24h, 1h, or 15m windows."""
    due_date = ClassroomAssignment.due_date
    window = case(
        (due_date <= now + timedelta(minutes=15), 15),
        (due_date <= now + timedelta(hours=1), 60),
        else_=1440,
    )
    window_enabled = case(
        (window == 15, User.push_remind_15m),
        (window == 60, User.push_remind_1h),
        else_=User.push_remind_24h,
    )
    has_subscription = exists(
        select(PushSubscription.id).where(PushSubscription.user_id == User.id)
    )
    suppressed = exists(
        select(TaskReminderDelivery.assignment_id).where(
            TaskReminderDelivery.assignment_id == ClassroomAssignment.id,
            TaskReminderDelivery.due_date == due_date,
            TaskReminderDelivery.channel == WEB_PUSH_CHANNEL,
            TaskReminderDelivery.minutes_before == window,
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
            window_enabled.is_(True),
            has_subscription,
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
    subscriptions = list(
        db.scalars(
            select(PushSubscription).where(PushSubscription.user_id == assignment.user_id)
        )
    )
    if not subscriptions or assignment.due_date is None:
        db.rollback()
        return False

    key = (assignment.id, assignment.due_date, WEB_PUSH_CHANNEL, minutes_before)
    delivery = db.get(TaskReminderDelivery, key)
    if delivery is None:
        delivery = TaskReminderDelivery(
            assignment_id=assignment.id,
            due_date=assignment.due_date,
            channel=WEB_PUSH_CHANNEL,
            minutes_before=minutes_before,
            attempts=0,
            next_attempt_at=now,
        )
        db.add(delivery)
    elif (
        delivery.sent_at
        or delivery.attempts >= MAX_ATTEMPTS
        or deadline_in_lima(delivery.next_attempt_at) > now
    ):
        db.rollback()
        return False

    payload = _build_reminder_payload(db, assignment, minutes_before)
    sent_count, gone_subs = asyncio.run(_deliver_all(sender, subscriptions, payload))
    for stale in gone_subs:
        db.delete(stale)

    if sent_count > 0:
        delivery.sent_at = now
        for subscription in subscriptions:
            if subscription not in gone_subs:
                subscription.last_used_at = now
    elif len(gone_subs) == len(subscriptions):
        # All device endpoints expired; record delivery as suppressed so we do not spin.
        delivery.attempts = MAX_ATTEMPTS
        delivery.next_attempt_at = now + timedelta(hours=24)
    else:
        delivery.attempts += 1
        delivery.next_attempt_at = now + timedelta(seconds=30 * 2 ** (delivery.attempts - 1))

    db.commit()
    return True


def run_web_push_reminder_once(sender: WebPushSender) -> bool:
    with SessionLocal() as db:
        return dispatch_web_push_reminder(db, sender, datetime.now(timezone.utc))


async def run_web_push_reminder_worker(
    sender: WebPushSender,
    stopping: asyncio.Event,
) -> None:
    while not stopping.is_set():
        try:
            if await asyncio.to_thread(run_web_push_reminder_once, sender):
                continue
        except SQLAlchemyError as error:
            logger.warning("Web Push reminder storage unavailable (%s)", type(error).__name__)
        try:
            await asyncio.wait_for(stopping.wait(), timeout=20)
        except TimeoutError:
            pass
