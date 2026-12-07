"""
UNSA Moodle iCalendar (RFC 5545) Ingestion Service.
Handles:
- URL domain security validation (restricting subscriptions to aulavirtual.unsa.edu.pe)
- Fetching raw .ics feeds using persistent authtoken (no cookies or sesskey required)
- Line-unfolding and parsing VCALENDAR / VEVENT data into structured academic tasks
- Idempotent upserting into PostgreSQL with origin='moodle'
- Error handling for revoked tokens (HTTP 401 / NEEDS_REAUTH)
"""

from datetime import datetime, timezone
import hashlib
import ipaddress
import posixpath
import re
import socket
import unicodedata
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, parse_qs, urlencode, urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import httpx
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.classroom import CourseExternalSource, UserCourseEnrollment
from app.models.user import User
from app.repositories.academic_repo import AcademicSyncRepository
from app.schemas.dutic import SyncDuticResponse
from app.services.academic.year_filter import is_assignment_in_current_year
from app.core.token_encryption import decrypt_token

LIMA_TZ = ZoneInfo("America/Lima")
_ICS_ESCAPE_RE = re.compile(r"\\([nN,;\\])")
_ATTENDANCE_PREFIX_RE = re.compile(
    r"^(?:vencimiento\s+de\s+)?(?:(?:registro|control|toma|lista)\s+de\s+)?(?:asistencia|attendance)(?:\b|$)"
)


class DuticIcalService:
    """Service client for fetching, parsing, and ingesting Moodle iCal feeds."""

    ALLOWED_SCHEME = "https"
    ALLOWED_HOST = "aulavirtual.unsa.edu.pe"

    @staticmethod
    def _verify_host_ip_safety(hostname: str) -> None:
        """
        Resolves hostname and verifies that target IPs do not point to loopback,
        private (RFC 1918), link-local, or cloud metadata addresses.
        """
        try:
            addr_info = socket.getaddrinfo(hostname, 443, proto=socket.IPPROTO_TCP)
            for item in addr_info:
                ip_str = item[4][0]
                ip = ipaddress.ip_address(ip_str)
                if (
                    ip.is_private
                    or ip.is_loopback
                    or ip.is_reserved
                    or ip.is_link_local
                    or ip.is_multicast
                ):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail={
                            "code": "SSRF_DETECTED",
                            "message": "Resolved host IP address is non-public or prohibited",
                        },
                    )
        except socket.gaierror as exc:
            # Allow offline unit tests that mock httpx directly without DNS, fail closed otherwise.
            if settings.ENVIRONMENT.strip().lower() == "testing":
                return
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail={
                    "code": "ICAL_DNS_ERROR",
                    "message": "Could not resolve calendar host.",
                },
            ) from exc

    @classmethod
    def validate_calendar_url(cls, url: str) -> str:
        """
        Validates that the provided URL belongs strictly to the official UNSA Moodle domain,
        uses HTTPS, contains legitimate calendar export endpoints, and prevents SSRF attacks.
        Returns the sanitized canonical URL.
        """
        if not url or not url.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "EMPTY_CALENDAR_URL",
                    "message": "Calendar URL cannot be empty",
                },
            )

        try:
            parsed = urlparse(url.strip())
            if not parsed.scheme or not parsed.netloc:
                raise ValueError("Malformed URL")

            # 1. Strict scheme enforcement (HTTPS only)
            if parsed.scheme.lower() != cls.ALLOWED_SCHEME:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_CALENDAR_SCHEME",
                        "message": "Calendar URL must use secure HTTPS protocol",
                    },
                )

            # 2. Reject embedded userinfo/credentials
            if parsed.username or parsed.password:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_CALENDAR_CREDENTIALS",
                        "message": "User credentials in URL are strictly prohibited",
                    },
                )

            # 3. Reject non-standard ports to prevent internal port scanning
            if parsed.port is not None and parsed.port != 443:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_CALENDAR_PORT",
                        "message": "Custom network ports are strictly prohibited",
                    },
                )

            # 4. Strict hostname whitelist
            hostname = (parsed.hostname or "").lower().strip()
            if hostname != cls.ALLOWED_HOST:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_CALENDAR_DOMAIN",
                        "message": f"Calendar URL must belong strictly to {cls.ALLOWED_HOST}",
                    },
                )

            # 5. Path traversal prevention and endpoint verification
            raw_path = parsed.path or ""
            if ".." in raw_path or "\\" in raw_path:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_CALENDAR_PATH",
                        "message": "Path traversal sequences are strictly prohibited",
                    },
                )

            norm_path = posixpath.normpath(raw_path)
            if not (norm_path.endswith("/calendar/export_execute.php") or norm_path.endswith("/calendar/export.php")):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "INVALID_CALENDAR_PATH",
                        "message": "URL must point to a legitimate Moodle calendar export endpoint",
                    },
                )

            # 6. Moodle calendar token presence validation
            query_params = parse_qs(parsed.query, keep_blank_values=False)
            token_keys = {"authtoken", "token"}
            if not any(k.lower() in token_keys for k in query_params):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "MISSING_CALENDAR_TOKEN",
                        "message": "Calendar URL must contain a valid authtoken or token parameter",
                    },
                )

            # 7. Private IP / SSRF resolution check
            cls._verify_host_ip_safety(hostname)

            # 8. Construct canonical URL (normalize narrow preset_time windows to recentupcoming)
            canonical_url = f"https://{cls.ALLOWED_HOST}{norm_path}"
            if parsed.query:
                raw_pairs = parse_qsl(parsed.query, keep_blank_values=False)
                upgraded = False
                normalized_pairs: List[Tuple[str, str]] = []
                for key, val in raw_pairs:
                    if key.lower() == "preset_time" and val.lower() in {"weeknow", "monthnow"}:
                        normalized_pairs.append((key, "recentupcoming"))
                        upgraded = True
                    else:
                        normalized_pairs.append((key, val))
                query_out = urlencode(normalized_pairs) if upgraded else parsed.query
                canonical_url = f"{canonical_url}?{query_out}"
            return canonical_url

        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_CALENDAR_URL",
                    "message": f"Invalid URL format: {exc}",
                },
            ) from exc

    @staticmethod
    def _parse_ics_datetime(raw_val: str, tzid: Optional[str] = None) -> Optional[datetime]:
        """
        Parses RFC 5545 date-time format (e.g., '20261028T050000Z', 'TZID=America/Lima:...', or '20261028')
        to a UTC-aware datetime, defaulting floating/date-only values to America/Lima.
        """
        if not raw_val:
            return None
        val = raw_val.strip()
        try:
            if val.endswith("Z"):
                return datetime.strptime(val, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            target_tz = LIMA_TZ
            if tzid:
                try:
                    target_tz = ZoneInfo(tzid)
                except ZoneInfoNotFoundError:
                    target_tz = LIMA_TZ
            if "T" in val:
                return (
                    datetime.strptime(val, "%Y%m%dT%H%M%S")
                    .replace(tzinfo=target_tz)
                    .astimezone(timezone.utc)
                )
            return (
                datetime.strptime(val, "%Y%m%d")
                .replace(hour=23, minute=59, tzinfo=target_tz)
                .astimezone(timezone.utc)
            )
        except (ValueError, TypeError):
            return None

    @staticmethod
    def _unescape_ics_text(raw: str) -> str:
        """Unescapes RFC 5545 text escapes (\\n, \\N, \\,, \\;, \\\\) in a single pass."""
        if not raw:
            return ""
        return _ICS_ESCAPE_RE.sub(
            lambda match: "\n" if match.group(1) in ("n", "N") else match.group(1),
            raw,
        ).strip()

    @staticmethod
    def is_attendance_event(title: str) -> bool:
        """Returns True for Moodle attendance roll-call events rather than graded deliverables."""
        if not title or not title.strip():
            return False
        normalized = unicodedata.normalize("NFKD", title.strip().lower())
        ascii_only = "".join(ch for ch in normalized if not unicodedata.combining(ch))
        collapsed = " ".join(ascii_only.split())
        return bool(_ATTENDANCE_PREFIX_RE.match(collapsed))

    @classmethod
    def parse_ical_content(cls, ics_text: str) -> List[Dict[str, Any]]:
        """
        Parses raw iCalendar text into a structured list of task dictionaries.
        Handles RFC 5545 line unfolding (lines starting with space or tab).
        """
        if not ics_text:
            return []

        # RFC 5545 line unfolding
        unfolded_lines: List[str] = []
        for line in ics_text.splitlines():
            if line.startswith((" ", "\t")) and unfolded_lines:
                unfolded_lines[-1] += line[1:]
            else:
                unfolded_lines.append(line)

        events: List[Dict[str, Any]] = []
        current_event: Optional[Dict[str, str]] = None

        for line in unfolded_lines:
            line_str = line.strip()
            if line_str == "BEGIN:VEVENT":
                current_event = {}
            elif line_str == "END:VEVENT" and current_event is not None:
                # Process completed event
                uid = current_event.get("UID", "").strip()
                summary = cls._unescape_ics_text(current_event.get("SUMMARY", "Actividad Moodle")) or "Actividad Moodle"
                description = cls._unescape_ics_text(current_event.get("DESCRIPTION", ""))
                category = cls._unescape_ics_text(current_event.get("CATEGORIES", ""))
                raw_due = current_event.get("DTEND") or current_event.get("DTSTART") or ""
                due_tzid = (
                    current_event.get("DTEND__TZID")
                    if current_event.get("DTEND")
                    else current_event.get("DTSTART__TZID")
                )
                url = current_event.get("URL", "").strip()

                due_dt = cls._parse_ics_datetime(raw_due, tzid=due_tzid)
                has_explicit_category = bool(category)
                resolved_category = category or "UNSA Moodle"
                fallback_seed = f"{resolved_category}|{summary}|{raw_due}|{url}".encode("utf-8")
                fallback_uid = f"moodle-ical-{hashlib.sha256(fallback_seed).hexdigest()[:24]}"

                events.append({
                    "uid": uid or fallback_uid,
                    "title": summary,
                    "description": description or None,
                    "category": resolved_category,
                    "has_explicit_category": has_explicit_category,
                    "due_date": due_dt,
                    "url": url or None,
                })
                current_event = None
            elif current_event is not None and ":" in line_str:
                parts = line_str.split(":", 1)
                prop_tokens = parts[0].split(";")
                prop_key = prop_tokens[0].upper()
                prop_val = parts[1]
                current_event[prop_key] = prop_val
                for token in prop_tokens[1:]:
                    if token.upper().startswith("TZID="):
                        current_event[f"{prop_key}__TZID"] = token.split("=", 1)[1].strip()

        return events

    @classmethod
    def ingest_ical_content(
        cls,
        db: Session,
        user: User,
        ics_content: str,
    ) -> SyncDuticResponse:
        """
        Validates, filters, and idempotently upserts Moodle iCalendar VEVENT entries into PostgreSQL.
        Preserves is_completed on existing tasks and excludes attendance roll-call entries.
        """
        if not ics_content or not ics_content.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_ICAL_CONTENT",
                    "message": "The uploaded .ics calendar file is empty.",
                },
            )

        if len(ics_content.encode("utf-8")) > settings.MAX_ICAL_UPLOAD_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail={
                    "code": "ICAL_TOO_LARGE",
                    "message": "The .ics calendar file exceeds the maximum allowed size.",
                },
            )

        if "BEGIN:VCALENDAR" not in ics_content.upper():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_ICAL_CONTENT",
                    "message": "File does not contain a valid iCalendar (VCALENDAR) payload.",
                },
            )

        events = [
            item
            for item in cls.parse_ical_content(ics_content)
            if is_assignment_in_current_year(item.get("due_date"))
            and not cls.is_attendance_event(item.get("title", ""))
        ]
        task_texts_by_cat: Dict[str, List[str]] = {}
        for item in events:
            cat = item["category"]
            hint = (item.get("title") or "").strip()
            if hint:
                task_texts_by_cat.setdefault(cat, []).append(hint)

        courses_by_category: Dict[str, Tuple[CourseExternalSource, Optional[UserCourseEnrollment]]] = {}
        synced_assignments_count = 0
        initial_inferred_year = user.inferred_curriculum_year
        has_linked_source = False

        for item in events:
            category = item["category"]
            has_explicit_category = bool(item.get("has_explicit_category", category != "UNSA Moodle"))
            course_code = (
                f"moodle-{category}"
                if has_explicit_category
                else f"moodle-uncategorized-{user.id}"
            )

            # Idempotently upsert shared external source + user link
            if category not in courses_by_category:
                source, _user_ext, enrollment = AcademicSyncRepository.upsert_course_source(
                    db,
                    user=user,
                    external_course_id=course_code,
                    name=f"Curso {category}",
                    section=category,
                    origin="moodle",
                    task_texts=task_texts_by_cat.get(category, ()),
                )
                if source.mapping_status == "LINKED":
                    has_linked_source = True
                courses_by_category[category] = (source, enrollment)
            source, enrollment = courses_by_category[category]

            # Idempotently upsert assignment (preserves is_completed)
            AcademicSyncRepository.upsert_assignment(
                db,
                user_id=user.id,
                source_id=source.id,
                course_code=source.course_code,
                enrollment_id=enrollment.id if enrollment else None,
                assignment_ref_id=item["uid"],
                title=item["title"],
                description=item["description"],
                due_date=item["due_date"],
                origin="moodle",
                state="PUBLISHED",
                alternate_link=item["url"],
            )

            synced_assignments_count += 1

        if user.inferred_curriculum_year != initial_inferred_year or has_linked_source:
            AcademicSyncRepository.reconcile_user_academic_links(db, user)

        sync_timestamp = datetime.now(timezone.utc)
        user.moodle_calendar_sync_status = "SYNCED"
        user.last_moodle_sync_at = sync_timestamp
        db.commit()

        return SyncDuticResponse(
            status="SYNCED",
            synced_courses_count=len(courses_by_category),
            synced_assignments_count=synced_assignments_count,
            synced_at=sync_timestamp,
        )

    @classmethod
    def sync_student_moodle_ical(
        cls,
        db: Session,
        user: User,
        calendar_url: Optional[str] = None,
        *,
        prevalidated_url: Optional[str] = None,
    ) -> SyncDuticResponse:
        """
        Fetches the student's Moodle iCalendar feed and idempotently upserts events into PostgreSQL.
        """
        if prevalidated_url is not None:
            canonical_url = prevalidated_url
        else:
            effective_url: str = ""
            if calendar_url and calendar_url.strip():
                effective_url = calendar_url.strip()
            else:
                if not user.moodle_calendar_url:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail={
                            "code": "CALENDAR_NOT_CONNECTED",
                            "message": "Moodle iCal calendar URL is not configured. Please subscribe your URL first.",
                        },
                    )
                effective_url = decrypt_token(user.moodle_calendar_url)

            canonical_url = cls.validate_calendar_url(effective_url)

        headers = {
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/128.0.0.0 Safari/537.36"
            ),
            "Accept": "text/calendar, text/plain, */*",
        }

        proxy_url = settings.DUTIC_ICAL_PROXY_URL.strip()
        proxy_secret = settings.DUTIC_ICAL_PROXY_SECRET.get_secret_value().strip()
        if proxy_url and proxy_secret:
            headers["X-Proxy-Secret"] = proxy_secret

        try:
            with httpx.Client(timeout=15.0, follow_redirects=False) as client:
                if proxy_url:
                    response = client.get(
                        proxy_url,
                        params={"url": canonical_url},
                        headers=headers,
                    )
                else:
                    response = client.get(canonical_url, headers=headers)

                # Check for session/token rejection or login redirects
                content_type = response.headers.get("content-type", "").lower()
                text_preview = response.text[:500].lower() if response.text else ""

                if (
                    response.status_code in (302, 303, 401)
                    or "login/index.php" in text_preview
                    or "please log in" in text_preview
                    or ("text/html" in content_type and "begin:vcalendar" not in text_preview)
                ):
                    user.moodle_calendar_sync_status = "NEEDS_REAUTH"
                    db.commit()
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail={
                            "code": "NEEDS_REAUTH",
                            "message": "Moodle calendar token has expired or is invalid. Please regenerate your export URL.",
                        },
                    )

                if response.status_code == 429:
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail={
                            "code": "RATE_LIMIT_EXCEEDED",
                            "message": "Moodle rate limit exceeded. Please retry in a few minutes.",
                        },
                    )

                response.raise_for_status()
                ics_content = response.text

        except HTTPException:
            raise
        except httpx.TimeoutException as exc:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail={
                    "code": "DUTIC_TIMEOUT",
                    "message": (
                        "DUTIC Moodle did not respond in time. Retry shortly or import your .ics calendar file manually."
                    ),
                },
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise HTTPException(
                status_code=exc.response.status_code,
                detail={
                    "code": "DUTIC_HTTP_ERROR",
                    "message": f"Moodle returned HTTP status {exc.response.status_code}",
                },
            ) from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail={
                    "code": "NETWORK_ERROR",
                    "message": f"Network error connecting to Moodle calendar: {exc}",
                },
            ) from exc

        return cls.ingest_ical_content(db=db, user=user, ics_content=ics_content)
