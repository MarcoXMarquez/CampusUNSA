"""Conversation state for the manual assignment fields shared with the PWA."""

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.academic import CreateManualAssignmentRequest
from app.schemas.task_parser import ParseTaskRequest
from app.services.messaging.task_text import LIMA, deadline_in_lima
from app.services.tasks.task_dates import normalize, resolve_deadline

DraftStep = Literal["title", "course", "component", "deadline", "priority", "notes", "confirm", "saved", "cancelled"]
COMPONENTS: dict[str, Literal["TEORIA", "LABORATORIO"]] = {
    "teoria": "TEORIA", "laboratorio": "LABORATORIO", "lab": "LABORATORIO",
}
QUICK_CREATE = re.compile(r"^(?:/guardar|/save|guarda(?:me)?|agrega|crea)\s+(.+)", re.I | re.S)
NOTE_MARKER = re.compile(r"(?im)(?:^|[.\n]\s*)(?:notas?|instrucciones)\s*:\s*")
PRIORITY_MARKER = re.compile(r"\bprioridad\s+(alta|media|baja)\b", re.I)
COMPONENT_MARKER = re.compile(r"\b(teoria|laboratorio|lab)\b")
PROMPTS: dict[DraftStep, str] = {
    "title": "¿Cuál es el título de la tarea?",
    "course": "Indica el curso por nombre o código, o escribe «Sin curso».",
    "component": "¿Es de Teoría o Laboratorio?",
    "deadline": "Indica la fecha y hora de entrega (por ejemplo, «mañana a las 18:00») o escribe «Sin fecha».",
    "priority": "¿Qué prioridad tiene? Escribe Alta, Media, Baja o «Sin prioridad».",
    "notes": "¿Qué instrucciones o notas quieres guardar? También puedes escribir «Sin notas».",
    "confirm": "Escribe «Confirmar» para guardar o «Cancelar» para salir.",
    "saved": "Tarea guardada en CampusUNSA.",
    "cancelled": "Borrador cancelado.",
}
NEW_TASK = frozenset({"/nueva", "/guardar", "nueva tarea", "agregar tarea"})
CANCEL = frozenset({"/cancelar", "cancelar"})
CONFIRM = frozenset({"/confirmar", "confirmar", "si", "si, guardar"})


class TaskConversation(BaseModel):
    id: UUID
    step: DraftStep = "title"
    fields: CreateManualAssignmentRequest | None = None
    last_event: str = ""
    reply: str = ""
    processed_events: list[str] = Field(default_factory=list)
    component_known: bool = False

    def move(self, step: DraftStep, reply: str | None = None) -> str:
        self.step = step
        return reply if reply is not None else PROMPTS[step]

    def advance(
        self, text: str, received_at: datetime, courses: list[tuple[str, str]],
    ) -> str:
        normalized = " ".join(normalize(text).split())
        if self.step == "title":
            if len(text) > 500:
                return "El título puede tener hasta 500 caracteres."
            self.fields = CreateManualAssignmentRequest(title=text)
            return self.move("course", course_choices(courses))
        fields = self.fields
        if fields is None:
            return self.move("title")
        if self.step == "course":
            matches = [
                code for code, name in courses
                if normalized in (normalize(code), normalize(name))
            ]
            if normalized != "sin curso" and len(matches) != 1:
                return course_choices(courses, "No pude identificar un solo curso.")
            fields.course_code = matches[0] if matches else None
            return self.next_after_course(courses)
        if self.step == "component":
            if normalized not in COMPONENTS:
                return PROMPTS["component"]
            fields.component_type = COMPONENTS[normalized]
            self.component_known = True
            return self.next_after_course(courses)
        if self.step == "deadline":
            deadline = parse_deadline(text, received_at)
            if normalized != "sin fecha" and deadline is None:
                return PROMPTS["deadline"]
            fields.due_date = deadline
            return self.next_after_deadline(courses)
        if self.step == "priority":
            if normalized == "alta":
                fields.priority = "ALTA"
            elif normalized == "media":
                fields.priority = "MEDIA"
            elif normalized == "baja":
                fields.priority = "BAJA"
            elif normalized != "sin prioridad":
                return PROMPTS["priority"]
            return self.move("notes") if fields.notes is None else self.move("confirm", self.summary(courses))
        if self.step == "notes":
            if len(text) > 2000:
                return "Las notas pueden tener hasta 2000 caracteres."
            fields.notes = None if normalized == "sin notas" else text
            return self.move("confirm", self.summary(courses))
        return self.summary(courses)

    def next_after_course(self, courses: list[tuple[str, str]]) -> str:
        if not self.component_known:
            return self.move("component")
        if self.fields is None or self.fields.due_date is None:
            return self.move("deadline")
        return self.next_after_deadline(courses)

    def next_after_deadline(self, courses: list[tuple[str, str]]) -> str:
        if self.fields is None or self.fields.priority is None:
            return self.move("priority")
        if self.fields.notes is None:
            return self.move("notes")
        return self.move("confirm", self.summary(courses))

    def summary(self, courses: list[tuple[str, str]]) -> str:
        task = self.fields
        if task is None:
            return PROMPTS["title"]
        course = dict(courses).get(task.course_code or "", task.course_code or "Sin curso")
        component = "Laboratorio" if task.component_type == "LABORATORIO" else "Teoría"
        due = deadline_in_lima(task.due_date).strftime("%d/%m/%Y a las %H:%M") if task.due_date else "Sin fecha"
        return (
            f"{task.title}\nCurso: {course}\nTipo: {component}\nEntrega: {due}\n"
            f"Prioridad: {task.priority or 'Sin prioridad'}\nNotas: {task.notes or 'Sin notas'}\n"
            + PROMPTS["confirm"]
        )


def course_choices(courses: list[tuple[str, str]], introduction: str = "") -> str:
    choices = "\n".join(f"{code} · {name}" for code, name in courses[:8])
    return "\n".join(part for part in (introduction, PROMPTS["course"], choices) if part)


def parse_deadline(text: str, reference: datetime) -> datetime | None:
    try:
        return resolve_deadline(ParseTaskRequest(
            message=text, reference_time=reference, timezone=LIMA.key,
        )).due_date
    except ValueError:
        return None
