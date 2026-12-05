"""Read assignment context from the linked student's existing task board."""

import re
from datetime import datetime, time, timedelta, timezone
from urllib.parse import urlsplit
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models.classroom import ClassroomAssignment, CourseCatalog, CourseExternalSource
from app.services.messaging.task_text import LIMA, TASK_LIST_COMMANDS, clean_title, deadline_in_lima
from app.services.tasks.task_dates import normalize

DATE_FILTER = re.compile(r"\b(hoy|manana|esta semana)\b")
LIST_QUESTION = re.compile(r"\b(tareas?|pendientes?|entregas?|me falta|me faltan|tengo algo)\b")
DETAIL_QUESTION = re.compile(
    r"^¿?(?:de que trata|que pide|que hay que hacer (?:en|para)|cuando (?:vence|cierra))\s+"
)
COMPONENTS = {"laboratorio": "LABORATORIO", "lab": "LABORATORIO", "teoria": "TEORIA"}


def needs_query(text: str) -> bool:
    command = " ".join(normalize(text).split())
    return (
        command in TASK_LIST_COMMANDS or command in {"/hoy", "hoy", "/semana", "esta semana", "ver detalle"}
        or command.startswith("/detalle")
        or bool(DETAIL_QUESTION.match(command))
        or bool(LIST_QUESTION.search(command) and (command.startswith(("¿", "que ", "tengo ", "hay ")) or "?" in command))
    )


def task_query_reply(db: Session, user_id: UUID, text: str, now: datetime) -> str:
    text = " ".join(text.strip(" ?¿").split())
    command = normalize(text)
    if command in {"/detalle", "ver detalle"}:
        return "Escribe /detalle seguido del título de la tarea. También puedes preguntar «¿De qué trata…?»."
    detail_prefix = DETAIL_QUESTION.match(command)
    if detail_prefix or command.startswith("/detalle "):
        detail = command[detail_prefix.end():] if detail_prefix else command.partition(" ")[2]
        return task_detail(db, user_id, detail)
    return task_list(db, user_id, command, now)


def task_context_query(user_id: UUID) -> Select[tuple[ClassroomAssignment, str | None]]:
    return (
        select(ClassroomAssignment, func.coalesce(
            CourseCatalog.official_name, CourseExternalSource.raw_name,
            ClassroomAssignment.reported_course, ClassroomAssignment.course_code,
        ).label("course_name"))
        .outerjoin(CourseCatalog, ClassroomAssignment.course_code == CourseCatalog.code)
        .outerjoin(CourseExternalSource, ClassroomAssignment.source_id == CourseExternalSource.id)
        .where(ClassroomAssignment.user_id == user_id, ClassroomAssignment.state == "PUBLISHED")
        .order_by(ClassroomAssignment.due_date.asc().nullslast(), ClassroomAssignment.id)
    )


def assignment_summary(task: ClassroomAssignment, course: str | None) -> str:
    due = deadline_in_lima(task.due_date).strftime("%d/%m a las %H:%M") if task.due_date else "Sin fecha"
    return " · ".join((clean_title(task.title), clean_title(course) if course else "Sin curso", due))


def assignment_link(task: ClassroomAssignment) -> str | None:
    link = task.alternate_link
    if not link or any(character.isspace() for character in link):
        return None
    try:
        parsed = urlsplit(link)
        if parsed.scheme == "https" and parsed.hostname and parsed.username is None:
            return link
    except ValueError:
        pass
    return None


def task_detail(db: Session, user_id: UUID, detail: str) -> str:
    if re.fullmatch(r"[0-9a-f]{32}", detail):
        task_id = UUID(hex=detail)
        row = db.execute(task_context_query(user_id).where(ClassroomAssignment.id == task_id)).first()
        if row is None:
            return "No encontré esa tarea en tu tablero sincronizado."
        return format_task_detail(row[0], row[1])
    terms = normalize(detail).split()
    while terms and terms[0] in {"el", "la", "lo", "los", "las", "del", "de", "tarea"}:
        terms.pop(0)
    if not terms:
        return "Indica el título de la tarea con /detalle."
    title = " ".join(terms)
    rows = list(db.execute(task_context_query(user_id).where(
        ClassroomAssignment.title.icontains(title, autoescape=True),
    ).limit(6)).tuples())
    if not rows:
        # Check accent-insensitive titles within the student's own synchronized board.
        rows = [
            (task, course) for task, course in db.execute(task_context_query(user_id).limit(200)).tuples()
            if title in normalize(task.title)
        ][:6]
    if not rows:
        return "No encontré esa tarea en tu tablero sincronizado. Prueba con otro título o escribe /tareas."
    if len(rows) > 1:
        matches = "\n".join(
            f"{assignment_summary(task, course)}\n/detalle {task.id.hex}" for task, course in rows[:5]
        )
        return f"Encontré varias tareas. Para ver una, envía el comando que aparece debajo.\n{matches}"
    task, course = rows[0]
    return format_task_detail(task, course)


def format_task_detail(task: ClassroomAssignment, course: str | None) -> str:
    source = {"moodle_ical": "DUTIC", "moodle": "DUTIC", "classroom": "Classroom"}.get(task.origin, "CampusUNSA")
    notes = (task.description or "").strip()
    instructions = notes[:1200] + ("…" if len(notes) > 1200 else "") if notes else "Sin instrucciones disponibles."
    link = assignment_link(task)
    return "\n".join(part for part in (
        assignment_summary(task, course), source, instructions, link or "",
    ) if part)


def task_list(db: Session, user_id: UUID, command: str, now: datetime) -> str:
    query = task_context_query(user_id).where(ClassroomAssignment.is_completed.is_(False))
    local_day = deadline_in_lima(now).date()
    period = DATE_FILTER.search(command)
    if period:
        name = period[0]
        start = local_day + timedelta(days=1) if name == "manana" else local_day
        end = start + timedelta(days=7 - start.weekday() if name == "esta semana" else 1)
        due = ClassroomAssignment.due_date
        start_at = datetime.combine(start, time.min, LIMA).astimezone(timezone.utc)
        end_at = datetime.combine(end, time.min, LIMA).astimezone(timezone.utc)
        query = query.where(due >= start_at, due < end_at)
    component = next((kind for label, kind in COMPONENTS.items() if label in command.split()), None)
    if component:
        component_column = func.coalesce(ClassroomAssignment.component_type_override, CourseExternalSource.component_type)
        matches = ("TEORIA", "UNICO") if component == "TEORIA" else ("LABORATORIO",)
        query = query.where(component_column.in_(matches))
    rows = list(db.execute(query.limit(11)).tuples())
    if not rows:
        return "No encontré tareas pendientes para esa consulta en tu tablero sincronizado."
    lines = [assignment_summary(task, course) for task, course in rows[:10]]
    if len(rows) > 10:
        lines.append("Hay más tareas en el tablero de CampusUNSA.")
    return "Tareas pendientes (hora de Lima):\n" + "\n".join(lines)
