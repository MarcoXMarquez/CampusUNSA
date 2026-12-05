"""TDD tests for periodic academic sync internal endpoint and batch scheduler."""

import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.v1 import internal_jobs
from app.core.config import settings
from app.core.database import Base
from app.main import app
from app.models.user import User
from app.services.jobs.academic_sync_dispatch import (
    AcademicSyncSummary,
    run_periodic_academic_sync,
)
from app.services.messaging.webhook_queue import get_webhook_redis


def test_sync_academic_route_is_excluded_from_openapi_and_requires_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert "/api/v1/internal/jobs/sync-academic" not in app.openapi()["paths"]
    monkeypatch.setattr(settings, "INTERNAL_CRON_SECRET", SecretStr(""))
    client = TestClient(app)
    assert client.post("/api/v1/internal/jobs/sync-academic").status_code == 503

    monkeypatch.setattr(settings, "INTERNAL_CRON_SECRET", SecretStr("x" * 32))
    assert client.post("/api/v1/internal/jobs/sync-academic").status_code == 401


def test_sync_academic_endpoint_executes_with_valid_bearer_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "INTERNAL_CRON_SECRET", SecretStr("x" * 32))
    fake_redis = AsyncMock()
    monkeypatch.setitem(app.dependency_overrides, get_webhook_redis, lambda: fake_redis)
    expected = AcademicSyncSummary(
        acquired_lock=True,
        classroom_synced=2,
        moodle_synced=3,
        classroom_errors=0,
        moodle_errors=1,
        elapsed_ms=120,
    )
    runner = AsyncMock(return_value=expected)
    monkeypatch.setattr(internal_jobs, "run_periodic_academic_sync", runner)

    try:
        client = TestClient(app)
        response = client.post(
            "/api/v1/internal/jobs/sync-academic",
            headers={"Authorization": f"Bearer {'x' * 32}"},
        )
        assert response.status_code == 200
        assert response.json() == expected.model_dump()
        runner.assert_awaited_once_with(fake_redis)
    finally:
        app.dependency_overrides.pop(get_webhook_redis, None)


def test_periodic_academic_sync_skips_when_lock_is_held() -> None:
    fake_redis = AsyncMock()
    fake_redis.set.return_value = False
    summary = asyncio.run(run_periodic_academic_sync(fake_redis))
    assert summary.acquired_lock is False
    fake_redis.eval.assert_not_awaited()


def test_periodic_academic_sync_selects_stale_users_and_stops_on_rate_limit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    now = datetime.now(timezone.utc)
    with session_local() as db:
        db.add_all(
            [
                User(
                    email="stale@unsa.edu.pe",
                    role="student",
                    is_active=True,
                    google_refresh_token="enc-tok-1",
                    google_classroom_sync_status="CONNECTED",
                    last_classroom_sync_at=now - timedelta(hours=2),
                    moodle_calendar_url="enc-ics-1",
                    moodle_calendar_sync_status="SYNCED",
                    last_moodle_sync_at=now - timedelta(hours=2),
                ),
                User(
                    email="fresh@unsa.edu.pe",
                    role="student",
                    is_active=True,
                    google_refresh_token="enc-tok-2",
                    google_classroom_sync_status="SYNCED",
                    last_classroom_sync_at=now - timedelta(minutes=5),
                    moodle_calendar_url="enc-ics-2",
                    moodle_calendar_sync_status="SYNCED",
                    last_moodle_sync_at=now - timedelta(minutes=5),
                ),
                User(
                    email="reauth@unsa.edu.pe",
                    role="student",
                    is_active=True,
                    google_refresh_token="enc-tok-3",
                    google_classroom_sync_status="NEEDS_REAUTH",
                    moodle_calendar_url="enc-ics-3",
                    moodle_calendar_sync_status="NEEDS_REAUTH",
                ),
            ]
        )
        db.commit()

    fake_redis = AsyncMock()
    fake_redis.set.return_value = True
    fake_redis.eval.return_value = 1

    classroom_mock = MagicMock()
    moodle_mock = MagicMock(side_effect=HTTPException(status_code=429, detail="rate limited"))

    monkeypatch.setattr("app.services.jobs.academic_sync_dispatch.SessionLocal", session_local)
    monkeypatch.setattr(
        "app.services.jobs.academic_sync_dispatch.ClassroomSyncService.sync_student_classroom",
        classroom_mock,
    )
    monkeypatch.setattr(
        "app.services.jobs.academic_sync_dispatch.DuticIcalService.sync_student_moodle_ical",
        moodle_mock,
    )

    try:
        summary = asyncio.run(run_periodic_academic_sync(fake_redis))
        assert summary.acquired_lock is True
        assert summary.classroom_synced == 1
        assert summary.moodle_synced == 0
        assert summary.moodle_errors == 1
        classroom_mock.assert_called_once()
        moodle_mock.assert_called_once()
        fake_redis.eval.assert_awaited_once()
    finally:
        Base.metadata.drop_all(bind=engine)
