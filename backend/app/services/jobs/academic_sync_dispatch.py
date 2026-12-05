"""Redis-locked, batch-bounded periodic synchronization for Classroom and DUTIC Moodle iCal."""

import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import or_, select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.user import User
from app.services.classroom.classroom_sync import ClassroomSyncService
from app.services.dutic.dutic_ical import DuticIcalService

logger = logging.getLogger(__name__)
ACADEMIC_SYNC_LOCK_KEY = "jobs:academic_sync:lock"
ACADEMIC_SYNC_LOCK_TTL_SECONDS = 120

_RELEASE_LOCK = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
"""


class AcademicSyncSummary(BaseModel):
    acquired_lock: bool
    classroom_synced: int = 0
    moodle_synced: int = 0
    classroom_errors: int = 0
    moodle_errors: int = 0
    elapsed_ms: int = 0


def _list_stale_classroom_user_ids(cutoff: datetime, limit: int) -> list[UUID]:
    with SessionLocal() as db:
        rows = db.scalars(
            select(User.id)
            .where(
                User.is_active.is_(True),
                User.google_refresh_token.is_not(None),
                User.google_classroom_sync_status != "NEEDS_REAUTH",
                or_(
                    User.last_classroom_sync_at.is_(None),
                    User.last_classroom_sync_at <= cutoff,
                ),
            )
            .order_by(User.last_classroom_sync_at.asc().nulls_first(), User.id)
            .limit(limit)
        )
        return list(rows)


def _list_stale_moodle_user_ids(cutoff: datetime, limit: int) -> list[UUID]:
    with SessionLocal() as db:
        rows = db.scalars(
            select(User.id)
            .where(
                User.is_active.is_(True),
                User.moodle_calendar_url.is_not(None),
                User.moodle_calendar_sync_status != "NEEDS_REAUTH",
                or_(
                    User.last_moodle_sync_at.is_(None),
                    User.last_moodle_sync_at <= cutoff,
                ),
            )
            .order_by(User.last_moodle_sync_at.asc().nulls_first(), User.id)
            .limit(limit)
        )
        return list(rows)


def _sync_single_classroom(user_id: UUID) -> tuple[bool, bool]:
    """Return (succeeded, rate_limited) for one user's Classroom sync."""
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None:
            return False, False
        try:
            ClassroomSyncService.sync_student_classroom(db, user)
            return True, False
        except HTTPException as exc:
            logger.warning("Periodic Classroom sync HTTP %s", exc.status_code)
            return False, exc.status_code == 429
        except Exception as exc:
            logger.warning("Periodic Classroom sync failed (%s)", type(exc).__name__)
            return False, False


def _sync_single_moodle(user_id: UUID) -> tuple[bool, bool]:
    """Return (succeeded, rate_limited) for one user's Moodle iCal sync."""
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None:
            return False, False
        try:
            DuticIcalService.sync_student_moodle_ical(db, user)
            return True, False
        except HTTPException as exc:
            logger.warning("Periodic Moodle iCal sync HTTP %s", exc.status_code)
            return False, exc.status_code == 429
        except Exception as exc:
            logger.warning("Periodic Moodle iCal sync failed (%s)", type(exc).__name__)
            return False, False


async def run_periodic_academic_sync(client: Redis) -> AcademicSyncSummary:
    """Acquire a Redis mutex and refresh stale Classroom and Moodle iCal subscriptions."""
    started = time.monotonic()
    owner = uuid4().hex
    try:
        acquired = bool(
            await client.set(
                ACADEMIC_SYNC_LOCK_KEY,
                owner,
                nx=True,
                ex=ACADEMIC_SYNC_LOCK_TTL_SECONDS,
            )
        )
    except RedisError as error:
        logger.warning("Academic sync lock unavailable (%s)", type(error).__name__)
        return AcademicSyncSummary(
            acquired_lock=False, elapsed_ms=int((time.monotonic() - started) * 1000)
        )

    if not acquired:
        return AcademicSyncSummary(
            acquired_lock=False, elapsed_ms=int((time.monotonic() - started) * 1000)
        )

    summary = AcademicSyncSummary(acquired_lock=True)
    batch_size = settings.ACADEMIC_SYNC_BATCH_SIZE
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=settings.ACADEMIC_SYNC_INTERVAL_MINUTES)
    deadline = started + settings.ACADEMIC_SYNC_TIME_BUDGET_SECONDS

    try:
        classroom_ids = await asyncio.to_thread(_list_stale_classroom_user_ids, cutoff, batch_size)
        for user_id in classroom_ids:
            if time.monotonic() >= deadline:
                break
            ok, rate_limited = await asyncio.to_thread(_sync_single_classroom, user_id)
            if ok:
                summary.classroom_synced += 1
            else:
                summary.classroom_errors += 1
                if rate_limited:
                    break

        moodle_ids = await asyncio.to_thread(_list_stale_moodle_user_ids, cutoff, batch_size)
        for user_id in moodle_ids:
            if time.monotonic() >= deadline:
                break
            ok, rate_limited = await asyncio.to_thread(_sync_single_moodle, user_id)
            if ok:
                summary.moodle_synced += 1
            else:
                summary.moodle_errors += 1
                if rate_limited:
                    break
    finally:
        try:
            await client.eval(_RELEASE_LOCK, 1, ACADEMIC_SYNC_LOCK_KEY, owner)
        except RedisError:
            pass

    summary.elapsed_ms = int((time.monotonic() - started) * 1000)
    return summary
