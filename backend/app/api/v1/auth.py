from datetime import datetime, timezone
import logging
import re
from typing import Any, Dict, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from redis.exceptions import RedisError
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.dependencies import _resolve_authenticated_user, get_current_user  # noqa: F401
from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis
from app.core.security import (
    create_access_token,
    hash_password,
    validate_institutional_email,
    verify_google_id_token,
    verify_password,
)
from app.models.user import User, UserProfile
from app.schemas.auth import (
    ChangePasswordRequest,
    EmailLoginRequest,
    GoogleAuthRequest,
    SetCredentialsRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserResponse,
)
from app.schemas.classroom import (
    ClassroomConsentRequest,
    ClassroomConsentResponse,
    ClassroomStatusResponse,
)
from app.schemas.otp import (
    OtpChannel,
    OtpGenerateRequest,
    OtpGenerateResponse,
    OtpStatusResponse,
    OtpUnlinkResponse,
    OtpVerifyRequest,
    OtpVerifyResponse,
)
from app.services.classroom.classroom_sync import ClassroomSyncService, GoogleClassroomError
from app.services.classroom.google_oauth import GoogleOAuthService
from app.services.messaging.gateway import EvolutionWhatsAppGateway, TelegramBotGateway
from app.services.messaging.otp_service import InvalidOtpError, OTPService, OtpError
from app.core.token_encryption import encrypt_token

logger = logging.getLogger(__name__)
router = APIRouter()


LOGIN_FAIL_MAX_ATTEMPTS = 5
LOGIN_FAIL_WINDOW_SECONDS = 300
GOOGLE_AUTH_IP_LIMIT = 30
GOOGLE_AUTH_IP_WINDOW_SECONDS = 60
USERNAME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")


def _serialize_user(user: User) -> UserResponse:
    raw_username = getattr(user, "username", None)
    username = raw_username if isinstance(raw_username, str) else None
    raw_password_hash = getattr(user, "password_hash", None)
    has_password = isinstance(raw_password_hash, str) and bool(raw_password_hash)
    raw_full_name = getattr(user, "full_name", None)
    full_name = raw_full_name if isinstance(raw_full_name, str) else None
    raw_avatar_url = getattr(user, "avatar_url", None)
    avatar_url = raw_avatar_url if isinstance(raw_avatar_url, str) else None
    return UserResponse(
        id=getattr(user, "id", None),
        email=user.email,
        role=user.role,
        username=username,
        has_password=has_password,
        full_name=full_name,
        avatar_url=avatar_url,
    )


def _client_ip(request: Optional[Request]) -> str:
    if request is None:
        return "unknown"
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


def _check_login_rate_limit(redis_client: Any, email: str) -> None:
    if redis_client is None or not email:
        return
    try:
        raw = redis_client.get(f"auth:login_fail:{email}")
        if raw is not None and int(raw) >= LOGIN_FAIL_MAX_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "TOO_MANY_ATTEMPTS",
                    "message": "Too many failed sign-in attempts. Try again in 5 minutes.",
                },
                headers={"Retry-After": str(LOGIN_FAIL_WINDOW_SECONDS)},
            )
    except (RedisError, ValueError, TypeError):
        return


def _record_login_failure(redis_client: Any, email: str) -> None:
    if redis_client is None or not email:
        return
    key = f"auth:login_fail:{email}"
    try:
        count = redis_client.incr(key)
        if count == 1:
            redis_client.expire(key, LOGIN_FAIL_WINDOW_SECONDS)
    except RedisError:
        return


def _clear_login_failures(redis_client: Any, email: str) -> None:
    if redis_client is None or not email:
        return
    try:
        redis_client.delete(f"auth:login_fail:{email}")
    except RedisError:
        return


def _check_google_ip_rate_limit(redis_client: Any, request: Optional[Request]) -> None:
    if (
        redis_client is None
        or request is None
        or settings.ENVIRONMENT.strip().lower() == "performance"
    ):
        return
    ip = _client_ip(request)
    key = f"auth:google_ip:{ip}"
    try:
        count = redis_client.incr(key)
        if not isinstance(count, int):
            return
        if count == 1:
            redis_client.expire(key, GOOGLE_AUTH_IP_WINDOW_SECONDS)
        if count > GOOGLE_AUTH_IP_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "TOO_MANY_ATTEMPTS",
                    "message": "Too many authentication requests. Try again shortly.",
                },
                headers={"Retry-After": str(GOOGLE_AUTH_IP_WINDOW_SECONDS)},
            )
    except RedisError:
        return


def get_or_create_user(db: Session, google_payload: Dict[str, Any]) -> User:
    """
    Retrieves an existing User by normalized email or provisions a verified User and UserProfile.
    Clears any unverified password hash on first verified Google OAuth sign-in to prevent
    pre-account takeover.
    """
    raw_email = google_payload.get("email")
    email = str(raw_email or "").strip().lower()
    if not email:
        raise ValueError("Payload missing email address")

    user = db.query(User).filter(func.lower(User.email) == email).first()
    if not user:
        user_id = uuid.uuid4()
        user = User(
            id=user_id,
            email=email,
            role="student",
            is_active=True,
            email_verified=True,
        )
        full_name = google_payload.get("name") or email.split("@")[0]
        profile = UserProfile(
            user_id=user_id,
            full_name=full_name,
            avatar_url=google_payload.get("picture"),
        )
        user.profile = profile
        db.add(user)
        db.flush()
        db.add(profile)
        db.commit()
        db.refresh(user)
        return user

    if user.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "USER_INACTIVE",
                "message": "User account is deactivated.",
            },
        )

    changed = False
    if not getattr(user, "email_verified", True):
        user.email_verified = True
        if getattr(user, "password_hash", None) is not None:
            user.password_hash = None
        changed = True

    picture = google_payload.get("picture")
    if picture and getattr(user, "profile", None) is not None and not user.profile.avatar_url:
        user.profile.avatar_url = picture
        changed = True

    if changed:
        db.commit()
        db.refresh(user)

    return user


def authenticate_or_register_email_user(
    db: Session,
    email: str,
    password: str,
    full_name: Optional[str] = None,
    redis_client: Any = None,
) -> User:
    """
    Authenticates an existing institutional user by @unsa.edu.pe email or bound username
    via stored PBKDF2 password hash.
    Unverified self-registration via /auth/login is disabled by default to prevent
    pre-account takeover of institutional emails.
    """
    normalized_identifier = email.strip().lower()
    is_email_lookup = "@" in normalized_identifier
    _check_login_rate_limit(redis_client, normalized_identifier)

    if is_email_lookup:
        user = db.query(User).filter(func.lower(User.email) == normalized_identifier).first()
    else:
        user = db.query(User).filter(func.lower(User.username) == normalized_identifier).first()

    if not user:
        if not is_email_lookup or not settings.ALLOW_UNVERIFIED_PASSWORD_SIGNUP:
            _record_login_failure(redis_client, normalized_identifier)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "Invalid username, institutional email, or password",
                },
            )
        if len(password) < 8:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "WEAK_PASSWORD",
                    "message": "Password must be at least 8 characters long",
                },
            )
        user_id = uuid.uuid4()
        resolved_name = (
            full_name.strip() if full_name and full_name.strip() else normalized_identifier.split("@")[0]
        )
        user = User(
            id=user_id,
            email=normalized_identifier,
            role="student",
            is_active=True,
            email_verified=False,
            password_hash=hash_password(password),
        )
        profile = UserProfile(
            user_id=user_id,
            full_name=resolved_name,
        )
        user.profile = profile
        db.add(user)
        db.flush()
        db.add(profile)
        db.commit()
        db.refresh(user)
        return user

    if not is_email_lookup:
        validate_institutional_email(user.email)

    if user.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "USER_INACTIVE",
                "message": "User account is deactivated.",
            },
        )

    if (
        not user.password_hash
        or not isinstance(user.password_hash, str)
        or not verify_password(password, user.password_hash)
    ):
        _record_login_failure(redis_client, normalized_identifier)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Invalid username, institutional email, or password",
            },
        )

    _clear_login_failures(redis_client, normalized_identifier)
    return user


@router.post("/google", response_model=TokenResponse)
def login_with_google(
    payload: GoogleAuthRequest,
    request: Request,
    db: Session = Depends(get_db),
    redis_client: Any = Depends(get_redis),
) -> TokenResponse:
    """
    Authenticates a user via a Google OAuth ID token or single-use authorization code.
    Enforces institutional @unsa.edu.pe domain restriction, provisions user profile,
    and returns a signed JWT access token.
    """
    _check_google_ip_rate_limit(redis_client, request)
    raw_id_token = payload.token
    if payload.code:
        try:
            token_data = GoogleOAuthService.exchange_code_for_tokens(
                code=payload.code,
                redirect_uri=payload.redirect_uri or "postmessage",
            )
        except (ValueError, GoogleClassroomError) as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "Invalid or expired Google authorization code",
                },
            ) from exc
        raw_id_token = token_data.get("id_token")
        if not isinstance(raw_id_token, str) or not raw_id_token.strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={
                    "code": "INVALID_CREDENTIALS",
                    "message": "Google authorization response did not include an ID token",
                },
            )

    try:
        google_payload = verify_google_id_token(raw_id_token or "")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Invalid or expired Google token",
            },
        ) from exc

    email = str(google_payload.get("email", "")).strip().lower()
    validate_institutional_email(email)

    user = get_or_create_user(db=db, google_payload=google_payload)

    access_token = create_access_token(
        data={
            "sub": str(user.id),
            "email": user.email,
            "role": user.role,
        }
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=_serialize_user(user),
    )


@router.post("/login", response_model=TokenResponse)
def login_with_email_password(
    payload: EmailLoginRequest,
    db: Session = Depends(get_db),
    redis_client: Any = Depends(get_redis),
) -> TokenResponse:
    """
    Authenticates a provisioned institutional user via @unsa.edu.pe email or bound username
    and password. Enforces institutional domain restrictions and PBKDF2 password verification.
    """
    cleaned_password = payload.password.strip()
    if not cleaned_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Password must not be empty",
            },
        )

    raw_identifier = payload.identifier if payload.identifier is not None else (payload.email or "")
    cleaned_identifier = raw_identifier.strip().lower()
    if not cleaned_identifier:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Username or institutional email must not be empty",
            },
        )

    if "@" in cleaned_identifier:
        validate_institutional_email(cleaned_identifier)

    user = authenticate_or_register_email_user(
        db=db,
        email=cleaned_identifier,
        password=cleaned_password,
        full_name=payload.full_name,
        redis_client=redis_client,
    )

    access_token = create_access_token(
        data={
            "sub": str(user.id),
            "email": user.email,
            "role": user.role,
        }
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=_serialize_user(user),
    )


@router.post("/credentials", response_model=UserResponse)
def set_account_credentials(
    payload: SetCredentialsRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """
    Binds a unique local username and PBKDF2 password to a Google-verified institutional account
    so the owner can subsequently sign in with username/email + password without Google.
    """
    if not getattr(current_user, "email_verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_NOT_VERIFIED",
                "message": "Verify ownership with Google Workspace before setting local credentials.",
            },
        )

    normalized_username = payload.username.strip().lower()
    if not USERNAME_PATTERN.match(normalized_username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_USERNAME",
                "message": "Username must be 3-32 characters using letters, numbers, dots, hyphens, or underscores.",
            },
        )

    cleaned_password = payload.password.strip()
    if len(cleaned_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "WEAK_PASSWORD",
                "message": "Password must be at least 8 characters long",
            },
        )

    existing_owner = (
        db.query(User)
        .filter(func.lower(User.username) == normalized_username, User.id != current_user.id)
        .first()
    )
    if existing_owner is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "USERNAME_TAKEN",
                "message": "That username is already assigned to another account.",
            },
        )

    current_user.username = normalized_username
    if settings.ENVIRONMENT.strip().lower() == "performance":
        current_user.password_hash = hash_password(cleaned_password, iterations=1_000)
    else:
        current_user.password_hash = hash_password(cleaned_password)
    db.commit()
    db.refresh(current_user)
    return _serialize_user(current_user)


@router.get("/me", response_model=UserResponse)
def get_my_profile(
    current_user: User = Depends(_resolve_authenticated_user),
) -> UserResponse:
    """
    Returns the profile and authentication claims of the currently logged-in user.
    """
    return _serialize_user(current_user)


_ALLOWED_AVATAR_DATA_PREFIXES = (
    "data:image/webp;base64,",
    "data:image/jpeg;base64,",
    "data:image/png;base64,",
)


def _validate_avatar_url(raw_avatar_url: str) -> Optional[str]:
    cleaned = raw_avatar_url.strip()
    if not cleaned:
        return None
    if cleaned.startswith("https://") or cleaned.startswith(_ALLOWED_AVATAR_DATA_PREFIXES):
        return cleaned
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={
            "code": "INVALID_AVATAR_URL",
            "message": "Avatar must be an https URL or a PNG, JPEG, or WebP data URI.",
        },
    )


@router.patch("/me", response_model=UserResponse)
def update_my_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """
    Updates the authenticated user's visible name, unique username, or avatar image.
    """
    if current_user.profile is None:
        fallback_name = current_user.email.split("@")[0]
        profile = UserProfile(user_id=current_user.id, full_name=fallback_name)
        current_user.profile = profile
        db.add(profile)

    if payload.full_name is not None:
        cleaned_name = payload.full_name.strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_FULL_NAME",
                    "message": "Visible name must not be empty.",
                },
            )
        current_user.profile.full_name = cleaned_name

    if payload.username is not None:
        cleaned_username = payload.username.strip().lstrip("@").lower()
        if not USERNAME_PATTERN.match(cleaned_username):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_USERNAME",
                    "message": (
                        "Username must be 3-32 characters using letters, numbers, "
                        "dots, hyphens, or underscores."
                    ),
                },
            )
        existing_owner = (
            db.query(User)
            .filter(func.lower(User.username) == cleaned_username, User.id != current_user.id)
            .first()
        )
        if existing_owner is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "USERNAME_TAKEN",
                    "message": "That username is already assigned to another account.",
                },
            )
        current_user.username = cleaned_username

    if payload.avatar_url is not None:
        current_user.profile.avatar_url = _validate_avatar_url(payload.avatar_url)

    db.commit()
    db.refresh(current_user)
    return _serialize_user(current_user)


@router.post("/password", response_model=UserResponse)
def change_account_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """
    Updates or sets the authenticated user's account password.
    Requires verifying the current password whenever a password hash already exists.
    """
    if not getattr(current_user, "email_verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_NOT_VERIFIED",
                "message": "Verify ownership with Google Workspace before setting local credentials.",
            },
        )

    if current_user.password_hash:
        current_pw = (payload.current_password or "").strip()
        if not current_pw or not verify_password(current_pw, current_user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_CURRENT_PASSWORD",
                    "message": "Current password is incorrect.",
                },
            )

    cleaned_new_password = payload.new_password.strip()
    if len(cleaned_new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "WEAK_PASSWORD",
                "message": "Password must be at least 8 characters long",
            },
        )

    if settings.ENVIRONMENT.strip().lower() == "performance":
        current_user.password_hash = hash_password(cleaned_new_password, iterations=1_000)
    else:
        current_user.password_hash = hash_password(cleaned_new_password)

    db.commit()
    db.refresh(current_user)
    return _serialize_user(current_user)


@router.get("/google/classroom/status", response_model=ClassroomStatusResponse)
def get_classroom_connection_status(
    current_user: User = Depends(_resolve_authenticated_user),
) -> ClassroomStatusResponse:
    """
    Retrieves the Google Classroom linkage status and last connection timestamp.
    """
    is_connected = bool(current_user.google_refresh_token)
    return ClassroomStatusResponse(
        connected=is_connected,
        connected_at=current_user.google_classroom_connected_at,
        sync_status=current_user.google_classroom_sync_status,
    )


@router.post("/google/classroom/callback", response_model=ClassroomConsentResponse)
def handle_classroom_oauth_callback(
    payload: ClassroomConsentRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
) -> ClassroomConsentResponse:
    """
    Exchanges Google OAuth authorization code for tokens, securely encrypts the refresh token,
    and marks the student account as connected for automatic background synchronization.
    """
    try:
        token_data = GoogleOAuthService.exchange_code_for_tokens(
            code=payload.code,
            redirect_uri=payload.redirect_uri,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_AUTHORIZATION_CODE",
                "message": str(exc),
            },
        ) from exc
    except GoogleClassroomError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "CLASSROOM_UPSTREAM_ERROR",
                "message": str(exc),
            },
        ) from exc

    refresh_token = (token_data.get("refresh_token") or "").strip()
    if not refresh_token and not current_user.google_refresh_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "REFRESH_TOKEN_REQUIRED",
                "message": "Google did not return a refresh token. Please revoke app access and reconnect with consent.",
            },
        )

    now = datetime.now(timezone.utc)
    if refresh_token:
        current_user.google_refresh_token = encrypt_token(refresh_token)
    current_user.google_classroom_connected_at = now
    current_user.google_classroom_sync_status = "CONNECTED"

    initial_token = token_data.get("access_token") or refresh_token
    if initial_token:
        db.flush()
        try:
            ClassroomSyncService.sync_student_classroom(
                db=db,
                user=current_user,
                token=initial_token,
            )
        except (GoogleClassroomError, HTTPException) as exc:
            db.commit()
            logger.warning(
                "Initial Classroom sync deferred after OAuth callback for user %s: %s",
                current_user.id,
                exc,
            )
    else:
        db.commit()

    return ClassroomConsentResponse(
        status="CONNECTED",
        connected_at=now,
        message="Google Classroom successfully connected",
    )


@router.post("/otp/generate", response_model=OtpGenerateResponse)
def generate_messaging_otp(
    payload: OtpGenerateRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
    redis_client: Any = Depends(get_redis),
) -> OtpGenerateResponse:
    """Generates a 6-digit single-use OTP with strict 300-second Redis TTL."""
    gateway = None
    if payload.identifier and payload.identifier.strip():
        if payload.channel == "whatsapp":
            evo_key = settings.EVOLUTION_API_KEY.get_secret_value()
            if settings.WHATSAPP_PROVIDER == "evolution" and evo_key:
                gateway = EvolutionWhatsAppGateway(
                    base_url=settings.EVOLUTION_API_URL,
                    instance_name=settings.EVOLUTION_INSTANCE_NAME,
                    api_key=evo_key,
                )
        else:
            tg_token = settings.TELEGRAM_BOT_TOKEN.get_secret_value()
            if tg_token:
                gateway = TelegramBotGateway(bot_token=tg_token)

    try:
        otp_code, expires_in_seconds, expires_at, deep_link_url, delivery_mode = OTPService.generate_otp(
            redis_client=redis_client,
            user=current_user,
            channel=payload.channel,
            identifier=payload.identifier,
            db=db,
            gateway=gateway,
        )
    except OtpError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    return OtpGenerateResponse(
        channel=payload.channel,
        otp_code=otp_code,
        expires_in_seconds=expires_in_seconds,
        expires_at=expires_at,
        deep_link_url=deep_link_url,
        delivery_mode=delivery_mode,
    )


@router.post("/otp/verify", response_model=OtpVerifyResponse)
def verify_messaging_otp(
    payload: OtpVerifyRequest,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
    redis_client: Any = Depends(get_redis),
) -> OtpVerifyResponse:
    """Verifies a 6-digit OTP against Redis and binds WhatsApp or Telegram to the user."""
    try:
        _, normalized_identifier, welcome_message = OTPService.verify_and_bind(
            db=db,
            redis_client=redis_client,
            channel=payload.channel,
            identifier=payload.identifier,
            submitted_code=payload.code,
            user=current_user,
        )
    except InvalidOtpError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={
                "code": exc.code,
                "message": exc.message,
                "attempts_remaining": exc.attempts_remaining,
            },
        ) from exc
    except OtpError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    return OtpVerifyResponse(
        channel=payload.channel,
        identifier=normalized_identifier,
        linked=True,
        message=welcome_message,
    )


@router.get("/otp/status", response_model=OtpStatusResponse)
def get_messaging_otp_status(
    current_user: User = Depends(_resolve_authenticated_user),
    redis_client: Any = Depends(get_redis),
) -> OtpStatusResponse:
    """Returns WhatsApp and Telegram linkage status plus active OTP countdowns."""
    return OtpStatusResponse(**OTPService.get_status(redis_client=redis_client, user=current_user))


@router.delete("/otp/link/{channel}", response_model=OtpUnlinkResponse)
def unlink_messaging_channel(
    channel: OtpChannel,
    current_user: User = Depends(_resolve_authenticated_user),
    db: Session = Depends(get_db),
    redis_client: Any = Depends(get_redis),
) -> OtpUnlinkResponse:
    """Removes the bound WhatsApp phone number or Telegram chat ID from the user account."""
    OTPService.unlink_channel(
        db=db,
        redis_client=redis_client,
        user=current_user,
        channel=channel,
    )
    return OtpUnlinkResponse(
        channel=channel,
        linked=False,
        message=f"{channel.capitalize()} unlinked successfully.",
    )
