"""Acceptance coverage for task fields, account-scoped details and reminder costs."""

import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.orm import Session

from app.models.classroom import ClassroomAssignment
from app.models.user import User
from app.services.messaging.otp_service import ChannelIdentifierConflictError, OTPService
from app.services.messaging.task_reminders import dispatch_task_reminder
from app.services.tasks.whatsapp import TaskService, direct_sender_and_otp
from test_messaging_otp import InMemoryTTLRedis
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


def test_private_whatsapp_chat_pairs_queries_and_receives_reminders(
    completion_db: Session, student: User,
) -> None:
    private_chat = "172400000012345@lid"
    delivery_recipient = "172400000012345:2@lid"
    redis = InMemoryTTLRedis()
    code, ttl, _, _, _ = OTPService.generate_otp(redis, user=student)
    assert code is not None and ttl == 300
    pairing = whatsapp_tests.delivery(code, jid=delivery_recipient)
    assert direct_sender_and_otp(pairing) == (private_chat, code)
    OTPService.verify_inbound_channel_otp(
        completion_db, redis, channel="whatsapp", identifier=private_chat, submitted_code=code,
    )
    assert student.whatsapp_lid == private_chat
    assert student.phone_number is None
    status = OTPService.get_status(redis, user=student)
    assert status["whatsapp_connected"]
    assert status["whatsapp_phone"] is None

    completion_db.add(ClassroomAssignment(
        user_id=student.id, classroom_assignment_id="lid-task", title="Private chat reminder",
        state="PUBLISHED", origin="manual", due_date=NOW + timedelta(hours=23),
    ))
    completion_db.commit()
    gateway = AsyncMock()
    gateway.send_text.return_value = True
    service = TaskService(completion_db, whatsapp_tests.parsed(), gateway)
    event = whatsapp_tests.delivery("/tareas", jid=delivery_recipient)
    assert asyncio.run(service.create_from_whatsapp(event)) == "listed"
    gateway.send_text.assert_awaited_once()
    assert gateway.send_text.call_args.args[0] == private_chat
    assert "Private chat reminder" in gateway.send_text.call_args.args[1]

    event.payload.data.key.remoteJidAlt = "51999888777@s.whatsapp.net"
    assert asyncio.run(service.create_from_whatsapp(event)) == "listed"
    assert gateway.send_text.call_args.args[0] == private_chat

    gateway.send_text.reset_mock()
    assert dispatch_task_reminder(completion_db, gateway, "whatsapp", NOW)
    assert not dispatch_task_reminder(completion_db, gateway, "whatsapp", NOW + timedelta(minutes=10))
    gateway.send_text.assert_awaited_once()
    assert gateway.send_text.call_args.args[0] == private_chat

    OTPService.unlink_channel(completion_db, redis, user=student, channel="whatsapp")
    assert not OTPService.get_status(redis, user=student)["whatsapp_connected"]
    completion_db.rollback()
    assert asyncio.run(service.create_from_whatsapp(event)) == "ignored"


def test_private_whatsapp_chat_cannot_be_claimed_by_another_student(
    completion_db: Session, student: User,
) -> None:
    private_chat = "172400000012345@lid"
    redis = InMemoryTTLRedis()
    first_code, _, _, _, _ = OTPService.generate_otp(redis, user=student)
    assert first_code is not None
    OTPService.verify_inbound_channel_otp(
        completion_db, redis, channel="whatsapp", identifier=private_chat, submitted_code=first_code,
    )
    assert student.phone_number is None
    another_student = User(email="another-whatsapp-student@unsa.edu.pe")
    completion_db.add(another_student)
    completion_db.commit()
    second_code, _, _, _, _ = OTPService.generate_otp(redis, user=another_student)
    assert second_code is not None
    with pytest.raises(ChannelIdentifierConflictError):
        OTPService.verify_inbound_channel_otp(
            completion_db, redis, channel="whatsapp", identifier=private_chat, submitted_code=second_code,
        )



def test_existing_phone_link_can_receive_messages_with_an_alternate_sender(
    completion_db: Session, student: User,
) -> None:
    gateway = AsyncMock()
    gateway.send_text.return_value = True
    phone = student.phone_number
    completion_db.commit()
    service = TaskService(completion_db, whatsapp_tests.parsed(), gateway)
    event = whatsapp_tests.delivery("/tareas", jid="172400000012345@lid")
    event.payload.data.key.remoteJidAlt = "51999888777@s.whatsapp.net"

    assert asyncio.run(service.create_from_whatsapp(event)) == "listed"
    assert gateway.send_text.call_args.args[0] == phone


def test_whatsapp_greeting_and_anaphora_followup_resolve_in_zero_tokens(
    completion_db: Session, student: User,
) -> None:
    redis = InMemoryTTLRedis()
    completion_db.add(ClassroomAssignment(
        user_id=student.id,
        classroom_assignment_id="anaphora-task",
        title="Proyecto Final Redes",
        description="Subir informe en PDF",
        alternate_link="https://classroom.google.com/c/123",
        state="PUBLISHED",
        origin="classroom",
        due_date=NOW + timedelta(hours=12),
    ))
    completion_db.commit()

    gateway = AsyncMock()
    gateway.send_text.return_value = True
    parser = AsyncMock()
    service = TaskService(completion_db, parser, gateway, redis=redis)

    # Greeting resolves without calling the NLP parser
    greeting_event = whatsapp_tests.delivery("Buenos dias Hugo!")
    assert asyncio.run(service.create_from_whatsapp(greeting_event)) == "help"
    parser.parse.assert_not_called()

    # Viewing task detail stores last task ID in Redis
    detail_event = whatsapp_tests.delivery("/detalle Proyecto Final Redes")
    assert asyncio.run(service.create_from_whatsapp(detail_event)) == "listed"

    # Short anaphora follow-up resolves from Redis in 0 tokens
    followup_event = whatsapp_tests.delivery("dame el enlace de eso")
    assert asyncio.run(service.create_from_whatsapp(followup_event)) == "listed"
    assert "https://classroom.google.com/c/123" in gateway.send_text.call_args.args[1]
    parser.parse.assert_not_called()
