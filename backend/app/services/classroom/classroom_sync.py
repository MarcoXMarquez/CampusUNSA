"""
Classroom Synchronization Service & API Adapter.
Orchestrates:
- Google Classroom REST API requests (Courses and Coursework)
- Idempotent upsert operations into PostgreSQL
- Error isolation: 401 Unauthorized -> Flag user as NEEDS_REAUTH
- Rate limiting: 429 Too Many Requests -> Controlled HTTPException
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo
import httpx
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.exceptions import (  # noqa: F401
    GoogleClassroomAuthError,
    GoogleClassroomError,
    GoogleClassroomRateLimitError,
)
from app.models.user import User
from app.repositories.academic_repo import AcademicSyncRepository
from app.schemas.classroom import SyncClassroomResponse
from app.services.academic.year_filter import (
    is_assignment_in_current_year,
    should_include_classroom_course,
)
from app.core.token_encryption import decrypt_token


class ClassroomApiClient:
    """
    HTTP client for the Google Classroom REST API v1.
    """
    BASE_URL = "https://classroom.googleapis.com/v1"
    MAX_PAGES = 10

    @classmethod
    def _fetch_paginated(
        cls,
        *,
        url: str,
        access_token: str,
        items_key: str,
        base_params: Optional[Dict[str, Any]] = None,
    ) -> List[Dict[str, Any]]:
        headers = {"Authorization": f"Bearer {access_token}"}
        collected: List[Dict[str, Any]] = []
        page_token: Optional[str] = None
        try:
            with httpx.Client(timeout=10.0) as client:
                for _ in range(cls.MAX_PAGES):
                    params = dict(base_params or {})
                    params.setdefault("pageSize", 100)
                    if page_token:
                        params["pageToken"] = page_token
                    response = client.get(url, headers=headers, params=params)
                    if response.status_code == 401:
                        raise GoogleClassroomAuthError("OAuth token expired or revoked")
                    if response.status_code == 429:
                        raise GoogleClassroomRateLimitError("Classroom API rate limit exceeded")
                    response.raise_for_status()
                    data = response.json()
                    collected.extend(data.get(items_key, []))
                    page_token = data.get("nextPageToken")
                    if not page_token:
                        break
            return collected
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 401:
                raise GoogleClassroomAuthError("OAuth token expired or revoked") from exc
            if exc.response.status_code == 429:
                raise GoogleClassroomRateLimitError("Classroom API rate limit exceeded") from exc
            raise GoogleClassroomError(f"HTTP error: {exc}") from exc
        except httpx.RequestError as exc:
            raise GoogleClassroomError(f"Network error communicating with Google: {exc}") from exc

    @classmethod
    def fetch_courses(cls, access_token: str) -> List[Dict[str, Any]]:
        """Fetches all active courses for the authenticated student across pages."""
        return cls._fetch_paginated(
            url=f"{cls.BASE_URL}/courses",
            access_token=access_token,
            items_key="courses",
            base_params={"courseStates": "ACTIVE"},
        )

    @classmethod
    def fetch_coursework(cls, access_token: str, course_id: str) -> List[Dict[str, Any]]:
        """Fetches all published coursework / assignments for a specific course across pages."""
        return cls._fetch_paginated(
            url=f"{cls.BASE_URL}/courses/{course_id}/courseWork",
            access_token=access_token,
            items_key="courseWork",
        )


class ClassroomSyncService:
    """
    Domain service for synchronizing Google Classroom data into PostgreSQL.
    """

    @staticmethod
    def _parse_due_datetime(
        due_date: Optional[Dict[str, int]],
        due_time: Optional[Dict[str, int]],
    ) -> Optional[datetime]:
        """
        Converts Classroom API dueDate and dueTime maps into a timezone-aware UTC datetime.
        """
        if not due_date:
            return None

        year = due_date.get("year")
        month = due_date.get("month")
        day = due_date.get("day")

        if not (year and month and day):
            return None

        if not due_time or ("hours" not in due_time and "minutes" not in due_time):
            lima_tz = ZoneInfo("America/Lima")
            return datetime(year, month, day, 23, 59, tzinfo=lima_tz).astimezone(timezone.utc)

        hours = due_time.get("hours", 23)
        minutes = due_time.get("minutes", 59)

        return datetime(year, month, day, hours, minutes, tzinfo=timezone.utc)

    @classmethod
    def sync_student_classroom(
        cls,
        db: Session,
        user: User,
        token: Optional[str] = None,
    ) -> SyncClassroomResponse:
        """
        Executes full course and assignment synchronization for a student.
        Persists and updates entities idempotently.
        """
        if token:
            effective_token = token
        else:
            if not user.google_refresh_token:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "CLASSROOM_NOT_CONNECTED",
                        "message": "Google Classroom account is not connected. Please connect via OAuth consent first.",
                    },
                )
            plain_refresh_token = decrypt_token(user.google_refresh_token)
            try:
                from app.services.classroom.google_oauth import GoogleOAuthService
                effective_token = GoogleOAuthService.refresh_access_token(plain_refresh_token)
            except GoogleClassroomAuthError as exc:
                user.classroom_sync_status = "NEEDS_REAUTH"
                user.google_classroom_sync_status = "NEEDS_REAUTH"
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={
                        "code": "NEEDS_REAUTH",
                        "message": "Google Classroom authorization expired or revoked. Reauthentication required.",
                    },
                ) from exc
            except GoogleClassroomError as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail={"code": "CLASSROOM_UPSTREAM_ERROR", "message": str(exc)},
                ) from exc

        try:
            courses_data = ClassroomApiClient.fetch_courses(effective_token)
        except GoogleClassroomAuthError as exc:
            user.classroom_sync_status = "NEEDS_REAUTH"
            user.google_classroom_sync_status = "NEEDS_REAUTH"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "NEEDS_REAUTH",
                    "message": "Google Classroom authorization expired or revoked. Reauthentication required.",
                },
            ) from exc
        except GoogleClassroomRateLimitError as exc:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "RATE_LIMIT_EXCEEDED",
                    "message": "Google Classroom API quota exceeded. Please retry in a few minutes.",
                },
            ) from exc
        except GoogleClassroomError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail={"code": "CLASSROOM_UPSTREAM_ERROR", "message": str(exc)},
            ) from exc

        synced_courses_count = 0
        synced_assignments_count = 0
        initial_inferred_year = user.inferred_curriculum_year
        needs_reconcile = False

        for course_item in courses_data:
            course_id_str = str(course_item.get("id"))
            course_name = course_item.get("name", "Untitled Course")
            section = course_item.get("section")
            alternate_link = course_item.get("alternateLink")

            # Fetch coursework first so unarchived previous-year courses with no current activity are skipped.
            try:
                coursework_data = ClassroomApiClient.fetch_coursework(
                    effective_token,
                    course_id_str,
                )
            except GoogleClassroomAuthError as exc:
                user.classroom_sync_status = "NEEDS_REAUTH"
                user.google_classroom_sync_status = "NEEDS_REAUTH"
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail={
                        "code": "NEEDS_REAUTH",
                        "message": "Google Classroom authorization expired during coursework sync.",
                    },
                ) from exc
            except GoogleClassroomRateLimitError as exc:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "code": "RATE_LIMIT_EXCEEDED",
                        "message": "Google Classroom rate limit exceeded during coursework sync.",
                    },
                ) from exc

            eligible_assignments: List[tuple[Dict[str, Any], Optional[datetime]]] = []
            scoped_raw_count = 0
            for assignment_item in coursework_data:
                item_course_id = assignment_item.get("courseId")
                if item_course_id and str(item_course_id) != course_id_str:
                    continue
                scoped_raw_count += 1
                due_dt = cls._parse_due_datetime(
                    assignment_item.get("dueDate"),
                    assignment_item.get("dueTime"),
                )
                if not is_assignment_in_current_year(
                    due_dt,
                    creation_time=assignment_item.get("creationTime"),
                    update_time=assignment_item.get("updateTime"),
                    course_creation_time=course_item.get("creationTime"),
                    course_update_time=course_item.get("updateTime"),
                ):
                    continue
                eligible_assignments.append((assignment_item, due_dt))

            if not should_include_classroom_course(
                course_item,
                kept_assignments_count=len(eligible_assignments),
                raw_assignments_count=scoped_raw_count,
            ):
                continue

            source, _user_ext, enrollment = AcademicSyncRepository.upsert_course_source(
                db,
                user=user,
                external_course_id=course_id_str,
                name=course_name,
                section=section,
                alternate_link=alternate_link,
                origin="classroom",
            )
            if source.mapping_status == "LINKED":
                needs_reconcile = needs_reconcile or (
                    user.inferred_curriculum_year != initial_inferred_year
                )
            synced_courses_count += 1

            for assignment_item, due_dt in eligible_assignments:
                assignment_id_str = str(assignment_item.get("id"))
                title = assignment_item.get("title", "Untitled Assignment")
                description = assignment_item.get("description")
                max_points = assignment_item.get("maxPoints")
                state = assignment_item.get("state", "PUBLISHED")
                assign_link = assignment_item.get("alternateLink")

                AcademicSyncRepository.upsert_assignment(
                    db,
                    user_id=user.id,
                    source_id=source.id,
                    course_code=source.course_code,
                    enrollment_id=enrollment.id if enrollment else None,
                    assignment_ref_id=assignment_id_str,
                    title=title,
                    description=description,
                    due_date=due_dt,
                    max_points=max_points,
                    state=state,
                    alternate_link=assign_link,
                    origin="classroom",
                )
                synced_assignments_count += 1
                if source.mapping_status != "LINKED" and title:
                    needs_reconcile = True

        if needs_reconcile or user.inferred_curriculum_year != initial_inferred_year:
            AcademicSyncRepository.reconcile_user_academic_links(db, user)

        # Mark user synchronization state as successful
        sync_timestamp = datetime.now(timezone.utc)
        user.classroom_sync_status = "SYNCED"
        user.google_classroom_sync_status = "SYNCED"
        user.last_classroom_sync_at = sync_timestamp
        db.commit()

        return SyncClassroomResponse(
            status="SYNCED",
            synced_courses_count=synced_courses_count,
            synced_assignments_count=synced_assignments_count,
            synced_at=sync_timestamp,
        )
