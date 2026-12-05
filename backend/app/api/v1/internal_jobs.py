"""Internal scheduled-job trigger endpoint for serverless deployments."""

import hmac
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from redis.asyncio import Redis

from app.core.config import settings
from app.services.jobs.academic_sync_dispatch import (
    AcademicSyncSummary,
    run_periodic_academic_sync,
)
from app.services.jobs.scheduler_dispatch import DispatchSummary, run_scheduled_dispatch
from app.services.messaging.webhook_queue import get_webhook_redis

router = APIRouter()


async def require_internal_cron_secret(
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    """Validate constant-time Bearer token for external scheduler invocations."""
    expected = settings.INTERNAL_CRON_SECRET.get_secret_value().strip()
    if not expected:
        raise HTTPException(503, detail="Internal job dispatcher is not configured.")
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, detail="Invalid internal dispatch credentials.")
    supplied = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8")):
        raise HTTPException(401, detail="Invalid internal dispatch credentials.")


@router.post(
    "/jobs/dispatch",
    response_model=DispatchSummary,
    include_in_schema=False,
    dependencies=[Depends(require_internal_cron_secret)],
)
async def dispatch_internal_jobs(
    client: Annotated[Redis, Depends(get_webhook_redis)],
) -> DispatchSummary:
    """Execute one bounded sweep of due reminders, ticket notices, and queued webhook retries."""
    return await run_scheduled_dispatch(client)


@router.post(
    "/jobs/sync-academic",
    response_model=AcademicSyncSummary,
    include_in_schema=False,
    dependencies=[Depends(require_internal_cron_secret)],
)
async def dispatch_periodic_academic_sync(
    client: Annotated[Redis, Depends(get_webhook_redis)],
) -> AcademicSyncSummary:
    """Execute one bounded sweep refreshing stale Classroom and DUTIC Moodle iCal feeds."""
    return await run_periodic_academic_sync(client)
