"""TDD tests for RFC 8291/8292 Web Push encryption, VAPID signing, API, and 24h/1h/15m reminders."""

import base64
from datetime import datetime, timedelta, timezone
import json
import struct
from unittest.mock import AsyncMock, MagicMock, patch

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from fastapi.testclient import TestClient
import jwt
from pydantic import SecretStr
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app
from app.models.classroom import ClassroomAssignment
from app.models.push_subscription import PushSubscription
from app.models.task_reminder import TaskReminderDelivery
from app.models.user import User
from app.services.messaging.web_push import (
    PushPayload,
    WebPushSender,
    build_vapid_authorization,
    encrypt_web_push_payload,
    generate_vapid_keypair,
    validate_push_endpoint,
)
from app.services.messaging.web_push_reminders import dispatch_web_push_reminder

NOW = datetime(2026, 12, 4, 15, 0, tzinfo=timezone.utc)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    padding = "=" * ((4 - len(raw) % 4) % 4)
    return base64.urlsafe_b64decode(raw + padding)


def _fake_browser_keys() -> tuple[ec.EllipticCurvePrivateKey, str, str]:
    ua_priv = ec.generate_private_key(ec.SECP256R1())
    ua_pub_bytes = ua_priv.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    auth_secret = b"0123456789abcdef"
    return ua_priv, _b64url_encode(ua_pub_bytes), _b64url_encode(auth_secret)


@pytest.fixture
def push_db() -> Session:
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = session_local()
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture
def push_student(push_db: Session) -> User:
    user = User(
        email="push.student@unsa.edu.pe",
        role="student",
        is_active=True,
        email_verified=True,
    )
    push_db.add(user)
    push_db.commit()
    push_db.refresh(user)
    return user


def test_rfc8291_aes128gcm_payload_roundtrip_decrypts_exact_json() -> None:
    ua_priv, p256dh_b64, auth_b64 = _fake_browser_keys()
    ua_pub_bytes = _b64url_decode(p256dh_b64)
    auth_bytes = _b64url_decode(auth_b64)

    message = json.dumps({"title": "Vence en 15 min", "body": "Informe Lab 4"}).encode("utf-8")
    encrypted = encrypt_web_push_payload(message, p256dh_b64=p256dh_b64, auth_b64=auth_b64)

    # Parse RFC 8188 header: salt(16) || rs(4) || idlen(1) || as_pub(65) || ciphertext
    salt = encrypted[:16]
    rs = struct.unpack("!I", encrypted[16:20])[0]
    idlen = encrypted[20]
    as_pub_bytes = encrypted[21 : 21 + idlen]
    ciphertext = encrypted[21 + idlen :]
    assert rs == 4096
    assert idlen == 65

    as_pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), as_pub_bytes)
    shared = ua_priv.exchange(ec.ECDH(), as_pub)
    prk_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=auth_bytes,
        info=b"WebPush: info\x00" + ua_pub_bytes + as_pub_bytes,
    ).derive(shared)
    cek = HKDF(
        algorithm=hashes.SHA256(),
        length=16,
        salt=salt,
        info=b"Content-Encoding: aes128gcm\x00",
    ).derive(prk_key)
    nonce = HKDF(
        algorithm=hashes.SHA256(),
        length=12,
        salt=salt,
        info=b"Content-Encoding: nonce\x00",
    ).derive(prk_key)

    decrypted = AESGCM(cek).decrypt(nonce, ciphertext, None)
    assert decrypted.endswith(b"\x02")
    assert json.loads(decrypted[:-1].decode("utf-8")) == {
        "title": "Vence en 15 min",
        "body": "Informe Lab 4",
    }


def test_vapid_authorization_generates_verifiable_es256_jwt() -> None:
    private_b64, public_b64 = generate_vapid_keypair()
    header = build_vapid_authorization(
        endpoint="https://web.push.apple.com/QBS123",
        subject="mailto:soporte@campusunsa.edu.pe",
        private_key_b64=private_b64,
        public_key_b64=public_b64,
    )
    assert header.startswith("vapid t=")
    token_part, key_part = header.removeprefix("vapid ").split(", ")
    token = token_part.removeprefix("t=")
    assert key_part == f"k={public_b64}"

    pub_key = ec.EllipticCurvePublicKey.from_encoded_point(
        ec.SECP256R1(), _b64url_decode(public_b64)
    )
    claims = jwt.decode(token, pub_key, algorithms=["ES256"], audience="https://web.push.apple.com")
    assert claims["sub"] == "mailto:soporte@campusunsa.edu.pe"


def test_validate_push_endpoint_allows_trusted_https_and_blocks_ssrf() -> None:
    assert (
        validate_push_endpoint("https://fcm.googleapis.com/fcm/send/abc123")
        == "https://fcm.googleapis.com/fcm/send/abc123"
    )
    assert (
        validate_push_endpoint("https://web.push.apple.com/QBS123")
        == "https://web.push.apple.com/QBS123"
    )
    for bad in (
        "http://fcm.googleapis.com/fcm/send/abc",
        "https://127.0.0.1/push",
        "https://user:pass@fcm.googleapis.com/push",
        "https://fcm.googleapis.com:8443/push",
        "https://evil.example.com/push",
    ):
        with pytest.raises(ValueError):
            validate_push_endpoint(bad)


def test_push_api_crud_and_test_notification_flow(
    push_db: Session, push_student: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    private_b64, public_b64 = generate_vapid_keypair()
    monkeypatch.setattr(settings, "VAPID_PRIVATE_KEY", SecretStr(private_b64))
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", public_b64)
    monkeypatch.setattr(settings, "VAPID_SUBJECT", "mailto:soporte@campusunsa.edu.pe")

    _, p256dh_b64, auth_b64 = _fake_browser_keys()
    app.dependency_overrides[get_db] = lambda: push_db
    app.dependency_overrides[get_current_user] = lambda: push_student

    try:
        client = TestClient(app)
        cfg = client.get("/api/v1/push/config")
        assert cfg.status_code == 200
        assert cfg.json() == {
            "configured": True,
            "public_key": public_b64,
            "subscription_count": 0,
            "preferences": {
                "remind_24h": True,
                "remind_1h": True,
                "remind_15m": True,
            },
        }

        endpoint = "https://web.push.apple.com/device-001"
        sub_resp = client.post(
            "/api/v1/push/subscriptions",
            json={"endpoint": endpoint, "p256dh": p256dh_b64, "auth": auth_b64},
        )
        assert sub_resp.status_code == 201
        assert push_db.query(PushSubscription).count() == 1

        # Upserting same endpoint keeps single row
        assert (
            client.post(
                "/api/v1/push/subscriptions",
                json={"endpoint": endpoint, "p256dh": p256dh_b64, "auth": auth_b64},
            ).status_code
            == 201
        )
        assert push_db.query(PushSubscription).count() == 1

        with patch.object(WebPushSender, "send_to_subscription", new=AsyncMock(return_value="sent")):
            test_resp = client.post("/api/v1/push/test")
            assert test_resp.status_code == 200
            assert test_resp.json()["sent"] == 1

        del_resp = client.request("DELETE", "/api/v1/push/subscriptions", json={"endpoint": endpoint})
        assert del_resp.status_code == 204
        assert push_db.query(PushSubscription).count() == 0
    finally:
        app.dependency_overrides.clear()


def test_web_push_reminders_fire_at_24h_1h_15m_without_duplicates_and_clean_410(
    push_db: Session, push_student: User
) -> None:
    _, p256dh_b64, auth_b64 = _fake_browser_keys()
    sub = PushSubscription(
        user_id=push_student.id,
        endpoint="https://fcm.googleapis.com/fcm/send/dev-1",
        p256dh=p256dh_b64,
        auth=auth_b64,
    )
    pending = ClassroomAssignment(
        user_id=push_student.id,
        classroom_assignment_id="hw-push-1",
        title="Informe de Compiladores",
        reported_course="Compiladores",
        state="PUBLISHED",
        origin="classroom",
        is_completed=False,
        due_date=NOW + timedelta(hours=23),
    )
    completed = ClassroomAssignment(
        user_id=push_student.id,
        classroom_assignment_id="hw-push-done",
        title="Ya entregada",
        state="PUBLISHED",
        origin="moodle",
        is_completed=True,
        due_date=NOW + timedelta(minutes=10),
    )
    push_db.add_all([sub, pending, completed])
    push_db.commit()

    sender = MagicMock(spec=WebPushSender)
    sent_payloads: list[PushPayload] = []

    async def _fake_send(_sub: PushSubscription, payload: PushPayload) -> str:
        sent_payloads.append(payload)
        return "sent"

    sender.send_to_subscription = AsyncMock(side_effect=_fake_send)

    # 1. 24-hour window fires once and does not duplicate
    assert dispatch_web_push_reminder(push_db, sender, NOW) is True
    assert dispatch_web_push_reminder(push_db, sender, NOW + timedelta(minutes=2)) is False
    assert len(sent_payloads) == 1
    assert "Compiladores" in sent_payloads[0].title
    assert "Informe de Compiladores" in sent_payloads[0].body

    # 2. 1-hour window fires once
    assert dispatch_web_push_reminder(push_db, sender, NOW + timedelta(hours=22, minutes=10)) is True
    assert dispatch_web_push_reminder(push_db, sender, NOW + timedelta(hours=22, minutes=12)) is False
    assert len(sent_payloads) == 2

    # 3. 15-minute window fires once (and completed task was never sent)
    assert dispatch_web_push_reminder(push_db, sender, NOW + timedelta(hours=22, minutes=50)) is True
    assert dispatch_web_push_reminder(push_db, sender, NOW + timedelta(hours=22, minutes=52)) is False
    assert len(sent_payloads) == 3

    windows = sorted(
        row.minutes_before
        for row in push_db.query(TaskReminderDelivery).filter_by(channel="web_push").all()
    )
    assert windows == [15, 60, 1440]

    # 4. 410 Gone removes dead subscription cleanly
    sender.send_to_subscription = AsyncMock(return_value="gone")
    pending2 = ClassroomAssignment(
        user_id=push_student.id,
        classroom_assignment_id="hw-push-gone",
        title="Tarea 410",
        state="PUBLISHED",
        origin="manual",
        is_completed=False,
        due_date=NOW + timedelta(minutes=10),
    )
    push_db.add(pending2)
    push_db.commit()
    assert dispatch_web_push_reminder(push_db, sender, NOW) is True
    assert push_db.query(PushSubscription).count() == 0


def test_push_preferences_patch_and_scheduler_window_filtering(
    push_db: Session, push_student: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    private_b64, public_b64 = generate_vapid_keypair()
    monkeypatch.setattr(settings, "VAPID_PRIVATE_KEY", SecretStr(private_b64))
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", public_b64)
    monkeypatch.setattr(settings, "VAPID_SUBJECT", "mailto:soporte@campusunsa.edu.pe")

    active_user: User = push_student
    app.dependency_overrides[get_db] = lambda: push_db
    app.dependency_overrides[get_current_user] = lambda: active_user

    try:
        client = TestClient(app)
        patch_resp = client.patch(
            "/api/v1/push/preferences",
            json={"remind_24h": True, "remind_1h": False, "remind_15m": False},
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json() == {
            "remind_24h": True,
            "remind_1h": False,
            "remind_15m": False,
        }

        cfg = client.get("/api/v1/push/config")
        assert cfg.status_code == 200
        assert cfg.json()["preferences"] == {
            "remind_24h": True,
            "remind_1h": False,
            "remind_15m": False,
        }

        external_user = User(
            email="external.user@gmail.com",
            role="student",
            is_active=True,
            email_verified=True,
        )
        active_user = external_user
        forbidden = client.patch(
            "/api/v1/push/preferences",
            json={"remind_24h": False, "remind_1h": True, "remind_15m": True},
        )
        assert forbidden.status_code == 403
        assert forbidden.json()["detail"]["code"] == "DOMAIN_NOT_ALLOWED"
    finally:
        app.dependency_overrides.clear()

    push_db.refresh(push_student)
    _, p256dh_b64, auth_b64 = _fake_browser_keys()
    sub = PushSubscription(
        user_id=push_student.id,
        endpoint="https://fcm.googleapis.com/fcm/send/pref-dev-1",
        p256dh=p256dh_b64,
        auth=auth_b64,
    )
    task_24h = ClassroomAssignment(
        user_id=push_student.id,
        classroom_assignment_id="hw-pref-24h",
        title="Tarea 24h",
        state="PUBLISHED",
        origin="classroom",
        is_completed=False,
        due_date=NOW + timedelta(hours=23),
    )
    task_1h = ClassroomAssignment(
        user_id=push_student.id,
        classroom_assignment_id="hw-pref-1h",
        title="Tarea 1h",
        state="PUBLISHED",
        origin="classroom",
        is_completed=False,
        due_date=NOW + timedelta(minutes=45),
    )
    task_15m = ClassroomAssignment(
        user_id=push_student.id,
        classroom_assignment_id="hw-pref-15m",
        title="Tarea 15m",
        state="PUBLISHED",
        origin="classroom",
        is_completed=False,
        due_date=NOW + timedelta(minutes=10),
    )
    push_db.add_all([sub, task_24h, task_1h, task_15m])
    push_db.commit()

    sender = MagicMock(spec=WebPushSender)
    sent_payloads: list[PushPayload] = []

    async def _fake_send(_sub: PushSubscription, payload: PushPayload) -> str:
        sent_payloads.append(payload)
        return "sent"

    sender.send_to_subscription = AsyncMock(side_effect=_fake_send)

    assert dispatch_web_push_reminder(push_db, sender, NOW) is True
    assert dispatch_web_push_reminder(push_db, sender, NOW) is False
    assert len(sent_payloads) == 1
    assert "Tarea 24h" in sent_payloads[0].body
