"""Turn an authenticated messaging delivery into a student-owned assignment."""

import asyncio
import re
from datetime import datetime
from hashlib import sha256
from typing import Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.classroom import ClassroomAssignment, CourseCatalog, UserCourseEnrollment
from app.models.user import User
from app.schemas.otp import OtpChannel
from app.schemas.task_parser import ParseTaskRequest
from app.schemas.webhook import QueuedWhatsAppEvent
from app.services.academic.curriculum_resolver import DEFAULT_TERM, normalize_course_text
from app.services.messaging.gateway import MessagingGatewayProtocol
from app.services.messaging.task_text import TASK_HELP, TASK_LIST_COMMANDS, format_pending_tasks, linked_identifier, pending_tasks
from app.services.tasks.task_parser import NLPTaskParserService

LIMA = ZoneInfo("America/Lima")
MONTH_ABBREVIATIONS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
PHONE_JID = re.compile(r"([1-9][0-9]{7,14})(?::[0-9]+)?@s\.whatsapp\.net")
LID_JID = re.compile(r"[0-9]+(?::[0-9]+)?@lid")
TaskOutcome = Literal["created", "duplicate", "clarification", "ignored", "listed", "help", "unlinked"]


class WhatsAppConfirmationError(RuntimeError):
    """The outbound gateway did not confirm dispatch."""


def confirmation_message(title: str, due_date: datetime) -> str:
    local = due_date.astimezone(LIMA)
    month = MONTH_ABBREVIATIONS[local.month - 1]
    return f"Task scheduled: {title} due {month} {local.day}, {local:%H:%M}"


def _extract_direct_sender_and_message(event: QueuedWhatsAppEvent) -> tuple[str, str] | None:
    data = event.payload.data
    key = data.key
    if key.fromMe:
        return None
    jid = key.remoteJid
    if LID_JID.fullmatch(jid):
        alternate = (key.model_extra or {}).get("remoteJidAlt")
        if not isinstance(alternate, str):
            return None
        jid = alternate
    phone = PHONE_JID.fullmatch(jid)
    if phone is None:
        return None

    text = data.message.get("conversation")
    if not isinstance(text, str):
        extended = data.message.get("extendedTextMessage")
        text = extended.get("text") if isinstance(extended, dict) else None
    if not isinstance(text, str):
        return None
    text = text.strip()
    if not text or len(text) > 2000:
        return None
    return f"+{phone[1]}", text


def direct_sender_and_otp(event: QueuedWhatsAppEvent) -> tuple[str, str] | None:
    extracted = _extract_direct_sender_and_message(event)
    if extracted is None:
        return None
    phone, text = extracted
    if not re.fullmatch(r"[0-9]{6}", text):
        return None
    return phone, text


def direct_sender_and_text(event: QueuedWhatsAppEvent) -> tuple[str, str] | None:
    extracted = _extract_direct_sender_and_message(event)
    if extracted is None:
        return None
    phone, text = extracted
    # Pairing codes belong to the OTP flow and must never reach the language model.
    if re.fullmatch(r"[0-9]{6}", text):
        return None
    return phone, text


class TaskService:
    """Save a student-owned task and confirm it through the linked messenger."""

    def __init__(
        self, db: Session, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol
    ) -> None:
        self.db = db
        self.parser = parser
        self.gateway = gateway

    def _find_student(self, channel: OtpChannel, recipient: str, *, lock: bool = False) -> User | None:
        query = select(User).where(
            linked_identifier(channel) == recipient,
            User.role == "student",
            User.is_active.is_(True),
        )
        if lock:
            query = query.with_for_update()
        return self.db.scalar(query)

    def _enrollments(self, student_id: UUID) -> list[tuple[UserCourseEnrollment, str]]:
        rows = self.db.execute(
            select(UserCourseEnrollment, CourseCatalog.official_name)
            .join(CourseCatalog, CourseCatalog.code == UserCourseEnrollment.course_code)
            .where(
                UserCourseEnrollment.user_id == student_id,
                UserCourseEnrollment.term == DEFAULT_TERM,
            )
            .order_by(CourseCatalog.official_name, UserCourseEnrollment.course_code)
        )
        return [(enrollment, name) for enrollment, name in rows.tuples()]

    def _exists(self, student_id: UUID, external_id: str) -> bool:
        return self.db.scalar(
            select(ClassroomAssignment.id).where(
                ClassroomAssignment.user_id == student_id,
                ClassroomAssignment.classroom_assignment_id == external_id,
            )
        ) is not None

    async def _confirm(self, recipient: str, message: str) -> None:
        try:
            async with asyncio.timeout(12):
                sent = await self.gateway.send_text(recipient, message)
        except Exception as error:
            raise WhatsAppConfirmationError("Outbound dispatch failed") from error
        if not sent:
            raise WhatsAppConfirmationError("Outbound dispatch was rejected")

    async def create_from_whatsapp(self, event: QueuedWhatsAppEvent) -> TaskOutcome:
        """Validate the sender, persist the task and confirm delivery."""
        sender = direct_sender_and_text(event)
        if sender is None:
            return "ignored"
        phone, text = sender
        identity = "\0".join((event.payload.instance, phone, event.payload.data.key.id))
        return await self._create("whatsapp", phone, text, event.received_at, identity)

    async def create_from_telegram(
        self, update_id: int, chat_id: str, text: str, received_at: datetime,
    ) -> TaskOutcome:
        if not text.strip() or re.fullmatch(r"[0-9]{6}", text.strip()):
            return "ignored"
        identity = "\0".join((chat_id, str(update_id)))
        return await self._create("telegram", chat_id, text.strip(), received_at, identity)

    async def _create(
        self, channel: OtpChannel, recipient: str, text: str, received_at: datetime, identity: str,
    ) -> TaskOutcome:
        external_id = channel + "-" + sha256(identity.encode()).hexdigest()
        command = " ".join(text.casefold().split())
        if command in TASK_LIST_COMMANDS:
            with self.db.begin():
                student = self._find_student(channel, recipient, lock=True)
                if student is None:
                    return "ignored"
                await self._confirm(recipient, format_pending_tasks(pending_tasks(self.db, student.id)))
                return "listed"
        prefix, _, remainder = text.partition(" ")
        if prefix.casefold() in ("/guardar", "/save") and remainder.strip():
            text = remainder.strip()
        elif command in {"hola", "ayuda", "/ayuda", "/help"} or text.startswith("/"):
            with self.db.begin():
                if self._find_student(channel, recipient, lock=True) is None:
                    return "ignored"
                await self._confirm(recipient, TASK_HELP)
                return "help"

        with self.db.begin():
            student = self._find_student(channel, recipient)
            if student is None:
                return "unlinked" if channel == "telegram" else "ignored"
            student_id = student.id
            if self._exists(student_id, external_id):
                return "duplicate"
            courses = list(dict.fromkeys(
                name for _, name in self._enrollments(student_id) if len(name) <= 120
            ))[:50]

        if len(text) > 2000:
            await self._confirm(recipient, "Envía la tarea en 2000 caracteres o menos.")
            return "clarification"

        result = await self.parser.parse(ParseTaskRequest(
            message=text,
            reference_time=received_at,
            timezone=LIMA.key,
            courses=courses,
        ))
        if result.status == "needs_clarification":
            clarification = (
                "Reenvía la tarea con el nombre, la fecha y la hora de entrega. "
                "Por ejemplo, «Entregar informe mañana a las 18:00»."
                if channel == "telegram"
                else result.clarification
            )
            if not clarification:
                raise ValueError("Task parser requested clarification without message")
            with self.db.begin():
                current = self._find_student(channel, recipient, lock=True)
                if current is None or current.id != student_id:
                    return "ignored"
                await self._confirm(recipient, clarification)
            return "clarification"

        task = result.task
        if task is None or task.title is None or task.due_date is None:
            raise ValueError("Task parser returned incomplete task payload")

        assignment_id = uuid4()
        with self.db.begin():
            current = self._find_student(channel, recipient, lock=True)
            if current is None or current.id != student_id:
                return "ignored"
            if self._exists(student_id, external_id):
                return "duplicate"
            matches = [
                enrollment for enrollment, name in self._enrollments(student_id)
                if task.course and normalize_course_text(task.course) == normalize_course_text(name)
            ]
            enrollment = matches[0] if len(matches) == 1 else None
            self.db.add(ClassroomAssignment(
                id=assignment_id,
                user_id=student_id,
                course_code=enrollment.course_code if enrollment else None,
                enrollment_id=enrollment.id if enrollment else None,
                reported_course=task.course,
                classroom_assignment_id=external_id,
                title=task.title,
                due_date=task.due_date,
                state="PUBLISHED",
                origin=channel,
            ))

        try:
            message = confirmation_message(task.title, task.due_date)
            if channel == "telegram":
                message = f"Tarea guardada: {task.title}. Vence el {task.due_date.astimezone(LIMA):%d/%m a las %H:%M}."
            await self._confirm(recipient, message)
        except WhatsAppConfirmationError:
            with self.db.begin():
                self.db.execute(delete(ClassroomAssignment).where(ClassroomAssignment.id == assignment_id))
            raise
        return "created"
