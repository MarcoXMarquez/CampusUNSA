"""
DUTIC Moodle API endpoints:
- POST /api/v1/dutic/sync: Ingests courses & assignments from Moodle via internal AJAX
- GET /api/v1/dutic/courses: Lists synced Moodle courses for the authenticated student
- GET /api/v1/dutic/assignments: Lists synced Moodle coursework assignments
"""

from datetime import datetime, timezone
import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.dependencies import _resolve_authenticated_user
from app.core.database import get_db
from app.models.user import User
from app.repositories.academic_repo import AcademicSyncRepository
from app.schemas.dutic import (
    DuticAssignmentResponse,
    DuticCourseResponse,
    MoodleIcalImportRequest,
    MoodleIcalStatusResponse,
    MoodleIcalSubscribeRequest,
    MoodleIcalSubscribeResponse,
    MoodleIcalSyncRequest,
    SyncDuticRequest,
    SyncDuticResponse,
)
from app.services.dutic.dutic_ical import DuticIcalService
from app.services.dutic.dutic_sync import DuticSyncService
from app.core.token_encryption import encrypt_token

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post("/sync", response_model=SyncDuticResponse)
def sync_dutic(
    payload: SyncDuticRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> SyncDuticResponse:
    """
    Synchronizes active courses and coursework from UNSA DUTIC Moodle.
    Requires Bearer authentication and valid MoodleSession cookies.
    """
    return DuticSyncService.sync_student_dutic(
        db=db,
        user=current_user,
        moodle_session=payload.moodle_session,
        sesskey=payload.sesskey,
    )


@router.get("/courses", response_model=List[DuticCourseResponse])
def get_dutic_courses(
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> List[DuticCourseResponse]:
    """
    Retrieves all synced Moodle courses for the authenticated student.
    """
    return AcademicSyncRepository.list_courses(db, current_user.id, origin="moodle")


@router.get("/assignments", response_model=List[DuticAssignmentResponse])
def get_dutic_assignments(
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> List[DuticAssignmentResponse]:
    """
    Retrieves all synced Moodle coursework assignments for the authenticated student.
    """
    return AcademicSyncRepository.list_assignments(db, current_user.id, origin="moodle")


@router.get("/ical/status", response_model=MoodleIcalStatusResponse)
def get_moodle_ical_status(
    current_user: User = Depends(_resolve_authenticated_user),
) -> MoodleIcalStatusResponse:
    """
    Retrieves the status of the student's Moodle iCal calendar subscription.
    """
    is_connected = bool(current_user.moodle_calendar_url)
    return MoodleIcalStatusResponse(
        connected=is_connected,
        connected_at=current_user.moodle_calendar_connected_at,
        last_synced_at=current_user.last_moodle_sync_at,
        sync_status=current_user.moodle_calendar_sync_status,
    )


def _extract_http_error_message(exc: HTTPException) -> str:
    """Extracts a human-readable message from FastAPI HTTPException detail payloads."""
    detail = exc.detail
    if isinstance(detail, dict) and isinstance(detail.get("message"), str):
        return detail["message"]
    if isinstance(detail, str) and detail.strip():
        return detail.strip()
    return f"Moodle synchronization failed (HTTP {exc.status_code})"


@router.post("/ical/subscribe", response_model=MoodleIcalSubscribeResponse)
def subscribe_moodle_ical(
    payload: MoodleIcalSubscribeRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> MoodleIcalSubscribeResponse:
    """
    Validates, encrypts, and persists the student's Moodle iCalendar export URL.
    """
    canonical_url = DuticIcalService.validate_calendar_url(payload.calendar_url)
    now = datetime.now(timezone.utc)
    current_user.moodle_calendar_url = encrypt_token(canonical_url)
    current_user.moodle_calendar_connected_at = now
    current_user.moodle_calendar_sync_status = "CONNECTED"

    synced_assignments_count: int | None = None
    synced_at: datetime | None = None
    initial_sync_error: str | None = None

    try:
        sync_result = DuticIcalService.sync_student_moodle_ical(
            db=db,
            user=current_user,
            prevalidated_url=canonical_url,
        )
        synced_assignments_count = sync_result.synced_assignments_count
        synced_at = sync_result.synced_at
    except HTTPException as exc:
        db.commit()
        initial_sync_error = _extract_http_error_message(exc)
        logger.warning(
            "Initial Moodle iCal sync deferred after subscribe for user %s: %s",
            current_user.id,
            exc.detail,
        )

    return MoodleIcalSubscribeResponse(
        status="CONNECTED",
        connected_at=now,
        message="Moodle iCalendar feed successfully subscribed",
        synced_assignments_count=synced_assignments_count,
        synced_at=synced_at,
        initial_sync_error=initial_sync_error,
    )


@router.post("/ical/sync", response_model=SyncDuticResponse)
def sync_moodle_ical(
    payload: MoodleIcalSyncRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> SyncDuticResponse:
    """
    Synchronizes assignments from the student's subscribed Moodle iCal feed into PostgreSQL.
    """
    return DuticIcalService.sync_student_moodle_ical(
        db=db,
        user=current_user,
        calendar_url=payload.calendar_url,
    )


@router.post("/ical/import", response_model=SyncDuticResponse)
def import_moodle_ical(
    payload: MoodleIcalImportRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> SyncDuticResponse:
    """
    Imports assignments from a manually uploaded Moodle .ics calendar file.
    """
    return DuticIcalService.ingest_ical_content(
        db=db,
        user=current_user,
        ics_content=payload.ics_content,
    )
