"""Calendar-year filtering helpers for Classroom and DUTIC Moodle synchronization."""

from collections.abc import Mapping
from datetime import datetime, timezone
from typing import Any, Optional
from zoneinfo import ZoneInfo

LIMA_TZ = ZoneInfo("America/Lima")


def current_lima_year(now: Optional[datetime] = None) -> int:
    """Return the active calendar year in America/Lima."""
    reference = now or datetime.now(timezone.utc)
    if reference.tzinfo is None:
        reference = reference.replace(tzinfo=timezone.utc)
    return reference.astimezone(LIMA_TZ).year


def parse_iso_timestamp(raw: Any) -> Optional[datetime]:
    """Parse an ISO-8601 / RFC 3339 timestamp into a timezone-aware UTC datetime."""
    if not isinstance(raw, str) or not raw.strip():
        return None
    normalized = raw.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _datetime_lima_year(value: datetime) -> int:
    aware = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
    return aware.astimezone(LIMA_TZ).year


def is_assignment_in_current_year(
    due_date: Optional[datetime],
    *,
    creation_time: Any = None,
    update_time: Any = None,
    course_creation_time: Any = None,
    course_update_time: Any = None,
    now: Optional[datetime] = None,
) -> bool:
    """Accept assignments due in the current/future Lima year or created/updated this year when undated."""
    target_year = current_lima_year(now)
    if due_date is not None:
        return _datetime_lima_year(due_date) >= target_year

    timestamps = [
        ts
        for ts in (
            parse_iso_timestamp(creation_time),
            parse_iso_timestamp(update_time),
            parse_iso_timestamp(course_creation_time),
            parse_iso_timestamp(course_update_time),
        )
        if ts is not None
    ]
    if not timestamps:
        return True
    return max(_datetime_lima_year(ts) for ts in timestamps) >= target_year


def should_include_classroom_course(
    course_item: Mapping[str, Any],
    *,
    kept_assignments_count: int,
    raw_assignments_count: int,
    now: Optional[datetime] = None,
) -> bool:
    """Skip unarchived Classroom courses from previous years that have no current-year activity."""
    if kept_assignments_count > 0:
        return True

    target_year = current_lima_year(now)
    timestamps = [
        ts
        for ts in (
            parse_iso_timestamp(course_item.get("creationTime")),
            parse_iso_timestamp(course_item.get("updateTime")),
        )
        if ts is not None
    ]
    if timestamps:
        return max(_datetime_lima_year(ts) for ts in timestamps) >= target_year

    # When no timestamps exist on a course, skip it if all of its fetched assignments were outdated.
    return raw_assignments_count == 0
