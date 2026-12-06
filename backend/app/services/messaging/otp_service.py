from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import re
import secrets
from typing import TYPE_CHECKING, Any, Literal
import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import User
from app.schemas.webhook import private_whatsapp_jid

if TYPE_CHECKING:
    from app.services.messaging.gateway import MessagingGatewayProtocol

OtpChannel = Literal["whatsapp", "telegram"]

_DIGITS_ONLY_RE = re.compile(r"^\d{8,15}$")
_TELEGRAM_CHAT_ID_RE = re.compile(r"^-?\d{5,20}$")


class OtpError(Exception):
    """Base domain error for omnichannel OTP pairing."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class InvalidChannelIdentifierError(OtpError):
    def __init__(self, channel: OtpChannel) -> None:
        detail = (
            "Invalid WhatsApp phone number. Use international E.164 format such as +51999888777."
            if channel == "whatsapp"
            else "Invalid Telegram chat identifier. Expected numeric chat ID."
        )
        super().__init__(code="INVALID_CHANNEL_IDENTIFIER", message=detail, status_code=400)


class OtpGenerationRateLimitError(OtpError):
    def __init__(self) -> None:
        super().__init__(
            code="OTP_GENERATION_RATE_LIMITED",
            message="Too many OTP requests. Please wait before generating another code.",
            status_code=429,
        )


class OtpExpiredError(OtpError):
    def __init__(self) -> None:
        super().__init__(
            code="OTP_EXPIRED",
            message="Code expired. Please generate a new code from the web portal",
            status_code=400,
        )


class InvalidOtpError(OtpError):
    def __init__(self, attempts_remaining: int) -> None:
        super().__init__(
            code="INVALID_OTP",
            message="Invalid OTP verification code.",
            status_code=400,
        )
        self.attempts_remaining = attempts_remaining


class OtpMaxAttemptsExceededError(OtpError):
    def __init__(self) -> None:
        super().__init__(
            code="OTP_MAX_ATTEMPTS_EXCEEDED",
            message="Maximum failed OTP attempts exceeded. Please generate a new code from the web portal.",
            status_code=429,
        )


class ChannelIdentifierConflictError(OtpError):
    def __init__(self, channel: OtpChannel) -> None:
        label = "WhatsApp phone number" if channel == "whatsapp" else "Telegram account"
        super().__init__(
            code="CHANNEL_IDENTIFIER_ALREADY_LINKED",
            message=f"This {label} is already linked to another student account.",
            status_code=409,
        )


class InboundOnlyOtpError(OtpError):
    def __init__(self) -> None:
        super().__init__(
            code="OTP_INBOUND_ONLY",
            message="Send this code directly from your WhatsApp or Telegram account to verify ownership.",
            status_code=400,
        )


class OtpDeliveryError(OtpError):
    def __init__(self) -> None:
        super().__init__(
            code="OTP_DELIVERY_UNAVAILABLE",
            message="Outbound verification message could not be delivered. Use the bot link instead.",
            status_code=503,
        )


_CHECK_AND_RECORD_OTP_LUA = """
local raw = redis.call('GET', KEYS[1])
if not raw then
    return {'EXPIRED', 0}
end
local ok, state = pcall(cjson.decode, raw)
if not ok or type(state) ~= 'table' then
    redis.call('DEL', KEYS[1])
    return {'EXPIRED', 0}
end
local mode = state['mode'] or 'inbound'
if ARGV[2] == '1' and mode ~= 'outbound' then
    return {'INBOUND_ONLY', 0}
end
local expected_target = state['target_identifier'] or ''
if ARGV[2] == '1' and expected_target ~= ARGV[3] then
    local attempts = (tonumber(state['attempts']) or 0) + 1
    local max_attempts = tonumber(ARGV[4])
    if attempts >= max_attempts then
        redis.call('DEL', KEYS[1])
        return {'MAX_ATTEMPTS', 0}
    end
    state['attempts'] = attempts
    local ttl = redis.call('TTL', KEYS[1])
    if ttl <= 0 then ttl = tonumber(ARGV[5]) end
    redis.call('SETEX', KEYS[1], ttl, cjson.encode(state))
    return {'INVALID', max_attempts - attempts}
end
if (state['code_hash'] or '') ~= ARGV[1] then
    local attempts = (tonumber(state['attempts']) or 0) + 1
    local max_attempts = tonumber(ARGV[4])
    if attempts >= max_attempts then
        redis.call('DEL', KEYS[1])
        if state['code_hash'] and state['code_hash'] ~= '' then
            redis.call('DEL', ARGV[6])
        end
        return {'MAX_ATTEMPTS', 0}
    end
    state['attempts'] = attempts
    local ttl = redis.call('TTL', KEYS[1])
    if ttl <= 0 then ttl = tonumber(ARGV[5]) end
    redis.call('SETEX', KEYS[1], ttl, cjson.encode(state))
    return {'INVALID', max_attempts - attempts}
end
return {'OK', state['code_hash']}
"""


class OTPService:
    """Manages 300-second HMAC-hashed OTPs in Redis and atomic PostgreSQL channel binding."""

    @staticmethod
    def _decode_redis_value(raw: Any) -> str | None:
        if raw is None:
            return None
        if isinstance(raw, bytes):
            return raw.decode("utf-8")
        return str(raw)

    @staticmethod
    def _user_key(user_id: uuid.UUID | str, channel: OtpChannel) -> str:
        return f"otp:user:{user_id}:{channel}"

    @staticmethod
    def _lookup_key(channel: OtpChannel, code_hash: str) -> str:
        return f"otp:lookup:{channel}:{code_hash}"

    @staticmethod
    def _rate_limit_key(user_id: uuid.UUID | str) -> str:
        return f"otp:gen_limit:{user_id}"

    @staticmethod
    def _hash_code(channel: OtpChannel, code: str) -> str:
        message = f"{channel}:otp:{code}".encode("utf-8")
        secret = settings.SECRET_KEY.encode("utf-8")
        return hmac.new(secret, message, hashlib.sha256).hexdigest()

    @classmethod
    def normalize_identifier(cls, channel: OtpChannel, raw_identifier: str) -> str:
        cleaned = (raw_identifier or "").strip()
        if channel == "whatsapp":
            if "@" in cleaned and not cleaned.endswith("@s.whatsapp.net"):
                raise InvalidChannelIdentifierError("whatsapp")
            cleaned = cleaned.split("@", 1)[0]
            digits = re.sub(r"\D", "", cleaned)
            if len(digits) == 9 and digits.startswith("9"):
                digits = f"51{digits}"
            if not _DIGITS_ONLY_RE.match(digits):
                raise InvalidChannelIdentifierError("whatsapp")
            return f"+{digits}"

        if not _TELEGRAM_CHAT_ID_RE.match(cleaned):
            raise InvalidChannelIdentifierError("telegram")
        return cleaned

    @staticmethod
    def _build_deep_link(channel: OtpChannel, otp_code: str) -> str | None:
        if channel == "whatsapp":
            digits = re.sub(r"\D", "", settings.WHATSAPP_BOT_NUMBER or "")
            if not digits:
                return None
            return f"https://wa.me/{digits}?text={otp_code}"

        username = (settings.TELEGRAM_BOT_USERNAME or "").strip().lstrip("@")
        if not username:
            return None
        return f"https://t.me/{username}?start={otp_code}"

    @classmethod
    def _clear_active_keys(
        cls,
        redis_client: Any,
        *,
        user_id: uuid.UUID | str,
        channel: OtpChannel,
        code_hash: str | None = None,
    ) -> None:
        user_key = cls._user_key(user_id, channel)
        if code_hash is None:
            raw_existing = cls._decode_redis_value(redis_client.get(user_key))
            if raw_existing:
                try:
                    parsed = json.loads(raw_existing)
                    code_hash = parsed.get("code_hash")
                except (ValueError, TypeError):
                    code_hash = None
        if code_hash:
            redis_client.delete(user_key, cls._lookup_key(channel, code_hash))
        else:
            redis_client.delete(user_key)

    @classmethod
    def _dispatch_outbound_sync(
        cls,
        gateway: MessagingGatewayProtocol | None,
        identifier: str,
        otp_code: str,
    ) -> None:
        if gateway is None:
            raise OtpDeliveryError()
        message = (
            f"CampusUNSA verification code: {otp_code}. "
            "It expires in 5 minutes. Do not share this code."
        )
        try:
            sent = asyncio.run(gateway.send_text(identifier, message))
        except Exception as exc:
            raise OtpDeliveryError() from exc
        if not sent:
            raise OtpDeliveryError()

    @classmethod
    def generate_otp(
        cls,
        redis_client: Any,
        *,
        user: User,
        channel: OtpChannel = "whatsapp",
        identifier: str | None = None,
        db: Session | None = None,
        gateway: MessagingGatewayProtocol | None = None,
    ) -> tuple[str | None, int, datetime, str | None, Literal["inbound", "outbound"]]:
        cleaned_identifier = (identifier or "").strip()
        mode: Literal["inbound", "outbound"] = "outbound" if cleaned_identifier else "inbound"
        normalized_target: str | None = None
        if mode == "outbound":
            normalized_target = cls.normalize_identifier(channel, cleaned_identifier)
            if db is not None:
                if channel == "whatsapp":
                    existing = db.query(User).filter(User.phone_number == normalized_target).first()
                else:
                    existing = db.query(User).filter(User.telegram_chat_id == normalized_target).first()
                if existing is not None and existing.id != user.id:
                    raise ChannelIdentifierConflictError(channel)

        rate_key = cls._rate_limit_key(user.id)
        request_count = int(redis_client.incr(rate_key))
        if request_count == 1:
            redis_client.expire(rate_key, settings.OTP_GENERATION_WINDOW_SECONDS)
        if request_count > settings.OTP_GENERATION_RATE_LIMIT:
            raise OtpGenerationRateLimitError()

        cls._clear_active_keys(redis_client, user_id=user.id, channel=channel)

        ttl_seconds = settings.OTP_TTL_SECONDS
        otp_code = ""
        code_hash = ""
        for _ in range(5):
            candidate = f"{secrets.randbelow(900000) + 100000}"
            candidate_hash = cls._hash_code(channel, candidate)
            if redis_client.get(cls._lookup_key(channel, candidate_hash)) is None:
                otp_code = candidate
                code_hash = candidate_hash
                break
        if not otp_code:
            otp_code = f"{secrets.randbelow(900000) + 100000}"
            code_hash = cls._hash_code(channel, otp_code)

        if mode == "outbound" and normalized_target is not None:
            cls._dispatch_outbound_sync(gateway, normalized_target, otp_code)

        state_dict: dict[str, Any] = {
            "channel": channel,
            "code_hash": code_hash,
            "attempts": 0,
            "mode": mode,
        }
        if normalized_target is not None:
            state_dict["target_identifier"] = normalized_target
        state_payload = json.dumps(state_dict)

        user_key = cls._user_key(user.id, channel)
        lookup_key = cls._lookup_key(channel, code_hash)
        pipeline_factory = getattr(redis_client, "pipeline", None)
        if callable(pipeline_factory):
            pipe = pipeline_factory(transaction=False)
            pipe.setex(name=user_key, time=ttl_seconds, value=state_payload)
            if mode == "inbound":
                pipe.setex(name=lookup_key, time=ttl_seconds, value=str(user.id))
            pipe.execute()
        else:
            redis_client.setex(name=user_key, time=ttl_seconds, value=state_payload)
            if mode == "inbound":
                redis_client.setex(name=lookup_key, time=ttl_seconds, value=str(user.id))

        expires_at = datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
        if mode == "outbound":
            return None, ttl_seconds, expires_at, None, "outbound"
        deep_link_url = cls._build_deep_link(channel, otp_code)
        return otp_code, ttl_seconds, expires_at, deep_link_url, "inbound"

    @classmethod
    def verify_and_bind(
        cls,
        db: Session,
        redis_client: Any,
        *,
        channel: OtpChannel,
        identifier: str,
        submitted_code: str,
        user: User | None = None,
    ) -> tuple[User, str, str]:
        require_outbound = user is not None
        private_jid = private_whatsapp_jid(identifier) if channel == "whatsapp" and not require_outbound else None
        normalized_identifier = private_jid or cls.normalize_identifier(channel, identifier)
        cleaned_code = (submitted_code or "").strip()
        submitted_hash = cls._hash_code(channel, cleaned_code)

        target_user = user
        if target_user is None:
            raw_user_id = cls._decode_redis_value(
                redis_client.get(cls._lookup_key(channel, submitted_hash))
            )
            if not raw_user_id:
                raise OtpExpiredError()
            try:
                parsed_user_id = uuid.UUID(raw_user_id)
            except ValueError as exc:
                raise OtpExpiredError() from exc
            target_user = db.query(User).filter(User.id == parsed_user_id).first()
            if target_user is None:
                raise OtpExpiredError()

        user_key = cls._user_key(target_user.id, channel)
        eval_fn = getattr(redis_client, "eval", None)
        if callable(eval_fn):
            lookup_prefix = f"otp:lookup:{channel}:"
            result = eval_fn(
                _CHECK_AND_RECORD_OTP_LUA,
                1,
                user_key,
                submitted_hash,
                "1" if require_outbound else "0",
                normalized_identifier,
                settings.OTP_MAX_ATTEMPTS,
                settings.OTP_TTL_SECONDS,
                f"{lookup_prefix}{submitted_hash}",
            )
            status_code = cls._decode_redis_value(result[0]) if result else "EXPIRED"
            if status_code == "EXPIRED":
                raise OtpExpiredError()
            if status_code == "INBOUND_ONLY":
                raise InboundOnlyOtpError()
            if status_code == "MAX_ATTEMPTS":
                raise OtpMaxAttemptsExceededError()
            if status_code == "INVALID":
                remaining = int(result[1]) if len(result) > 1 else 0
                raise InvalidOtpError(attempts_remaining=max(0, remaining))
            expected_hash = cls._decode_redis_value(result[1]) or submitted_hash
        else:
            raw_state = cls._decode_redis_value(redis_client.get(user_key))
            if not raw_state:
                raise OtpExpiredError()

            try:
                state = json.loads(raw_state)
            except (ValueError, TypeError) as exc:
                cls._clear_active_keys(redis_client, user_id=target_user.id, channel=channel)
                raise OtpExpiredError() from exc

            mode = state.get("mode", "inbound")
            if require_outbound and mode != "outbound":
                raise InboundOnlyOtpError()

            expected_hash = str(state.get("code_hash", ""))
            attempts = int(state.get("attempts", 0))
            expected_target = str(state.get("target_identifier", ""))
            target_matches = (not require_outbound) or (
                bool(expected_target)
                and hmac.compare_digest(normalized_identifier, expected_target)
            )

            if not expected_hash or not hmac.compare_digest(expected_hash, submitted_hash) or not target_matches:
                attempts += 1
                if attempts >= settings.OTP_MAX_ATTEMPTS:
                    cls._clear_active_keys(
                        redis_client,
                        user_id=target_user.id,
                        channel=channel,
                        code_hash=expected_hash or None,
                    )
                    raise OtpMaxAttemptsExceededError()

                remaining_ttl = int(redis_client.ttl(user_key))
                ttl_to_keep = remaining_ttl if remaining_ttl > 0 else settings.OTP_TTL_SECONDS
                state["attempts"] = attempts
                redis_client.setex(name=user_key, time=ttl_to_keep, value=json.dumps(state))
                raise InvalidOtpError(attempts_remaining=settings.OTP_MAX_ATTEMPTS - attempts)

        if channel == "whatsapp":
            column = User.whatsapp_lid if private_jid else User.phone_number
            existing = db.query(User).filter(column == normalized_identifier).first()
            if existing is not None and existing.id != target_user.id:
                raise ChannelIdentifierConflictError("whatsapp")
            target_user.whatsapp_lid = private_jid
            target_user.phone_number = None if private_jid else normalized_identifier
            welcome_message = "WhatsApp linked successfully to your CampusUNSA account."
        else:
            existing = db.query(User).filter(User.telegram_chat_id == normalized_identifier).first()
            if existing is not None and existing.id != target_user.id:
                raise ChannelIdentifierConflictError("telegram")
            target_user.telegram_chat_id = normalized_identifier
            welcome_message = "Telegram linked successfully to your CampusUNSA account."

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise ChannelIdentifierConflictError(channel) from exc
        cls._clear_active_keys(
            redis_client,
            user_id=target_user.id,
            channel=channel,
            code_hash=expected_hash,
        )
        return target_user, normalized_identifier, welcome_message

    @classmethod
    def verify_inbound_channel_otp(
        cls,
        db: Session,
        redis_client: Any,
        *,
        channel: OtpChannel,
        identifier: str,
        submitted_code: str,
    ) -> User:
        """Reusable entrypoint for US-09 webhooks validating inbound bot OTP messages."""
        bound_user, _, _ = cls.verify_and_bind(
            db=db,
            redis_client=redis_client,
            channel=channel,
            identifier=identifier,
            submitted_code=submitted_code,
            user=None,
        )
        return bound_user

    @classmethod
    def get_status(cls, redis_client: Any, *, user: User) -> dict[str, Any]:
        wa_key = cls._user_key(user.id, "whatsapp")
        tg_key = cls._user_key(user.id, "telegram")
        pipeline_factory = getattr(redis_client, "pipeline", None)
        if callable(pipeline_factory):
            pipe = pipeline_factory(transaction=False)
            pipe.ttl(wa_key)
            pipe.ttl(tg_key)
            raw_wa_ttl, raw_tg_ttl = pipe.execute()
            wa_ttl = max(0, int(raw_wa_ttl))
            tg_ttl = max(0, int(raw_tg_ttl))
        else:
            wa_ttl = max(0, int(redis_client.ttl(wa_key)))
            tg_ttl = max(0, int(redis_client.ttl(tg_key)))
        return {
            "whatsapp_connected": bool(user.phone_number or user.whatsapp_lid),
            "whatsapp_phone": user.phone_number,
            "telegram_connected": bool(user.telegram_chat_id),
            "telegram_chat_id": user.telegram_chat_id,
            "pending_whatsapp_ttl": wa_ttl,
            "pending_telegram_ttl": tg_ttl,
        }

    @classmethod
    def unlink_channel(
        cls,
        db: Session,
        redis_client: Any,
        *,
        user: User,
        channel: OtpChannel,
    ) -> None:
        if channel == "whatsapp":
            user.phone_number = None
            user.whatsapp_lid = None
        else:
            user.telegram_chat_id = None
        db.commit()
        cls._clear_active_keys(redis_client, user_id=user.id, channel=channel)
