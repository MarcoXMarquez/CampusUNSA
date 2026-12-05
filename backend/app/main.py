import logging
from redis.asyncio import Redis  # noqa: F401
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings
from app.core.private_calendar_logs import PrivateCalendarAccessFilter
from app.core.request_capacity import RequestCapacityMiddleware
from app.core.runtime import build_lifespan
from app.api.v1.health import router as health_router
from app.api.v1.auth import router as auth_router
from app.api.v1.regulations import router as regulations_router
from app.api.v1.tickets import router as tickets_router
from app.api.v1.classroom import router as classroom_router
from app.api.v1.courses import router as courses_router
from app.api.v1.calendar import router as calendar_router
from app.api.v1.dutic import router as dutic_router
from app.api.v1.lost_found import router as lost_found_router
from app.api.v1.push import router as push_router
from app.api.v1.internal_jobs import router as internal_jobs_router
from app.api.v1.nlp import get_task_parser, router as nlp_router  # noqa: F401
from app.api.v1.webhooks import router as webhooks_router
from app.services.messaging.gateway import EvolutionWhatsAppGateway, TelegramBotGateway  # noqa: F401
from app.services.messaging.task_reminders import run_task_reminder_worker  # noqa: F401
from app.services.messaging.whatsapp_cloud import CloudVerificationAccessFilter
from app.services.messaging.whatsapp_worker import (  # noqa: F401
    run_telegram_task_worker,
    run_whatsapp_task_worker,
)
from app.services.ticket_notifications import run_ticket_notice_worker  # noqa: F401


_DEFAULT_SECURITY_HEADERS: tuple[tuple[str, str], ...] = (
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", "DENY"),
    ("Referrer-Policy", "strict-origin-when-cross-origin"),
    ("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)"),
)


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in _DEFAULT_SECURITY_HEADERS:
                    if name not in headers:
                        headers[name] = value
            await send(message)

        await self.app(scope, receive, send_with_headers)


lifespan = build_lifespan(settings)

app = FastAPI(
    lifespan=lifespan,
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
)

logging.getLogger("uvicorn.access").addFilter(PrivateCalendarAccessFilter())
logging.getLogger("uvicorn.access").addFilter(CloudVerificationAccessFilter())

# CORS Middleware
if settings.BACKEND_CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.add_middleware(SecurityHeadersMiddleware)

# Bound synchronous request admission below the database connection pool capacity.
app.add_middleware(
    RequestCapacityMiddleware,
    max_inflight=settings.MAX_INFLIGHT_REQUESTS,
    acquire_timeout=settings.CAPACITY_ACQUIRE_TIMEOUT_SECONDS,
)

# Include API Routers
app.include_router(health_router, prefix=settings.API_V1_STR, tags=["Health"])
app.include_router(auth_router, prefix=f"{settings.API_V1_STR}/auth", tags=["Authentication"])
app.include_router(regulations_router, prefix=f"{settings.API_V1_STR}/regulations", tags=["Regulations"])
app.include_router(tickets_router, prefix=f"{settings.API_V1_STR}/tickets", tags=["Tickets"])
app.include_router(classroom_router, prefix=f"{settings.API_V1_STR}/classroom", tags=["Classroom"])
app.include_router(courses_router, prefix=f"{settings.API_V1_STR}/courses", tags=["Curriculum Courses"])
app.include_router(calendar_router, prefix=f"{settings.API_V1_STR}/courses/calendar", tags=["Calendar"])
app.include_router(dutic_router, prefix=f"{settings.API_V1_STR}/dutic", tags=["DUTIC Moodle"])
app.include_router(lost_found_router, prefix=f"{settings.API_V1_STR}/lost-found", tags=["Lost and Found"])
app.include_router(push_router, prefix=f"{settings.API_V1_STR}/push", tags=["Web Push"])
app.include_router(nlp_router, prefix=f"{settings.API_V1_STR}/nlp", tags=["Task Extraction"])


app.include_router(webhooks_router, prefix=f"{settings.API_V1_STR}/webhooks", tags=["Webhooks"])
app.include_router(internal_jobs_router, prefix=f"{settings.API_V1_STR}/internal", tags=["Internal"])


@app.get("/docs", include_in_schema=False)
def redirect_docs():
    return RedirectResponse(url=f"{settings.API_V1_STR}/docs")


@app.get("/", tags=["Root"])
async def root():
    return {
        "project": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
        "docs_url": f"{settings.API_V1_STR}/docs",
        "health_url": f"{settings.API_V1_STR}/health",
    }
