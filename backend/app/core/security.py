from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
import secrets
from typing import Any, Dict, Optional
import uuid

import httpx
from fastapi import HTTPException, status
from fastapi.security import OAuth2PasswordBearer
import jwt
from jwt import PyJWTError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import User

PBKDF2_ITERATIONS = 600_000
GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
GOOGLE_VALID_ISSUERS = frozenset({"accounts.google.com", "https://accounts.google.com"})


def hash_password(password: str, iterations: int = PBKDF2_ITERATIONS) -> str:
    """Hashes a plaintext password with PBKDF2-HMAC-SHA256 and a random 16-byte salt."""
    salt_hex = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt_hex),
        iterations,
    )
    return f"pbkdf2_sha256${iterations}${salt_hex}${digest.hex()}"


def verify_password(plain_password: str, stored_hash: Optional[str]) -> bool:
    """Verifies a plaintext password against a stored PBKDF2-HMAC-SHA256 hash using constant-time comparison."""
    if not plain_password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        expected_digest = bytes.fromhex(parts[3])
    except ValueError:
        return False
    if iterations < 1 or not salt:
        return False
    computed_digest = hashlib.pbkdf2_hmac(
        "sha256",
        plain_password.encode("utf-8"),
        salt,
        iterations,
    )
    return hmac.compare_digest(computed_digest, expected_digest)

# OAuth2 scheme for Bearer token extraction
oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/auth/google",
    auto_error=True,
)


def validate_institutional_email(email: str) -> None:
    """
    Validates that an email belongs strictly to the institutional domain (@unsa.edu.pe).
    Raises HTTP 403 Forbidden with code DOMAIN_NOT_ALLOWED if invalid.
    """
    normalized_email = (email or "").strip().lower()
    domain = settings.INSTITUTIONAL_DOMAIN.strip().lower()
    pattern = re.compile(
        rf"^[a-z0-9]+(?:[._%+-][a-z0-9]+)*@{re.escape(domain)}$"
    )
    if not normalized_email or len(normalized_email) > 254 or not pattern.fullmatch(normalized_email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "DOMAIN_NOT_ALLOWED",
                "message": f"Only @{settings.INSTITUTIONAL_DOMAIN} institutional email addresses are permitted.",
            },
        )


def verify_google_id_token(token: str) -> Dict[str, Any]:
    """
    Verifies a Google ID token via Google's tokeninfo endpoint and validates
    audience, issuer, and verified-email claims.
    Raises ValueError if the token is invalid, expired, or fails claim checks.
    """
    cleaned_token = (token or "").strip()
    if not cleaned_token or len(cleaned_token) > 4096:
        raise ValueError("Invalid Google ID token format")

    expected_client_id = settings.GOOGLE_CLIENT_ID.strip()
    if not expected_client_id:
        raise ValueError("Google OAuth client ID is not configured")

    try:
        response = httpx.get(
            GOOGLE_TOKENINFO_URL,
            params={"id_token": cleaned_token},
            timeout=10.0,
        )
    except httpx.HTTPError as exc:
        raise ValueError(f"Token verification request failed: {exc}") from exc

    if response.status_code != 200:
        raise ValueError(f"Google token verification failed with status {response.status_code}")

    payload = response.json()
    if not isinstance(payload, dict) or not payload.get("email"):
        raise ValueError("Google token payload does not contain an email address")

    aud = str(payload.get("aud", "")).strip()
    if not aud or not hmac.compare_digest(aud, expected_client_id):
        raise ValueError("Google token audience mismatch")

    iss = str(payload.get("iss", "")).strip()
    if iss not in GOOGLE_VALID_ISSUERS:
        raise ValueError("Google token issuer is not trusted")

    if str(payload.get("email_verified", "")).strip().lower() != "true":
        raise ValueError("Google email address is not verified")

    return payload


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """
    Generates a signed JWT access token using the project secret key and HS256 algorithm.
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "iat": now})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    """
    Decodes and validates a signed JWT access token.
    Raises HTTPException 401 if invalid or expired.
    """
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Could not validate access credentials.",
            },
            headers={"WWW-Authenticate": "Bearer"},
        )


def get_current_user_from_db(token: str, db: Session) -> User:
    """
    Resolves an active User entity from a decoded JWT Bearer token.
    """
    payload = decode_access_token(token)
    user_id_str: Optional[str] = payload.get("sub")
    if not user_id_str:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Token does not contain user identity.",
            },
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        user_uuid = uuid.UUID(user_id_str)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_CREDENTIALS",
                "message": "Malformed user identifier in token.",
            },
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == user_uuid).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "Authenticated user not found in database.",
            },
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "USER_INACTIVE",
                "message": "User account is deactivated.",
            },
        )
    return user
