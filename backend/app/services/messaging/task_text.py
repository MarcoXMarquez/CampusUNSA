"""Bounded, student-scoped task summaries for messaging channels."""

from datetime import datetime, timezone
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, func
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.models.classroom import ClassroomAssignment
from app.models.user import User
from app.schemas.otp import OtpChannel

LIMA = ZoneInfo("America/Lima")
TASK_LIST_COMMANDS = frozenset({"/tareas", "/tasks", "tareas", "mis tareas", "pendientes"})
TASK_HELP = (
    "Usa /tareas para ver tus pendientes, /detalle para consultar una entrega y /nueva para agregar una tarea. "
    "Por ejemplo, «Entregar informe mañana a las 18:00»."
)


def linked_identifier(
    channel: OtpChannel, *, private_whatsapp: bool = False,
) -> InstrumentedAttribute[str | None]:
    if channel == "telegram":
        return User.telegram_chat_id
    return User.whatsapp_lid if private_whatsapp else User.phone_number


def evolution_recipient() -> ColumnElement[str | None]:
    return func.coalesce(User.whatsapp_lid, User.phone_number)


def deadline_in_lima(due: datetime) -> datetime:
    normalized = due if due.tzinfo else due.replace(tzinfo=timezone.utc)
    return normalized.astimezone(LIMA)


def clean_title(title: str) -> str:
    return " ".join(title.split())[:180]


def pending_tasks(db: Session, user_id: UUID) -> list[tuple[str, datetime | None]]:
    assignments = (
        db.query(ClassroomAssignment.title, ClassroomAssignment.due_date)
        .filter(ClassroomAssignment.user_id == user_id, ClassroomAssignment.is_completed.is_(False))
        .order_by(ClassroomAssignment.due_date.asc().nullslast(), ClassroomAssignment.id)
        .limit(10)
        .all()
    )
    return [(title, due_date) for title, due_date in assignments]


def format_pending_tasks(tasks: list[tuple[str, datetime | None]]) -> str:
    if not tasks:
        return "No tienes tareas pendientes."
    lines = [
        clean_title(title) + (" - " + deadline_in_lima(due).strftime("%d/%m %H:%M") if due else "")
        for title, due in tasks
    ]
    return "Tareas pendientes (hora de Lima):\n" + "\n".join(lines)
