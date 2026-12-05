"""TDD tests for current-calendar-year academic sync filtering and Moodle iCal normalization."""

from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base
from app.models.classroom import ClassroomAssignment, CourseExternalSource
from app.models.user import User
from app.services.academic.year_filter import (
    is_assignment_in_current_year,
    should_include_classroom_course,
)
from app.services.classroom.classroom_sync import ClassroomSyncService
from app.services.dutic.dutic_ical import DuticIcalService

REF_NOW = datetime(2026, 6, 15, 15, 0, tzinfo=timezone.utc)


@pytest.fixture
def sync_db() -> Session:
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = session_local()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture
def sync_user(sync_db: Session) -> User:
    user = User(
        email="student.sync@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
    )
    sync_db.add(user)
    sync_db.commit()
    sync_db.refresh(user)
    return user


def test_year_filter_enforces_lima_calendar_year_boundaries() -> None:
    # 2026-01-01T04:59:00Z is 2025-12-31 23:59 in America/Lima -> previous year
    prev_year_utc = datetime(2026, 1, 1, 4, 59, tzinfo=timezone.utc)
    # 2026-01-01T05:00:00Z is 2026-01-01 00:00 in America/Lima -> current year
    curr_year_utc = datetime(2026, 1, 1, 5, 0, tzinfo=timezone.utc)
    next_year_utc = datetime(2027, 2, 10, 12, 0, tzinfo=timezone.utc)

    assert is_assignment_in_current_year(prev_year_utc, now=REF_NOW) is False
    assert is_assignment_in_current_year(curr_year_utc, now=REF_NOW) is True
    assert is_assignment_in_current_year(next_year_utc, now=REF_NOW) is True


def test_year_filter_uses_creation_or_update_time_when_due_date_missing() -> None:
    assert (
        is_assignment_in_current_year(
            None,
            creation_time="2024-09-10T12:00:00Z",
            update_time="2024-09-12T12:00:00Z",
            now=REF_NOW,
        )
        is False
    )
    assert (
        is_assignment_in_current_year(
            None,
            creation_time="2026-04-01T14:00:00Z",
            now=REF_NOW,
        )
        is True
    )
    assert (
        is_assignment_in_current_year(
            None,
            course_creation_time="2023-08-01T14:00:00Z",
            now=REF_NOW,
        )
        is False
    )


def test_classroom_course_filter_skips_unarchived_previous_year_courses() -> None:
    old_course = {
        "id": "old-2023",
        "name": "Calculo I 2023",
        "creationTime": "2023-08-10T12:00:00Z",
        "updateTime": "2023-12-15T12:00:00Z",
    }
    new_empty_course = {
        "id": "new-2026",
        "name": "Ingenieria de Software",
        "creationTime": "2026-03-20T12:00:00Z",
        "updateTime": "2026-03-20T12:00:00Z",
    }

    assert should_include_classroom_course(old_course, kept_assignments_count=0, raw_assignments_count=3, now=REF_NOW) is False
    assert should_include_classroom_course(old_course, kept_assignments_count=0, raw_assignments_count=0, now=REF_NOW) is False
    assert should_include_classroom_course(old_course, kept_assignments_count=1, raw_assignments_count=3, now=REF_NOW) is True
    assert should_include_classroom_course(new_empty_course, kept_assignments_count=0, raw_assignments_count=0, now=REF_NOW) is True


def test_classroom_sync_skips_old_courses_and_old_tasks_without_deleting_existing_rows(
    sync_db: Session, sync_user: User
) -> None:
    # Pre-existing legacy row from 2025 must remain untouched (non-destructive)
    legacy = ClassroomAssignment(
        user_id=sync_user.id,
        classroom_assignment_id="legacy-2025",
        title="Old Stored Task",
        origin="classroom",
        state="PUBLISHED",
        due_date=datetime(2025, 10, 1, 12, 0, tzinfo=timezone.utc),
    )
    sync_db.add(legacy)
    sync_db.commit()

    courses = [
        {
            "id": "course-2024",
            "name": "Old Unarchived Course",
            "creationTime": "2024-04-01T10:00:00Z",
            "updateTime": "2024-07-15T10:00:00Z",
        },
        {
            "id": "course-2026",
            "name": "Current Year Course",
            "creationTime": "2026-03-15T10:00:00Z",
            "updateTime": "2026-05-01T10:00:00Z",
        },
    ]

    def _coursework(_token: str, course_id: str) -> list[dict[str, object]]:
        if course_id == "course-2024":
            return [
                {
                    "id": "old-task-1",
                    "title": "Homework 2024",
                    "dueDate": {"year": 2024, "month": 5, "day": 10},
                    "state": "PUBLISHED",
                }
            ]
        return [
            {
                "id": "old-task-in-current-course",
                "title": "Copied Old Task",
                "dueDate": {"year": 2025, "month": 11, "day": 1},
                "state": "PUBLISHED",
            },
            {
                "id": "current-task-1",
                "title": "Current Task 2026",
                "dueDate": {"year": 2026, "month": 10, "day": 20},
                "state": "PUBLISHED",
            },
        ]

    with (
        patch("app.services.classroom.classroom_sync.ClassroomApiClient.fetch_courses", return_value=courses),
        patch("app.services.classroom.classroom_sync.ClassroomApiClient.fetch_coursework", side_effect=_coursework),
    ):
        result = ClassroomSyncService.sync_student_classroom(sync_db, sync_user, token="fake-access-token")

    assert result.synced_courses_count == 1
    assert result.synced_assignments_count == 1
    source_ids = [row.external_course_id for row in sync_db.query(CourseExternalSource).all()]
    assert source_ids == ["course-2026"]
    assignment_ids = {row.classroom_assignment_id for row in sync_db.query(ClassroomAssignment).all()}
    assert assignment_ids == {"legacy-2025", "current-task-1"}


def test_dutic_ical_normalizes_short_preset_time_and_filters_previous_year_events(
    sync_db: Session, sync_user: User
) -> None:
    week_url = "https://aulavirtual.unsa.edu.pe/2026B/calendar/export_execute.php?userid=10&authtoken=tok123&preset_what=all&preset_time=weeknow"
    month_url = "https://aulavirtual.unsa.edu.pe/2026B/calendar/export_execute.php?userid=10&authtoken=tok123&preset_time=monthnow"
    with patch.object(DuticIcalService, "_verify_host_ip_safety"):
        norm_week = DuticIcalService.validate_calendar_url(week_url)
        norm_month = DuticIcalService.validate_calendar_url(month_url)
    assert "preset_time=recentupcoming" in norm_week
    assert "authtoken=tok123" in norm_week
    assert "preset_time=recentupcoming" in norm_month

    ics_payload = (
        "BEGIN:VCALENDAR\n"
        "BEGIN:VEVENT\n"
        "UID:old-2024@aulavirtual.unsa.edu.pe\n"
        "SUMMARY:Old Lab 2024\n"
        "CATEGORIES:OLD_COURSE\n"
        "DTEND:20241120T235900Z\n"
        "END:VEVENT\n"
        "BEGIN:VEVENT\n"
        "UID:new-2026@aulavirtual.unsa.edu.pe\n"
        "SUMMARY:Current Lab 2026\n"
        "CATEGORIES:CURR_COURSE\n"
        "DTEND:20261120T235900Z\n"
        "END:VEVENT\n"
        "END:VCALENDAR\n"
    )
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.headers = {"content-type": "text/calendar"}
    mock_resp.text = ics_payload

    with patch("httpx.Client.get", return_value=mock_resp):
        result = DuticIcalService.sync_student_moodle_ical(
            sync_db, sync_user, prevalidated_url=norm_week
        )

    assert result.synced_assignments_count == 1
    assert sync_user.last_moodle_sync_at is not None
    titles = [row.title for row in sync_db.query(ClassroomAssignment).all()]
    assert titles == ["Current Lab 2026"]
