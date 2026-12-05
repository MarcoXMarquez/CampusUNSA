"""Acceptance coverage for task fields, account-scoped details and reminder costs."""

import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.orm import Session

from app.models.classroom import ClassroomAssignment
from app.models.user import User
from app.services.messaging.task_reminders import dispatch_task_reminder
from app.services.tasks.whatsapp import TaskService
import test_whatsapp_tasks as whatsapp_tests

completion_db = whatsapp_tests.completion_db
student = whatsapp_tests.student
NOW = datetime(2026, 12, 2, 16, tzinfo=timezone.utc)


@pytest.mark.parametrize("channel", ["whatsapp", "telegram"])
def test_chat_creation_requires_confirmation_and_saves_all_board_fields(
    completion_db: Session, student: User, channel: str,
) -> None:
    student.telegram_chat_id = "123456"
    student_id = student.id
    completion_db.commit()
    redis = MagicMock()
    values: dict[str, str] = {}
    redis.get.side_effect = values.get
    redis.set.side_effect = lambda key, value, **options: values.__setitem__(key, value)
    gateway = AsyncMock()
    gateway.send_text.return_value = True
    service = TaskService(completion_db, whatsapp_tests.parsed(), gateway, redis=redis)
    messages = [
        "/nueva", "Compiler report", "COMP", "Laboratorio", "mañana a las 18:00",
        "Alta", "Include the logs", "Confirmar",
    ]

    for number, text in enumerate(messages):
        if channel == "telegram":
            outcome = asyncio.run(service.create_from_telegram(number, "123456", text, NOW))
        else:
            event = whatsapp_tests.delivery(text)
            event.payload.data.key.id = str(number)
            event.received_at = NOW
            outcome = asyncio.run(service.create_from_whatsapp(event))
        if text == "Include the logs":
            assert "Confirma" in gateway.send_text.call_args.args[1]
            with completion_db.begin():
                assert completion_db.query(ClassroomAssignment).count() == 0

    assert outcome == "created"
    task = completion_db.query(ClassroomAssignment).filter_by(user_id=student_id).one()
    assert task.course_code == "COMP"
    assert task.component_type == "LABORATORIO"
    assert task.description == "Include the logs"
    assert task.priority == "ALTA"
    assert task.due_date.replace(tzinfo=timezone.utc) == datetime(2026, 12, 3, 23, tzinfo=timezone.utc)
    assert task.origin == channel


def test_task_detail_is_resolved_before_parser(
    completion_db: Session, student: User,
) -> None:
    expected_link = "https://aulavirtual.unsa.edu.pe/mod/assign/view.php?id=123"
    completion_db.add(ClassroomAssignment(
        user_id=student.id, classroom_assignment_id="visible", title="Compiler report", state="PUBLISHED",
        origin="moodle_ical", description="Include the parsing logs",
        alternate_link=expected_link,
    ))
    completion_db.commit()
    gateway = AsyncMock()
    gateway.send_text.return_value = True
    parser = whatsapp_tests.parsed()
    service = TaskService(completion_db, parser, gateway)
    result = asyncio.run(service.create_from_whatsapp(whatsapp_tests.delivery(
        "¿De qué trata el Compiler report?",
    )))
    assert result == "listed"
    reply_lines = gateway.send_text.call_args.args[1].splitlines()
    assert "Include the parsing logs" in reply_lines
    assert expected_link in reply_lines
    parser.parse.assert_not_awaited()


def test_whatsapp_does_not_repeat_a_reminder_in_the_last_hour(
    completion_db: Session, student: User,
) -> None:
    completion_db.add(ClassroomAssignment(
        user_id=student.id, classroom_assignment_id="late", title="Assignment", state="PUBLISHED",
        origin="classroom", due_date=NOW + timedelta(hours=22),
    ))
    completion_db.commit()
    gateway = AsyncMock()
    gateway.send_text.return_value = True
    assert dispatch_task_reminder(completion_db, gateway, "whatsapp", NOW)
    assert not dispatch_task_reminder(completion_db, gateway, "whatsapp", NOW + timedelta(hours=21))
    gateway.send_text.assert_awaited_once()
