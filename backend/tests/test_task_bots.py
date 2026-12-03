"""Contract tests for task capture, private queries, and scheduled reminders."""

import asyncio
import os
from contextlib import nullcontext
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import main
from app.models.classroom import ClassroomAssignment
from app.models.user import User
from app.repositories.academic_repo import AcademicSyncRepository
from app.services.messaging.task_reminders import dispatch_task_reminder
from app.services.messaging.webhook_queue import TELEGRAM_QUEUE_NAMESPACE
from app.services.messaging.whatsapp_worker import WhatsAppTaskQueue, process_telegram_one
from app.services.tasks.task_parser import NLPTaskParserService
from app.services.tasks.whatsapp import TaskService
import test_assignment_completion as board_tests
from test_whatsapp_tasks import delivery, parsed

completion_db = board_tests.completion_db

NOW = datetime(2026, 12, 2, 15, 0, tzinfo=timezone.utc)


@pytest.fixture
def student(completion_db: Session) -> User:
    owner = User(email="messaging-owner@unsa.edu.pe", phone_number="+51999888777", telegram_chat_id="321123")
    completion_db.add(owner)
    completion_db.commit()
    return owner


def gateway() -> AsyncMock:
    outbound = AsyncMock()
    outbound.send_text.return_value = True
    return outbound


def add_task(db: Session, owner: User, due: datetime, *, completed: bool = False) -> ClassroomAssignment:
    assignment = ClassroomAssignment(
        user_id=owner.id,
        classroom_assignment_id=str(uuid4()),
        title="Deliver laboratory report",
        due_date=due,
        state="PUBLISHED",
        origin="manual",
        is_completed=completed,
    )
    db.add(assignment)
    db.commit()
    return assignment


def test_telegram_creates_one_owned_task_and_confirms(completion_db: Session, student: User) -> None:
    owner_id = student.id
    completion_db.commit()
    outbound = gateway()
    parser = parsed()
    service = TaskService(completion_db, parser, outbound)
    assert asyncio.run(service.create_from_telegram(14, "321123", "Deliver my report Friday at 18:00", NOW)) == "created"
    assert asyncio.run(service.create_from_telegram(14, "321123", "Deliver my report Friday at 18:00", NOW)) == "duplicate"
    assert asyncio.run(service.create_from_telegram(15, "999999", "Deliver my report Friday at 18:00", NOW)) == "unlinked"
    (assignment,) = completion_db.scalars(select(ClassroomAssignment)).all()
    assert (assignment.user_id, assignment.origin) == (owner_id, "telegram")
    assert AcademicSyncRepository.clear_assignments(completion_db, owner_id) == 0
    assert AcademicSyncRepository.list_assignments(completion_db, owner_id) == [assignment]
    assert outbound.send_text.await_count == 1
    assert outbound.send_text.call_args.args[0] == "321123"
    parser.parse.assert_awaited_once()


def test_whatsapp_lists_only_own_pending_tasks(completion_db: Session, student: User) -> None:
    add_task(completion_db, student, NOW + timedelta(hours=2))
    other = User(email="messaging-other@unsa.edu.pe")
    completion_db.add(other)
    completion_db.commit()
    hidden = add_task(completion_db, other, NOW + timedelta(hours=2))
    hidden.title = "Private other task"
    completion_db.commit()
    outbound = gateway()
    parser = parsed()
    assert asyncio.run(TaskService(completion_db, parser, outbound).create_from_whatsapp(delivery("/tareas"))) == "listed"
    text = outbound.send_text.call_args.args[1]
    assert "Deliver laboratory report" in text and "Private other task" not in text
    parser.parse.assert_not_awaited()


def test_reminder_sends_once_per_channel_and_window(completion_db: Session, student: User) -> None:
    add_task(completion_db, student, NOW + timedelta(hours=23))
    wa, telegram = gateway(), gateway()
    assert dispatch_task_reminder(completion_db, wa, "whatsapp", NOW)
    assert not dispatch_task_reminder(completion_db, wa, "whatsapp", NOW)
    assert dispatch_task_reminder(completion_db, telegram, "telegram", NOW)
    assert not dispatch_task_reminder(completion_db, telegram, "telegram", NOW)
    assert wa.send_text.call_args.args[0] == "+51999888777"
    assert telegram.send_text.call_args.args[0] == "321123"
    last_hour = NOW + timedelta(hours=22, minutes=15)
    assert not dispatch_task_reminder(completion_db, wa, "whatsapp", last_hour)
    assert dispatch_task_reminder(completion_db, telegram, "telegram", last_hour)
    assert "Deliver laboratory report" in wa.send_text.call_args.args[1]
    assert wa.send_text.await_count == 1
    assert telegram.send_text.await_count == 2


def test_failed_delivery_retries_and_rechecks_completion_and_binding(
    completion_db: Session, student: User,
) -> None:
    assignment = add_task(completion_db, student, NOW + timedelta(minutes=40))
    owner_id, assignment_id = student.id, assignment.id
    completion_db.commit()
    outbound = gateway()
    outbound.send_text.side_effect = [False, True]
    assert dispatch_task_reminder(completion_db, outbound, "telegram", NOW)
    assert not dispatch_task_reminder(completion_db, outbound, "telegram", NOW)
    owner = completion_db.get(User, owner_id)
    assert owner is not None
    owner.telegram_chat_id = None
    completion_db.commit()
    assert not dispatch_task_reminder(completion_db, outbound, "telegram", NOW + timedelta(minutes=5))
    assignment = completion_db.get(ClassroomAssignment, assignment_id)
    assert assignment is not None
    assignment.is_completed = True
    owner = completion_db.get(User, owner_id)
    assert owner is not None
    owner.telegram_chat_id = "321124"
    completion_db.commit()
    assert not dispatch_task_reminder(completion_db, outbound, "telegram", NOW + timedelta(minutes=5))
    assert outbound.send_text.await_count == 1


def test_reminder_retries_after_backoff_and_tracks_changed_deadline(
    completion_db: Session, student: User,
) -> None:
    assignment = add_task(completion_db, student, NOW + timedelta(minutes=40))
    assignment_id = assignment.id
    completion_db.commit()
    outbound = gateway()
    outbound.send_text.side_effect = [False, True, True]
    assert dispatch_task_reminder(completion_db, outbound, "telegram", NOW)
    assert not dispatch_task_reminder(completion_db, outbound, "telegram", NOW + timedelta(seconds=29))
    assert dispatch_task_reminder(completion_db, outbound, "telegram", NOW + timedelta(seconds=30))
    assert not dispatch_task_reminder(completion_db, outbound, "telegram", NOW + timedelta(seconds=40))
    assignment = completion_db.get(ClassroomAssignment, assignment_id)
    assert assignment is not None
    assignment.due_date = NOW + timedelta(minutes=45)
    completion_db.commit()
    assert dispatch_task_reminder(completion_db, outbound, "telegram", NOW + timedelta(seconds=50))
    assert outbound.send_text.await_count == 3


@pytest.mark.skipif(
    not os.environ.get("WHATSAPP_WEBHOOK_TEST_REDIS_URL"),
    reason="Set WHATSAPP_WEBHOOK_TEST_REDIS_URL to an isolated Redis database",
)
def test_telegram_webhook_queue_delivers_exactly_one_student_task(
    completion_db: Session, student: User, monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis_url = os.environ["WHATSAPP_WEBHOOK_TEST_REDIS_URL"]
    monkeypatch.setattr(main.settings, "REDIS_URL", redis_url)
    monkeypatch.setattr(main.settings, "TELEGRAM_BOT_TOKEN", SecretStr("synthetic:telegram-bot"))
    monkeypatch.setattr(main.settings, "TELEGRAM_WEBHOOK_SECRET", SecretStr("test-telegram-secret"))
    outbound, parser = gateway(), NLPTaskParserService()
    update_id = uuid4().int >> 97
    student_id = student.id
    completion_db.commit()
    monkeypatch.setattr(
        "app.services.messaging.whatsapp_worker.SessionLocal", lambda: nullcontext(completion_db),
    )

    async def run_worker() -> None:
        redis = Redis.from_url(redis_url, decode_responses=True)
        queue = WhatsAppTaskQueue(redis, namespace=TELEGRAM_QUEUE_NAMESPACE)
        try:
            assert await process_telegram_one(queue, parser, outbound)
            assert not await process_telegram_one(queue, parser, outbound)
        finally:
            await redis.delete(queue.pending, queue.inflight, f"{TELEGRAM_QUEUE_NAMESPACE}:event:{update_id}")
            await redis.aclose()

    update = {
        "update_id": update_id,
        "message": {"chat": {"id": 321123, "type": "private"}, "text": "/guardar Entregar informe mañana a las 18:00"},
    }
    headers = {"X-Telegram-Bot-Api-Secret-Token": "test-telegram-secret"}
    uri = "/api/v1/webhooks/telegram"
    async def wait_until_stopped(
        queue: WhatsAppTaskQueue, task_parser: object, channel: object, stopping: asyncio.Event,
    ) -> None:
        await stopping.wait()

    monkeypatch.setattr(main, "run_telegram_task_worker", wait_until_stopped)
    monkeypatch.setattr(main.settings, "TASK_REMINDERS_ENABLED", False)
    monkeypatch.setattr(main.settings, "EVOLUTION_API_KEY", SecretStr(""))
    # Run the normal lifespan with an inert worker so the test controls claim timing.
    with TestClient(main.app) as client:
        assert client.post(uri, json=update).status_code == 401
        group = {**update, "message": {**update["message"], "chat": {"id": -321123, "type": "group"}}}
        assert client.post(uri, json=group, headers=headers).json() == {"ok": True}
        for _ in range(2):
            assert client.post(uri, json=update, headers=headers).json() == {"ok": True}
        asyncio.run(run_worker())
        for offset, response in enumerate(("Sin curso", "Teoría", "Sin prioridad", "Sin notas", "Confirmar"), start=1):
            answer = {**update, "update_id": update_id + offset, "message": {**update["message"], "text": response}}
            assert client.post(uri, json=answer, headers=headers).json() == {"ok": True}
            asyncio.run(run_worker())

    (assignment,) = completion_db.scalars(select(ClassroomAssignment)).all()
    assert (assignment.user_id, assignment.origin) == (student_id, "telegram")
    assert assignment.title == "Entregar informe"
    assert assignment.due_date is not None
    assert assignment.due_date.hour == 23
    assert outbound.send_text.await_count == 6
