"""Turn an authenticated messaging delivery into a student-owned assignment."""

import asyncio
import re
from datetime import datetime
from hashlib import sha256
from typing import Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from redis import Redis
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.classroom import ClassroomAssignment, CourseCatalog, UserCourseEnrollment
from app.models.user import User
from app.schemas.academic import CreateManualAssignmentRequest
from app.schemas.otp import OtpChannel
from app.schemas.task_parser import ParseTaskRequest
from app.schemas.webhook import QueuedWhatsAppEvent, private_whatsapp_jid
from app.services.academic.curriculum_resolver import DEFAULT_TERM, normalize_course_text
from app.services.messaging.gateway import MessagingGatewayProtocol
from app.services.messaging.task_conversation import (
    CANCEL, COMPONENT_MARKER, COMPONENTS, CONFIRM, NEW_TASK, NOTE_MARKER, PRIORITY_MARKER,
    PROMPTS, QUICK_CREATE, TaskConversation, course_choices,
)
from app.services.messaging.task_queries import needs_query, task_followup_reply, task_query_reply
from app.services.messaging.task_text import TASK_HELP, TASK_LIST_COMMANDS, format_pending_tasks, linked_identifier, pending_tasks
from app.services.tasks.task_dates import normalize
from app.services.tasks.task_parser import NLPTaskParserService

LIMA = ZoneInfo("America/Lima")
MONTH_ABBREVIATIONS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
PHONE_JID = re.compile(r"([1-9][0-9]{7,14})(?::[0-9]+)?@s\.whatsapp\.net")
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
    phone = PHONE_JID.fullmatch(key.remoteJid)
    recipient = f"+{phone[1]}" if phone else private_whatsapp_jid(key.remoteJid)
    if recipient is None:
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
    return recipient, text


def _alternate_whatsapp_phone(event: QueuedWhatsAppEvent) -> str | None:
    alternate = (event.payload.data.key.model_extra or {}).get("remoteJidAlt")
    phone = PHONE_JID.fullmatch(alternate) if isinstance(alternate, str) else None
    return f"+{phone[1]}" if phone else None


def direct_sender_and_otp(event: QueuedWhatsAppEvent) -> tuple[str, str] | None:
    extracted = _extract_direct_sender_and_message(event)
    if extracted is None:
        return None
    recipient, text = extracted
    if not re.fullmatch(r"[0-9]{6}", text):
        return None
    alternate = _alternate_whatsapp_phone(event) if recipient.endswith("@lid") else None
    return alternate or recipient, text


def direct_sender_and_text(event: QueuedWhatsAppEvent) -> tuple[str, str] | None:
    extracted = _extract_direct_sender_and_message(event)
    if extracted is None:
        return None
    recipient, text = extracted
    # Pairing codes belong to the OTP flow and must never reach the language model.
    if re.fullmatch(r"[0-9]{6}", text):
        return None
    return recipient, text


class TaskService:
    """Save and query assignments for a student linked to a messaging channel."""

    def __init__(
        self, db: Session, parser: NLPTaskParserService, gateway: MessagingGatewayProtocol,
        *, redis: Redis | None = None,
    ) -> None:
        self.db = db
        self.parser = parser
        self.gateway = gateway
        self.redis = redis

    def _find_student(self, channel: OtpChannel, recipient: str, *, lock: bool = False) -> User | None:
        query = select(User).where(
            linked_identifier(channel, private_whatsapp=recipient.endswith("@lid")) == recipient,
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

    def _guided_reply(
        self, channel: OtpChannel, student_id: UUID, recipient: str, text: str, received_at: datetime,
        external_id: str, quick_session: TaskConversation | None,
    ) -> tuple[TaskOutcome, str] | None:
        if self.redis is None:
            return None
        command = " ".join(normalize(text).split())
        key = f"hugo:draft:{channel}:{student_id}:{sha256(recipient.encode()).hexdigest()}"
        raw = self.redis.get(key)
        session = TaskConversation.model_validate_json(raw) if raw else None
        if session and external_id in session.processed_events:
            if session.last_event != external_id:
                return "duplicate", ""
            if session.step == "saved":
                self._save_guided_task(channel, student_id, session)
                return "created", session.reply
            return "clarification", session.reply

        previous_events = session.processed_events if session else []
        if quick_session is not None:
            session = quick_session
            courses = [(item.course_code, name) for item, name in self._enrollments(student_id)]
            if session.fields is None:
                reply = PROMPTS["title"]
            elif session.fields.course_code is None:
                reply = session.move("course", course_choices(courses))
            else:
                reply = session.next_after_course(courses)
        elif command in NEW_TASK:
            session = TaskConversation(id=uuid4())
            reply = PROMPTS["title"]
        elif command in CANCEL:
            session = TaskConversation(id=uuid4(), step="cancelled")
            reply = PROMPTS["cancelled"]
        elif session is None or session.step in {"saved", "cancelled"}:
            return ("clarification", "No hay un borrador activo. Escribe /nueva para crear una tarea.") if command in CONFIRM else None
        elif (text.startswith("/") and command not in CONFIRM):
            return None
        else:
            courses = [(item.course_code, name) for item, name in self._enrollments(student_id)]
            if session.step == "confirm" and command in CONFIRM:
                if session.fields is None:
                    reply = session.move("title")
                elif not self._save_guided_task(channel, student_id, session):
                    session.fields.course_code = None
                    reply = session.move("course", course_choices(courses, "Ese curso ya no está vinculado."))
                else:
                    reply = session.move("saved")
            else:
                reply = session.advance(text, received_at, courses)

        session.last_event = external_id
        session.processed_events = [*previous_events[-19:], external_id]
        session.reply = reply
        self.redis.set(key, session.model_dump_json(), ex=1800)
        return ("created" if session.step == "saved" else "clarification"), reply

    async def _parse_quick_task(
        self, text: str, received_at: datetime, courses: list[tuple[str, str]],
    ) -> TaskConversation:
        if len(text) > 2000:
            return TaskConversation(id=uuid4())
        note_match = NOTE_MARKER.search(text)
        notes = text[note_match.end():].strip() if note_match else None
        if note_match:
            text = text[:note_match.start()].strip()
        priority_match = PRIORITY_MARKER.search(text)
        priority = priority_match[1].upper() if priority_match else None
        if priority_match:
            text = (text[:priority_match.start()] + text[priority_match.end():]).strip(" ,.")
        if not text:
            return TaskConversation(id=uuid4())
        component_match = COMPONENT_MARKER.search(normalize(text))
        extraction = await self.parser.parse(ParseTaskRequest(
            message=text, reference_time=received_at, timezone=LIMA.key,
            courses=list(dict.fromkeys(name for _, name in courses if len(name) <= 120))[:50],
        ))
        draft = extraction.task
        if not draft.title:
            return TaskConversation(id=uuid4())
        matches = [code for code, name in courses if draft.course and normalize_course_text(name) == normalize_course_text(draft.course)]
        fields = CreateManualAssignmentRequest.model_validate({
            "title": draft.title, "course_code": matches[0] if len(matches) == 1 else None,
            "component_type": COMPONENTS[component_match[1]] if component_match else "TEORIA",
            "due_date": draft.due_date, "priority": priority, "notes": notes,
        })
        return TaskConversation(id=uuid4(), fields=fields, component_known=component_match is not None)

    def _save_guided_task(self, channel: OtpChannel, student_id: UUID, session: TaskConversation) -> bool:
        fields = session.fields
        if fields is None:
            return False
        external_id = f"{channel}-draft-{session.id}"
        if self._exists(student_id, external_id):
            return True
        enrollment = next(
            (item for item, _ in self._enrollments(student_id) if item.course_code == fields.course_code), None,
        ) if fields.course_code else None
        if fields.course_code and enrollment is None:
            return False
        self.db.add(ClassroomAssignment(
            user_id=student_id,
            course_code=fields.course_code,
            enrollment_id=enrollment.id if enrollment else None,
            classroom_assignment_id=external_id,
            title=fields.title,
            description=fields.notes,
            due_date=fields.due_date,
            priority=fields.priority,
            component_type_override=fields.component_type,
            state="PUBLISHED",
            origin=channel,
        ))
        self.db.flush()
        return True

    async def create_from_whatsapp(self, event: QueuedWhatsAppEvent) -> TaskOutcome:
        """Validate the sender, persist the task and confirm delivery."""
        sender = direct_sender_and_text(event)
        if sender is None:
            return "ignored"
        recipient, text = sender
        if recipient.endswith("@lid") and (alternate := _alternate_whatsapp_phone(event)):
            with self.db.begin():
                if self._find_student("whatsapp", recipient) is None:
                    recipient = alternate
        identity = "\0".join((event.payload.instance, recipient, event.payload.data.key.id))
        return await self._create("whatsapp", recipient, text, event.received_at, identity)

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
        if needs_query(text) and command not in TASK_LIST_COMMANDS:
            with self.db.begin():
                student = self._find_student(channel, recipient, lock=True)
                if student is None:
                    return "unlinked" if channel == "telegram" else "ignored"
                reply = task_query_reply(
                    self.db, student.id, text, received_at, redis_client=self.redis,
                )
            await self._confirm(recipient, reply)
            return "listed"
        if self.redis is not None:
            with self.db.begin():
                student = self._find_student(channel, recipient)
                if student is not None:
                    followup = task_followup_reply(self.db, student.id, text, self.redis)
                    if followup is not None:
                        await self._confirm(recipient, followup)
                        return "listed"
        if command in TASK_LIST_COMMANDS:
            with self.db.begin():
                student = self._find_student(channel, recipient, lock=True)
                if student is None:
                    return "ignored"
                reply = format_pending_tasks(pending_tasks(self.db, student.id))
            await self._confirm(recipient, reply)
            return "listed"
        if self.redis is not None:
            quick = QUICK_CREATE.match(text)
            quick_session = None
            original_user_id = None
            if quick:
                with self.db.begin():
                    student = self._find_student(channel, recipient)
                    if student is None:
                        return "unlinked" if channel == "telegram" else "ignored"
                    original_user_id = student.id
                    courses = [(item.course_code, name) for item, name in self._enrollments(student.id)]
                quick_session = await self._parse_quick_task(quick[1], received_at, courses)
            with self.db.begin():
                student = self._find_student(channel, recipient, lock=True)
                if student is None or (original_user_id and student.id != original_user_id):
                    return "unlinked" if channel == "telegram" else "ignored"
                guided = self._guided_reply(channel, student.id, recipient, text, received_at, external_id, quick_session)
            if guided is not None:
                outcome, reply = guided
                if reply:
                    await self._confirm(recipient, reply)
                return outcome
        prefix, _, remainder = text.partition(" ")
        if prefix.casefold() in ("/guardar", "/save") and remainder.strip():
            text = remainder.strip()
        elif (
            re.match(r"^(?:hola|buenos?\s+dias|buenas?\s+tardes|buenas?\s+noches|gracias|muchas\s+gracias|ayuda)\b", normalize(text))
            or command in {"hola", "ayuda", "/ayuda", "/help"}
            or text.startswith(("/", "¿"))
            or text.endswith("?")
        ):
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
