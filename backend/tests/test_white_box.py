"""White-box tests derived from control-flow graphs and basis-path analysis.

Each test is tagged with the basis path it exercises (P1, P2, ...). The path
catalog, cyclomatic complexity and coverage evidence are documented in
docs/testing/white-box-testing.md.
"""

from datetime import datetime, timedelta, timezone
from typing import Any
from unittest.mock import AsyncMock, MagicMock
import uuid

import httpx
import pytest
from fastapi import HTTPException
from pydantic import SecretStr

from app.core import security
from app.core.config import Settings
from app.schemas.academic import AcademicCourseResponse, CourseScheduleBlockResponse
from app.schemas.task_parser import ParseTaskRequest
from app.services.academic import schedule_calculator as calc
from app.services.messaging import dispatch, factory
from app.services.messaging.gateway import (
    EvolutionWhatsAppGateway,
    TelegramBotGateway,
    WhatsAppCloudGateway,
)
from app.services.tasks.task_dates import resolve_deadline


# ---------------------------------------------------------------------------
# Unit 1: security.verify_password  (V(G) = 5)
# ---------------------------------------------------------------------------

VALID_HASH = security.hash_password("secret-pass", iterations=1)


@pytest.mark.parametrize(
    ("path", "plain", "stored", "expected"),
    [
        ("P1 empty plain password", "", VALID_HASH, False),
        ("P1 missing stored hash", "secret-pass", None, False),
        ("P2 wrong segment count", "secret-pass", "pbkdf2_sha256$1$aa", False),
        ("P2 wrong algorithm tag", "secret-pass", "md5$1$aa$bb", False),
        ("P3 non-integer iterations", "secret-pass", "pbkdf2_sha256$x$aa$bb", False),
        ("P3 non-hex salt", "secret-pass", "pbkdf2_sha256$1$zz$bb", False),
        ("P4 zero iterations", "secret-pass", "pbkdf2_sha256$0$aa$bb", False),
        ("P4 empty salt", "secret-pass", "pbkdf2_sha256$1$$bb", False),
        ("P5 digest mismatch", "wrong-pass", VALID_HASH, False),
        ("P6 digest match", "secret-pass", VALID_HASH, True),
    ],
)
def test_verify_password_basis_paths(
    path: str, plain: str, stored: str | None, expected: bool
) -> None:
    assert security.verify_password(plain, stored) is expected, path


# ---------------------------------------------------------------------------
# Unit 2: security.validate_institutional_email  (V(G) = 2, multiple-condition = 4)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "email",
    [
        "",  # C1: empty after normalization
        "   ",  # C1: whitespace only
        ("a" * 245) + "@unsa.edu.pe",  # C2: 257 chars > 254 boundary
        "student@gmail.com",  # C3: external domain
        "student@unsa.edu.pe.evil.com",  # C3: suffix spoofing
        "student@sub.unsa.edu.pe",  # C3: subdomain not allowed
        ".student@unsa.edu.pe",  # C3: leading separator
        "stu..dent@unsa.edu.pe",  # C3: consecutive separators
        "student@unsaXedu.pe",  # C3: regex escape of dots
    ],
)
def test_validate_institutional_email_rejects(email: str) -> None:
    with pytest.raises(HTTPException) as exc_info:
        security.validate_institutional_email(email)
    assert exc_info.value.status_code == 403
    assert exc_info.value.detail["code"] == "DOMAIN_NOT_ALLOWED"


@pytest.mark.parametrize(
    "email",
    [
        "jperez@unsa.edu.pe",
        "  JPerez@UNSA.EDU.PE  ",  # normalization branch
        "juan.perez-q@unsa.edu.pe",
        ("a" * 242) + "@unsa.edu.pe",  # exactly 254 chars boundary
    ],
)
def test_validate_institutional_email_accepts(email: str) -> None:
    assert security.validate_institutional_email(email) is None


# ---------------------------------------------------------------------------
# Unit 3: security.verify_google_id_token  (V(G) = 9)
# ---------------------------------------------------------------------------

GOOD_PAYLOAD = {
    "email": "jperez@unsa.edu.pe",
    "aud": "client-id.apps.googleusercontent.com",
    "iss": "https://accounts.google.com",
    "email_verified": "true",
}


def _fake_response(status_code: int, payload: Any) -> MagicMock:
    response = MagicMock()
    response.status_code = status_code
    response.json.return_value = payload
    return response


@pytest.fixture
def google_client_id(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(security.settings, "GOOGLE_CLIENT_ID", GOOD_PAYLOAD["aud"])


@pytest.mark.parametrize("token", ["", "   ", "x" * 4097])
def test_google_token_p1_invalid_format(token: str, google_client_id: None) -> None:
    with pytest.raises(ValueError, match="format"):
        security.verify_google_id_token(token)


def test_google_token_p2_missing_client_id(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(security.settings, "GOOGLE_CLIENT_ID", "  ")
    with pytest.raises(ValueError, match="not configured"):
        security.verify_google_id_token("token")


def test_google_token_p3_transport_error(
    monkeypatch: pytest.MonkeyPatch, google_client_id: None
) -> None:
    def raise_error(*_: Any, **__: Any) -> None:
        raise httpx.ConnectTimeout("timeout")

    monkeypatch.setattr(security.httpx, "get", raise_error)
    with pytest.raises(ValueError, match="request failed"):
        security.verify_google_id_token("token")


@pytest.mark.parametrize(
    ("path", "status_code", "payload", "message"),
    [
        ("P4 non-200 status", 400, {}, "status 400"),
        ("P5 payload not a dict", 200, ["email"], "email address"),
        ("P5 payload without email", 200, {"aud": "x"}, "email address"),
        ("P6 empty audience", 200, {**GOOD_PAYLOAD, "aud": ""}, "audience"),
        ("P6 foreign audience", 200, {**GOOD_PAYLOAD, "aud": "other"}, "audience"),
        ("P7 untrusted issuer", 200, {**GOOD_PAYLOAD, "iss": "evil.com"}, "issuer"),
        ("P8 unverified email", 200, {**GOOD_PAYLOAD, "email_verified": "false"}, "verified"),
    ],
)
def test_google_token_claim_paths(
    monkeypatch: pytest.MonkeyPatch,
    google_client_id: None,
    path: str,
    status_code: int,
    payload: Any,
    message: str,
) -> None:
    monkeypatch.setattr(
        security.httpx, "get", lambda *_, **__: _fake_response(status_code, payload)
    )
    with pytest.raises(ValueError, match=message):
        security.verify_google_id_token("token")


def test_google_token_p9_valid(
    monkeypatch: pytest.MonkeyPatch, google_client_id: None
) -> None:
    payload = {**GOOD_PAYLOAD, "iss": "accounts.google.com", "email_verified": True}
    monkeypatch.setattr(
        security.httpx, "get", lambda *_, **__: _fake_response(200, payload)
    )
    assert security.verify_google_id_token(" token ") == payload


# ---------------------------------------------------------------------------
# Unit 4: schedule_calculator private helpers  (V(G) = 4, 3, 5)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("0800", None),  # P1: wrong segment count
        ("08:30:00", None),  # P1: too many segments
        ("aa:30", None),  # P2: non-numeric
        ("24:00", None),  # P3: hour upper boundary + 1
        ("-1:00", None),  # P3: hour lower boundary - 1
        ("12:60", None),  # P3: minute upper boundary + 1
        ("00:00", 0),  # P4: lower boundary
        ("23:59", 1439),  # P4: upper boundary
    ],
)
def test_parse_hhmm_minutes_paths(value: str, expected: int | None) -> None:
    assert calc._parse_hhmm_minutes(value) == expected


def test_to_lima_datetime_paths() -> None:
    assert calc._to_lima_datetime(None).tzinfo == calc.LIMA_TIMEZONE  # P1
    naive = datetime(2026, 12, 16, 15, 0)
    assert calc._to_lima_datetime(naive).hour == 10  # P2: naive treated as UTC
    aware = datetime(2026, 12, 16, 15, 0, tzinfo=timezone(timedelta(hours=-3)))
    assert calc._to_lima_datetime(aware).hour == 13  # P3: aware converted


def _block(start: str, end: str, day: int = 1) -> CourseScheduleBlockResponse:
    return CourseScheduleBlockResponse(
        id=uuid.uuid4(),
        course_code="1703101",
        term="2026-B",
        component_type="THEORY",
        group_code="A",
        day_of_week=day,
        start_time=start,
        end_time=end,
    )


def _course(
    blocks: list[CourseScheduleBlockResponse],
    status: str = "LINKED",
    code: str | None = "1703101",
) -> AcademicCourseResponse:
    now = datetime.now(timezone.utc)
    return AcademicCourseResponse(
        id=uuid.uuid4(),
        classroom_course_id="cls-1",
        name="Algorithms",
        course_code=code,
        mapping_status=status,
        schedule_blocks=blocks,
        created_at=now,
        updated_at=now,
    )


def test_collect_linked_slots_paths() -> None:
    courses = [
        _course([_block("08:00", "10:00")], status="PENDING_LINK"),  # P1: skipped course
        _course(
            [
                _block("bad", "10:00"),  # P2: invalid start
                _block("08:00", "bad"),  # P2: invalid end
                _block("10:00", "10:00"),  # P2: zero duration
                _block("11:00", "09:00"),  # P2: inverted range
                _block("07:00", "08:40"),  # P3: accepted
            ],
            code=None,  # falls back to classroom_course_id
        ),
        _course([]),  # P4: course without blocks
    ]
    slots = calc._collect_linked_slots(courses)
    assert len(slots) == 1
    assert slots[0].course_code == "cls-1"
    assert (slots[0].start_min, slots[0].end_min) == (420, 520)


def test_build_weekly_schedule_skips_out_of_range_day_and_keeps_default_term() -> None:
    out_of_range = _block("08:00", "10:00", day=9)  # day not in 1..7 is dropped
    no_term = _block("10:00", "12:00", day=2)
    no_term.term = ""  # empty term must not override the requested term
    out_of_range.term = ""  # see observation O1: dropped blocks still set the term
    schedule = calc.ScheduleCalculator.build_weekly_schedule(
        [_course([out_of_range, no_term])], term="2026-A"
    )
    assert schedule.term == "2026-A"
    assert sum(len(day.sessions) for day in schedule.days) == 1
    assert schedule.days[1].sessions[0].start_time == "10:00"


def test_observation_o1_dropped_block_still_overrides_term() -> None:
    """Documents current behavior: the term is read before the day range check."""
    schedule = calc.ScheduleCalculator.build_weekly_schedule(
        [_course([_block("08:00", "10:00", day=9)])], term="2026-A"
    )
    assert all(not day.sessions for day in schedule.days)
    assert schedule.term == "2026-B"


# ---------------------------------------------------------------------------
# Unit 5: messaging.factory  (V(G) = 5, 4, 3, 2)
# ---------------------------------------------------------------------------


def _settings(**overrides: Any) -> Settings:
    return Settings(**overrides)


def test_build_whatsapp_gateway_paths() -> None:
    assert factory.build_whatsapp_gateway(_settings(EVOLUTION_API_KEY=SecretStr(""))) is None
    evolution = factory.build_whatsapp_gateway(_settings(EVOLUTION_API_KEY=SecretStr("k")))
    assert isinstance(evolution, EvolutionWhatsAppGateway)

    assert (
        factory.build_whatsapp_gateway(
            _settings(WHATSAPP_PROVIDER="cloud", WHATSAPP_CLOUD_ACCESS_TOKEN=SecretStr(""))
        )
        is None
    )
    assert (
        factory.build_whatsapp_gateway(
            _settings(
                WHATSAPP_PROVIDER="cloud",
                WHATSAPP_CLOUD_ACCESS_TOKEN=SecretStr("t"),
                WHATSAPP_CLOUD_PHONE_ID="",
            )
        )
        is None
    )
    cloud = factory.build_whatsapp_gateway(
        _settings(
            WHATSAPP_PROVIDER="cloud",
            WHATSAPP_CLOUD_ACCESS_TOKEN=SecretStr("t"),
            WHATSAPP_CLOUD_PHONE_ID="123",
            WHATSAPP_CLOUD_API_VERSION="v21.0",
        )
    )
    assert isinstance(cloud, WhatsAppCloudGateway)

    unknown = _settings()
    object.__setattr__(unknown, "WHATSAPP_PROVIDER", "other")
    assert factory.build_whatsapp_gateway(unknown) is None


def test_is_whatsapp_task_ingress_configured_paths() -> None:
    assert not factory.is_whatsapp_task_ingress_configured(
        _settings(WHATSAPP_TASK_WORKER_ENABLED=False)
    )
    assert factory.is_whatsapp_task_ingress_configured(
        _settings(WHATSAPP_TASK_WORKER_ENABLED=True, EVOLUTION_WEBHOOK_API_KEY=SecretStr("k"))
    )
    assert not factory.is_whatsapp_task_ingress_configured(
        _settings(WHATSAPP_TASK_WORKER_ENABLED=True, EVOLUTION_WEBHOOK_API_KEY=SecretStr(""))
    )
    assert factory.is_whatsapp_task_ingress_configured(
        _settings(
            WHATSAPP_TASK_WORKER_ENABLED=True,
            WHATSAPP_PROVIDER="cloud",
            WHATSAPP_CLOUD_APP_SECRET=SecretStr("s"),
        )
    )
    unknown = _settings(WHATSAPP_TASK_WORKER_ENABLED=True)
    object.__setattr__(unknown, "WHATSAPP_PROVIDER", "other")
    assert not factory.is_whatsapp_task_ingress_configured(unknown)


def test_is_whatsapp_reminders_enabled_paths() -> None:
    enabled = _settings(TASK_REMINDERS_ENABLED=True)
    evolution = EvolutionWhatsAppGateway(base_url="http://e", instance_name="i", api_key="k")
    cloud_kwargs = {"phone_id": "1", "api_version": "v21.0", "token": "t", "language": "es"}
    assert not factory.is_whatsapp_reminders_enabled(None, enabled)
    assert not factory.is_whatsapp_reminders_enabled(
        evolution, _settings(TASK_REMINDERS_ENABLED=False)
    )
    assert factory.is_whatsapp_reminders_enabled(evolution, enabled)
    assert not factory.is_whatsapp_reminders_enabled(
        WhatsAppCloudGateway(reminder_template="", **cloud_kwargs), enabled
    )
    assert factory.is_whatsapp_reminders_enabled(
        WhatsAppCloudGateway(reminder_template="deadline", **cloud_kwargs), enabled
    )


@pytest.mark.parametrize(
    ("token", "secret", "built"),
    [("", "", False), ("t", "", False), ("", "s", False), ("t", "s", True)],
)
def test_build_telegram_gateway_condition_coverage(token: str, secret: str, built: bool) -> None:
    gateway = factory.build_telegram_gateway(
        _settings(TELEGRAM_BOT_TOKEN=SecretStr(token), TELEGRAM_WEBHOOK_SECRET=SecretStr(secret))
    )
    assert isinstance(gateway, TelegramBotGateway) is built


# ---------------------------------------------------------------------------
# Unit 6: messaging.dispatch  (V(G) = 4 each)
# ---------------------------------------------------------------------------


@pytest.fixture
def serverless(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(dispatch.settings, "RUNTIME_MODE", "serverless")
    monkeypatch.setattr(dispatch, "get_task_parser", lambda: object())


@pytest.mark.asyncio
async def test_dispatch_whatsapp_p1_not_serverless(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(dispatch.settings, "RUNTIME_MODE", "server")
    assert await dispatch.dispatch_whatsapp_inbound(MagicMock()) is False


@pytest.mark.asyncio
async def test_dispatch_whatsapp_p1_ingress_disabled(
    monkeypatch: pytest.MonkeyPatch, serverless: None
) -> None:
    monkeypatch.setattr(dispatch, "is_whatsapp_task_ingress_configured", lambda _: False)
    assert await dispatch.dispatch_whatsapp_inbound(MagicMock()) is False


@pytest.mark.asyncio
async def test_dispatch_whatsapp_p2_no_gateway(
    monkeypatch: pytest.MonkeyPatch, serverless: None
) -> None:
    monkeypatch.setattr(dispatch, "is_whatsapp_task_ingress_configured", lambda _: True)
    monkeypatch.setattr(dispatch, "build_whatsapp_gateway", lambda _: None)
    assert await dispatch.dispatch_whatsapp_inbound(MagicMock()) is False


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("side_effect", "expected"), [(None, True), (RuntimeError("boom"), False)]
)
async def test_dispatch_whatsapp_p3_p4_process(
    monkeypatch: pytest.MonkeyPatch,
    serverless: None,
    side_effect: Exception | None,
    expected: bool,
) -> None:
    process = AsyncMock(return_value=True, side_effect=side_effect)
    monkeypatch.setattr(dispatch, "is_whatsapp_task_ingress_configured", lambda _: True)
    monkeypatch.setattr(dispatch, "build_whatsapp_gateway", lambda _: object())
    monkeypatch.setattr(dispatch, "process_one", process)
    assert await dispatch.dispatch_whatsapp_inbound(MagicMock()) is expected
    process.assert_awaited_once()


@pytest.mark.asyncio
async def test_dispatch_telegram_paths(
    monkeypatch: pytest.MonkeyPatch, serverless: None
) -> None:
    monkeypatch.setattr(dispatch, "build_telegram_gateway", lambda _: None)
    assert await dispatch.dispatch_telegram_inbound(MagicMock()) is False  # P2

    process = AsyncMock(return_value=True)
    monkeypatch.setattr(dispatch, "build_telegram_gateway", lambda _: object())
    monkeypatch.setattr(dispatch, "process_telegram_one", process)
    assert await dispatch.dispatch_telegram_inbound(MagicMock()) is True  # P3

    process.side_effect = TimeoutError()
    assert await dispatch.dispatch_telegram_inbound(MagicMock()) is False  # P4

    monkeypatch.setattr(dispatch.settings, "RUNTIME_MODE", "server")
    assert await dispatch.dispatch_telegram_inbound(MagicMock()) is False  # P1


# ---------------------------------------------------------------------------
# Unit 7: task_dates.resolve_deadline residual branches
# ---------------------------------------------------------------------------

REFERENCE = "2026-10-09T10:00:00Z"  # Friday


def _resolve(message: str, zone: str = "America/Lima") -> Any:
    return resolve_deadline(
        ParseTaskRequest(message=message, reference_time=REFERENCE, timezone=zone)
    )


def test_resolve_deadline_multiple_clocks_requires_clarification() -> None:
    with pytest.raises(ValueError, match="Multiple"):
        _resolve("entregar manana 10:00 o 11:00")


def test_resolve_deadline_invalid_twelve_hour_clock() -> None:
    with pytest.raises(ValueError, match="twelve-hour"):
        _resolve("entregar manana 13:00 pm")


def test_resolve_deadline_same_weekday_without_next_keeps_today() -> None:
    evidence = _resolve("entregar viernes 23:00")
    assert evidence.due_date == datetime(2026, 10, 10, 4, 0, tzinfo=timezone.utc)


def test_resolve_deadline_same_weekday_with_next_moves_one_week() -> None:
    evidence = _resolve("entregar proximo viernes 11pm")
    assert evidence.due_date == datetime(2026, 10, 17, 4, 0, tzinfo=timezone.utc)
