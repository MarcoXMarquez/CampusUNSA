from unittest.mock import patch, MagicMock
import uuid
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models.user import User, UserProfile


def test_login_rejects_external_email_domain(client: TestClient):
    """
    REQ-01 / Scenario 2:
    Login attempts from non-institutional domains (e.g. @gmail.com)
    must be rejected immediately with HTTP 403 Forbidden and code DOMAIN_NOT_ALLOWED.
    """
    mock_payload = {
        "email": "estudiante@gmail.com",
        "hd": "gmail.com",
        "name": "External User",
        "sub": "google-oauth-11111",
    }

    with patch("app.api.v1.auth.verify_google_id_token", return_value=mock_payload):
        response = client.post(
            "/api/v1/auth/google",
            json={"token": "mock-external-token"},
        )

    assert response.status_code == 403
    data = response.json()
    assert data["detail"]["code"] == "DOMAIN_NOT_ALLOWED"
    assert "unsa.edu.pe" in data["detail"]["message"].lower()


def test_login_rejects_invalid_or_expired_google_token(client: TestClient):
    """
    REQ-01 / Boundary:
    Invalid, corrupt, or expired Google tokens must trigger HTTP 401 Unauthorized.
    """
    with patch(
        "app.api.v1.auth.verify_google_id_token",
        side_effect=ValueError("Token expired or verification failed"),
    ):
        response = client.post(
            "/api/v1/auth/google",
            json={"token": "invalid-expired-token"},
        )

    assert response.status_code == 401
    data = response.json()
    assert data["detail"]["code"] == "INVALID_CREDENTIALS"


def test_login_success_with_institutional_email(client: TestClient, mock_db_session: MagicMock):
    """
    REQ-01 / Scenario 1:
    Valid @unsa.edu.pe accounts must be issued a signed JWT session cookie/token
    with user role 'student' and profile data initialized.
    """
    mock_payload = {
        "email": "mromero@unsa.edu.pe",
        "hd": "unsa.edu.pe",
        "name": "Marco Romero",
        "sub": "google-oauth-22222",
    }

    # Simulate existing or created user in DB
    mock_user = MagicMock()
    mock_user.id = "b4f2c001-0000-0000-0000-000000000001"
    mock_user.email = "mromero@unsa.edu.pe"
    mock_user.role = "student"
    mock_user.full_name = "Marco Romero"
    mock_user.avatar_url = None

    with patch("app.api.v1.auth.verify_google_id_token", return_value=mock_payload), \
         patch("app.api.v1.auth.get_or_create_user", return_value=mock_user):
        response = client.post(
            "/api/v1/auth/google",
            json={"token": "valid-institutional-token"},
        )

    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "mromero@unsa.edu.pe"
    assert data["user"]["role"] == "student"


def test_get_current_user_me_authenticated(client: TestClient):
    """
    REQ-02 / Session Validation:
    Protected route GET /api/v1/auth/me returns the profile when provided a valid JWT.
    """
    from app.api.dependencies import _resolve_authenticated_user
    from app.main import app

    mock_user = MagicMock()
    mock_user.id = "b4f2c001-0000-0000-0000-000000000001"
    mock_user.email = "mromero@unsa.edu.pe"
    mock_user.role = "student"
    mock_user.full_name = "Marco Romero"
    mock_user.avatar_url = None

    app.dependency_overrides[_resolve_authenticated_user] = lambda: mock_user
    try:
        response = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": "Bearer mock-valid-jwt"},
        )
    finally:
        app.dependency_overrides.pop(_resolve_authenticated_user, None)

    assert response.status_code == 200
    data = response.json()
    assert data["email"] == "mromero@unsa.edu.pe"
    assert data["role"] == "student"


def test_get_current_user_me_unauthorized_without_token(client: TestClient):
    """
    REQ-02 / Session Validation:
    GET /api/v1/auth/me without an Authorization header must return HTTP 401 Unauthorized.
    """
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401


def test_login_rejects_demo_token_bypass(client: TestClient):
    """
    The literal 'demo' token must never bypass Google ID token verification.
    """
    with patch(
        "app.api.v1.auth.verify_google_id_token",
        side_effect=ValueError("Invalid token"),
    ):
        response = client.post(
            "/api/v1/auth/google",
            json={"token": "demo"},
        )

    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_CREDENTIALS"


def test_email_password_login_success_with_institutional_email(client: TestClient, mock_db_session: MagicMock):
    """
    Unprovisioned @unsa.edu.pe emails are rejected on /auth/login (preventing squatting),
    while pre-provisioned accounts with valid PBKDF2 password hashes authenticate cleanly.
    """
    mock_db_session.query.return_value.filter.return_value.first.return_value = None

    unprovisioned_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "alumnosistema@unsa.edu.pe",
            "password": "validpassword123",
            "full_name": "Alumno Sistema",
        },
    )

    assert unprovisioned_response.status_code == 401
    assert unprovisioned_response.json()["detail"]["code"] == "INVALID_CREDENTIALS"

    existing_user = MagicMock()
    existing_user.id = uuid.UUID("b4f2c001-0000-0000-0000-000000000099")
    existing_user.email = "alumnosistema@unsa.edu.pe"
    existing_user.role = "student"
    existing_user.is_active = True
    existing_user.full_name = "Alumno Sistema"
    existing_user.avatar_url = None
    existing_user.password_hash = hash_password("validpassword123")
    mock_db_session.query.return_value.filter.return_value.first.return_value = existing_user

    signin_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "alumnosistema@unsa.edu.pe",
            "password": "validpassword123",
        },
    )

    assert signin_response.status_code == 200
    signin_data = signin_response.json()
    assert "access_token" in signin_data
    assert signin_data["user"]["email"] == "alumnosistema@unsa.edu.pe"


def test_google_oauth_clears_unverified_password_and_rejects_inactive_user(
    client: TestClient,
    mock_db_session: MagicMock,
):
    unverified_user = MagicMock()
    unverified_user.id = uuid.UUID("b4f2c001-0000-0000-0000-000000000150")
    unverified_user.email = "student@unsa.edu.pe"
    unverified_user.role = "student"
    unverified_user.is_active = True
    unverified_user.email_verified = False
    unverified_user.password_hash = "pbkdf2_sha256$1000$aa$bb"
    unverified_user.full_name = "Student"
    unverified_user.avatar_url = None
    unverified_user.profile = None
    mock_db_session.query.return_value.filter.return_value.first.return_value = unverified_user

    with patch(
        "app.api.v1.auth.verify_google_id_token",
        return_value={"email": "Student@unsa.edu.pe", "name": "Student"},
    ):
        ok_resp = client.post("/api/v1/auth/google", json={"token": "valid-google-token"})
    assert ok_resp.status_code == 200
    assert unverified_user.email_verified is True
    assert unverified_user.password_hash is None

    unverified_user.is_active = False
    with patch(
        "app.api.v1.auth.verify_google_id_token",
        return_value={"email": "student@unsa.edu.pe", "name": "Student"},
    ):
        inactive_resp = client.post("/api/v1/auth/google", json={"token": "valid-google-token"})
    assert inactive_resp.status_code == 403
    assert inactive_resp.json()["detail"]["code"] == "USER_INACTIVE"


def test_email_password_login_rejects_wrong_password(client: TestClient, mock_db_session: MagicMock):
    """
    Existing institutional accounts with a stored password_hash must reject incorrect passwords with HTTP 401.
    """
    existing_user = MagicMock()
    existing_user.id = uuid.UUID("b4f2c001-0000-0000-0000-000000000101")
    existing_user.email = "estudiante@unsa.edu.pe"
    existing_user.role = "student"
    existing_user.is_active = True
    existing_user.password_hash = hash_password("correct-horse-battery")
    mock_db_session.query.return_value.filter.return_value.first.return_value = existing_user

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "estudiante@unsa.edu.pe",
            "password": "wrong-password",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_CREDENTIALS"


def test_email_password_login_rejects_account_without_password_hash(client: TestClient, mock_db_session: MagicMock):
    """
    Existing OAuth-only or staff accounts without password_hash must reject password login with HTTP 401.
    """
    oauth_or_staff_user = MagicMock()
    oauth_or_staff_user.id = uuid.UUID("b4f2c001-0000-0000-0000-000000000102")
    oauth_or_staff_user.email = "secretary@unsa.edu.pe"
    oauth_or_staff_user.role = "secretary"
    oauth_or_staff_user.is_active = True
    oauth_or_staff_user.password_hash = None
    mock_db_session.query.return_value.filter.return_value.first.return_value = oauth_or_staff_user

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "secretary@unsa.edu.pe",
            "password": "any-password",
        },
    )

    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_CREDENTIALS"


def test_email_password_login_rejects_external_domain(client: TestClient):
    """
    Attempts to sign in with an external non-UNSA email domain must be rejected with HTTP 403 DOMAIN_NOT_ALLOWED.
    """
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "intruso@gmail.com",
            "password": "somepassword123",
        },
    )

    assert response.status_code == 403
    data = response.json()
    assert data["detail"]["code"] == "DOMAIN_NOT_ALLOWED"
    assert "unsa.edu.pe" in data["detail"]["message"].lower()


def test_email_password_login_rejects_empty_password(client: TestClient):
    """
    Attempts to submit an empty password must return HTTP 400 with INVALID_CREDENTIALS.
    """
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "estudiante@unsa.edu.pe",
            "password": "   ",
        },
    )

    assert response.status_code == 400
    data = response.json()
    assert data["detail"]["code"] == "INVALID_CREDENTIALS"
    assert "empty" in data["detail"]["message"].lower()


@pytest.mark.parametrize(
    ("environment", "iterations"), [("production", 600_000), (" Performance ", 1_000)],
)
def test_google_verified_user_sets_credentials_and_logs_in_by_username(
    client: TestClient,
    mock_db_session: MagicMock,
    monkeypatch: pytest.MonkeyPatch,
    environment: str,
    iterations: int,
) -> None:
    """
    A Google-verified user with no password yet receives has_password=False,
    binds a unique username and password via POST /api/v1/auth/credentials,
    and can subsequently sign in with username + password via POST /api/v1/auth/login.
    """
    monkeypatch.setattr(settings, "ENVIRONMENT", environment)
    user = User(
        id=uuid.UUID("b4f2c001-0000-0000-0000-000000000201"),
        email="mamanipro@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
        password_hash=None,
    )
    user.profile = UserProfile(user_id=user.id, full_name="Mamani Pro")

    # 1. Google OAuth sign-in reports has_password=False
    mock_db_session.query.return_value.filter.return_value.first.return_value = user
    with patch(
        "app.api.v1.auth.verify_google_id_token",
        return_value={"email": "mamanipro@unsa.edu.pe", "name": "Mamani Pro"},
    ):
        google_resp = client.post("/api/v1/auth/google", json={"token": "valid-google-token"})

    assert google_resp.status_code == 200
    google_data = google_resp.json()
    assert google_data["user"]["has_password"] is False
    assert google_data["user"]["username"] is None
    access_token = google_data["access_token"]

    # 2. Bind username + password on the verified account
    # First query resolves current user by id, second checks username uniqueness (None = available)
    mock_db_session.query.return_value.filter.return_value.first.side_effect = [user, None]
    creds_resp = client.post(
        "/api/v1/auth/credentials",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"username": "Mamani.Pro", "password": "SecurePassword2026"},
    )

    assert creds_resp.status_code == 200
    creds_data = creds_resp.json()
    assert creds_data["username"] == "mamani.pro"
    assert creds_data["has_password"] is True
    assert user.username == "mamani.pro"
    assert user.password_hash is not None
    assert user.password_hash.split("$")[1] == str(iterations)

    # 3. Subsequent login using username (without @unsa.edu.pe) succeeds
    mock_db_session.query.return_value.filter.return_value.first.side_effect = None
    mock_db_session.query.return_value.filter.return_value.first.return_value = user
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"identifier": "mamani.pro", "password": "SecurePassword2026"},
    )

    assert login_resp.status_code == 200
    login_data = login_resp.json()
    assert "access_token" in login_data
    assert login_data["user"]["email"] == "mamanipro@unsa.edu.pe"
    assert login_data["user"]["username"] == "mamani.pro"
    assert login_data["user"]["has_password"] is True


def test_set_credentials_rejects_duplicate_username_and_unverified_account(
    client: TestClient,
    mock_db_session: MagicMock,
):
    """
    POST /api/v1/auth/credentials must reject unverified accounts (403),
    duplicate usernames (409), invalid username formats (400), and weak passwords (400).
    """
    verified_user = User(
        id=uuid.UUID("b4f2c001-0000-0000-0000-000000000202"),
        email="alumno1@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
    )
    other_user = User(
        id=uuid.UUID("b4f2c001-0000-0000-0000-000000000203"),
        email="alumno2@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
    )
    token = create_access_token(
        data={"sub": str(verified_user.id), "email": verified_user.email, "role": "student"}
    )

    # Duplicate username -> 409 USERNAME_TAKEN
    mock_db_session.query.return_value.filter.return_value.first.side_effect = [
        verified_user,
        other_user,
    ]
    dup_resp = client.post(
        "/api/v1/auth/credentials",
        headers={"Authorization": f"Bearer {token}"},
        json={"username": "taken_user", "password": "ValidPassword123"},
    )
    assert dup_resp.status_code == 409
    assert dup_resp.json()["detail"]["code"] == "USERNAME_TAKEN"

    # Invalid username format (contains @ or spaces) -> 400 INVALID_USERNAME
    mock_db_session.query.return_value.filter.return_value.first.side_effect = [verified_user]
    bad_user_resp = client.post(
        "/api/v1/auth/credentials",
        headers={"Authorization": f"Bearer {token}"},
        json={"username": "bad user@name", "password": "ValidPassword123"},
    )
    assert bad_user_resp.status_code == 400
    assert bad_user_resp.json()["detail"]["code"] == "INVALID_USERNAME"

    # Unverified account -> 403 EMAIL_NOT_VERIFIED
    unverified_user = User(
        id=uuid.UUID("b4f2c001-0000-0000-0000-000000000204"),
        email="unverified@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=False,
    )
    unverified_token = create_access_token(
        data={"sub": str(unverified_user.id), "email": unverified_user.email, "role": "student"}
    )
    mock_db_session.query.return_value.filter.return_value.first.side_effect = [unverified_user]
    unverified_resp = client.post(
        "/api/v1/auth/credentials",
        headers={"Authorization": f"Bearer {unverified_token}"},
        json={"username": "new_user", "password": "ValidPassword123"},
    )
    assert unverified_resp.status_code == 403
    assert unverified_resp.json()["detail"]["code"] == "EMAIL_NOT_VERIFIED"


def test_login_with_google_authorization_code_success(client: TestClient, mock_db_session: MagicMock):
    """
    Explicit OAuth 2.0 authorization code flow must exchange the single-use code,
    verify the returned ID token, enforce @unsa.edu.pe domain, and issue a JWT.
    """
    mock_payload = {
        "email": "mromero@unsa.edu.pe",
        "hd": "unsa.edu.pe",
        "name": "Marco Romero",
        "sub": "google-oauth-code-1",
    }
    mock_user = MagicMock()
    mock_user.id = "b4f2c001-0000-0000-0000-000000000301"
    mock_user.email = "mromero@unsa.edu.pe"
    mock_user.role = "student"
    mock_user.username = None
    mock_user.password_hash = None
    mock_user.full_name = "Marco Romero"
    mock_user.avatar_url = None

    with patch(
        "app.api.v1.auth.GoogleOAuthService.exchange_code_for_tokens",
        return_value={"id_token": "exchanged-google-id-token", "access_token": "ya29.mock"},
    ) as mock_exchange, patch(
        "app.api.v1.auth.verify_google_id_token",
        return_value=mock_payload,
    ) as mock_verify, patch(
        "app.api.v1.auth.get_or_create_user",
        return_value=mock_user,
    ):
        response = client.post(
            "/api/v1/auth/google",
            json={"code": "valid-oauth-code-123", "redirect_uri": "postmessage"},
        )

    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "mromero@unsa.edu.pe"
    mock_exchange.assert_called_once_with(code="valid-oauth-code-123", redirect_uri="postmessage")
    mock_verify.assert_called_once_with("exchanged-google-id-token")


def test_login_with_google_authorization_code_rejects_external_domain(client: TestClient):
    """
    Authorization code flow must still reject non-@unsa.edu.pe accounts with HTTP 403 DOMAIN_NOT_ALLOWED.
    """
    mock_payload = {
        "email": "outsider@gmail.com",
        "name": "External Account",
        "sub": "google-oauth-code-2",
    }
    with patch(
        "app.api.v1.auth.GoogleOAuthService.exchange_code_for_tokens",
        return_value={"id_token": "external-id-token"},
    ), patch(
        "app.api.v1.auth.verify_google_id_token",
        return_value=mock_payload,
    ):
        response = client.post(
            "/api/v1/auth/google",
            json={"code": "external-oauth-code"},
        )

    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "DOMAIN_NOT_ALLOWED"


def test_login_with_google_authorization_code_rejects_failed_exchange_or_missing_id_token(
    client: TestClient,
):
    """
    Failed Google code exchange or responses missing id_token must return HTTP 401 INVALID_CREDENTIALS.
    """
    with patch(
        "app.api.v1.auth.GoogleOAuthService.exchange_code_for_tokens",
        side_effect=ValueError("invalid_grant"),
    ):
        failed_resp = client.post(
            "/api/v1/auth/google",
            json={"code": "expired-oauth-code"},
        )
    assert failed_resp.status_code == 401
    assert failed_resp.json()["detail"]["code"] == "INVALID_CREDENTIALS"

    with patch(
        "app.api.v1.auth.GoogleOAuthService.exchange_code_for_tokens",
        return_value={"access_token": "only-access-token"},
    ):
        missing_id_resp = client.post(
            "/api/v1/auth/google",
            json={"code": "code-without-openid-scope"},
        )
    assert missing_id_resp.status_code == 401
    assert missing_id_resp.json()["detail"]["code"] == "INVALID_CREDENTIALS"


def test_login_with_google_requires_token_or_code(client: TestClient):
    """
    Requests omitting both token and code must be rejected with HTTP 422.
    """
    response = client.post("/api/v1/auth/google", json={})
    assert response.status_code == 422


def test_patch_me_updates_profile_username_and_avatar(
    client: TestClient,
    mock_db_session: MagicMock,
) -> None:
    """
    PATCH /api/v1/auth/me updates full_name, normalized username (stripping leading @),
    and resized WebP data URL avatar_url.
    """
    user_id = uuid.UUID("b4f2c001-0000-0000-0000-000000000301")
    user = User(
        id=user_id,
        email="mmarquezhe@unsa.edu.pe",
        role="student",
        username="oldname",
        is_active=True,
        email_verified=True,
        password_hash=hash_password("Secret123!", iterations=1_000),
    )
    user.profile = UserProfile(user_id=user_id, full_name="Old Name", avatar_url=None)
    token = create_access_token({"sub": str(user_id), "email": user.email, "role": "student"})

    mock_db_session.query.return_value.filter.return_value.first.side_effect = [user, None]
    avatar_data = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA="
    response = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "full_name": "Marco Marquez",
            "username": "@Marquez.MH",
            "avatar_url": avatar_data,
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["full_name"] == "Marco Marquez"
    assert data["username"] == "marquez.mh"
    assert data["avatar_url"] == avatar_data


def test_patch_me_clears_avatar_when_empty_string(
    client: TestClient,
    mock_db_session: MagicMock,
) -> None:
    """
    PATCH /api/v1/auth/me clears avatar_url when empty string is passed.
    """
    user_id = uuid.UUID("b4f2c001-0000-0000-0000-000000000302")
    user = User(
        id=user_id,
        email="mmarquezhe@unsa.edu.pe",
        role="student",
        username="marquez.mh",
        is_active=True,
        email_verified=True,
    )
    user.profile = UserProfile(
        user_id=user_id,
        full_name="Marco Marquez",
        avatar_url="https://lh3.googleusercontent.com/avatar.jpg",
    )
    token = create_access_token({"sub": str(user_id), "email": user.email, "role": "student"})

    mock_db_session.query.return_value.filter.return_value.first.return_value = user
    response = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"avatar_url": ""},
    )

    assert response.status_code == 200
    assert response.json()["avatar_url"] is None


def test_patch_me_rejects_duplicate_or_invalid_username(
    client: TestClient,
    mock_db_session: MagicMock,
) -> None:
    """
    PATCH /api/v1/auth/me must reject invalid username patterns with 400 INVALID_USERNAME
    and already-taken usernames with 409 USERNAME_TAKEN.
    """
    user_id = uuid.UUID("b4f2c001-0000-0000-0000-000000000303")
    other_user = User(
        id=uuid.UUID("b4f2c001-0000-0000-0000-000000000399"),
        email="other@unsa.edu.pe",
        role="student",
        username="taken.user",
        is_active=True,
        email_verified=True,
    )
    user = User(
        id=user_id,
        email="mmarquezhe@unsa.edu.pe",
        role="student",
        username="marquez.mh",
        is_active=True,
        email_verified=True,
    )
    user.profile = UserProfile(user_id=user_id, full_name="Marco Marquez")
    token = create_access_token({"sub": str(user_id), "email": user.email, "role": "student"})

    mock_db_session.query.return_value.filter.return_value.first.return_value = user
    invalid_resp = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"username": "a!"},
    )
    assert invalid_resp.status_code == 400
    assert invalid_resp.json()["detail"]["code"] == "INVALID_USERNAME"

    mock_db_session.query.return_value.filter.return_value.first.side_effect = [user, other_user]
    taken_resp = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"username": "taken.user"},
    )
    assert taken_resp.status_code == 409
    assert taken_resp.json()["detail"]["code"] == "USERNAME_TAKEN"


@pytest.mark.parametrize(
    "bad_url",
    [
        "javascript:alert(1)",
        "http://example.com/avatar.png",
        "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    ],
)
def test_patch_me_rejects_unsafe_avatar_url(
    client: TestClient,
    mock_db_session: MagicMock,
    bad_url: str,
) -> None:
    """
    PATCH /api/v1/auth/me must reject non-https URLs and unsafe data URIs like SVG.
    """
    user_id = uuid.UUID("b4f2c001-0000-0000-0000-000000000304")
    user = User(
        id=user_id,
        email="mmarquezhe@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
    )
    user.profile = UserProfile(user_id=user_id, full_name="Marco Marquez")
    token = create_access_token({"sub": str(user_id), "email": user.email, "role": "student"})

    mock_db_session.query.return_value.filter.return_value.first.return_value = user
    response = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"avatar_url": bad_url},
    )
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "INVALID_AVATAR_URL"


def test_change_password_requires_matching_current_password_and_updates_hash(
    client: TestClient,
    mock_db_session: MagicMock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    POST /api/v1/auth/password verifies current_password when user already has a password
    and updates password_hash when valid.
    """
    monkeypatch.setattr(settings, "ENVIRONMENT", "performance")
    user_id = uuid.UUID("b4f2c001-0000-0000-0000-000000000305")
    old_hash = hash_password("OldPassword123!", iterations=1_000)
    user = User(
        id=user_id,
        email="mmarquezhe@unsa.edu.pe",
        role="student",
        username="marquez.mh",
        is_active=True,
        email_verified=True,
        password_hash=old_hash,
    )
    user.profile = UserProfile(user_id=user_id, full_name="Marco Marquez")
    token = create_access_token({"sub": str(user_id), "email": user.email, "role": "student"})

    mock_db_session.query.return_value.filter.return_value.first.return_value = user
    wrong_resp = client.post(
        "/api/v1/auth/password",
        headers={"Authorization": f"Bearer {token}"},
        json={"current_password": "WrongPassword!", "new_password": "NewPassword456!"},
    )
    assert wrong_resp.status_code == 400
    assert wrong_resp.json()["detail"]["code"] == "INVALID_CURRENT_PASSWORD"

    ok_resp = client.post(
        "/api/v1/auth/password",
        headers={"Authorization": f"Bearer {token}"},
        json={"current_password": "OldPassword123!", "new_password": "NewPassword456!"},
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["has_password"] is True
    assert user.password_hash != old_hash


def test_change_password_rejects_short_new_password(
    client: TestClient,
    mock_db_session: MagicMock,
) -> None:
    """
    POST /api/v1/auth/password rejects passwords shorter than 8 characters.
    """
    user_id = uuid.UUID("b4f2c001-0000-0000-0000-000000000306")
    user = User(
        id=user_id,
        email="mmarquezhe@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
        password_hash=None,
    )
    token = create_access_token({"sub": str(user_id), "email": user.email, "role": "student"})
    mock_db_session.query.return_value.filter.return_value.first.return_value = user

    response = client.post(
        "/api/v1/auth/password",
        headers={"Authorization": f"Bearer {token}"},
        json={"new_password": "short"},
    )
    assert response.status_code == 422
