"""Zero-dependency RFC 8291 (aes128gcm) and RFC 8292 (VAPID) Web Push client."""

import base64
from dataclasses import dataclass
import ipaddress
import json
import logging
import os
import struct
import time
from typing import Literal
from urllib.parse import urlparse

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
import httpx
import jwt

from app.core.config import Settings, settings
from app.models.push_subscription import PushSubscription

logger = logging.getLogger(__name__)
PushDeliveryOutcome = Literal["sent", "gone", "failed"]

# Trusted W3C Web Push service host suffixes (Apple APNs, Google FCM, Mozilla, Windows WNS).
_ALLOWED_PUSH_HOST_SUFFIXES: tuple[str, ...] = (
    "web.push.apple.com",
    "fcm.googleapis.com",
    "android.googleapis.com",
    "updates.push.services.mozilla.com",
    "notify.windows.com",
)


@dataclass(frozen=True)
class PushPayload:
    title: str
    body: str
    url: str = "/"
    tag: str = "campusunsa-reminder"

    def to_bytes(self) -> bytes:
        return json.dumps(
            {
                "title": self.title,
                "body": self.body,
                "url": self.url,
                "tag": self.tag,
            },
            ensure_ascii=False,
        ).encode("utf-8")


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    cleaned = value.strip()
    padding = "=" * ((4 - len(cleaned) % 4) % 4)
    return base64.urlsafe_b64decode(cleaned + padding)


def generate_vapid_keypair() -> tuple[str, str]:
    """Generate a URL-safe base64 VAPID P-256 (private_d_b64, uncompressed_public_b64) pair."""
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_num = private_key.private_numbers().private_value
    private_bytes = private_num.to_bytes(32, "big")
    public_bytes = private_key.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    return _b64url_encode(private_bytes), _b64url_encode(public_bytes)


def validate_push_endpoint(endpoint: str) -> str:
    """Enforce HTTPS, standard port, no credentials, and known W3C Web Push hostnames."""
    cleaned = endpoint.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme != "https" or not parsed.hostname:
        raise ValueError("Push endpoint must use HTTPS with a valid hostname")
    if parsed.username or parsed.password:
        raise ValueError("Push endpoint must not include credentials")
    if parsed.port is not None and parsed.port != 443:
        raise ValueError("Push endpoint must use standard HTTPS port 443")
    host = parsed.hostname.lower()
    try:
        ipaddress.ip_address(host)
        raise ValueError("Direct IP push endpoints are not permitted")
    except ValueError as exc:
        if "not permitted" in str(exc):
            raise
    if not any(host == suffix or host.endswith(f".{suffix}") for suffix in _ALLOWED_PUSH_HOST_SUFFIXES):
        raise ValueError("Unsupported push service host")
    return cleaned


def encrypt_web_push_payload(plaintext: bytes, *, p256dh_b64: str, auth_b64: str) -> bytes:
    """Encrypt a push message body using RFC 8291 / RFC 8188 aes128gcm content encoding."""
    ua_pub_bytes = _b64url_decode(p256dh_b64)
    auth_secret = _b64url_decode(auth_b64)
    if len(ua_pub_bytes) != 65 or ua_pub_bytes[0] != 0x04:
        raise ValueError("Invalid p256dh public key")
    if len(auth_secret) != 16:
        raise ValueError("Invalid Web Push auth secret")

    ua_pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_pub_bytes)
    as_priv = ec.generate_private_key(ec.SECP256R1())
    as_pub_bytes = as_priv.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    shared_secret = as_priv.exchange(ec.ECDH(), ua_pub)

    prk_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=auth_secret,
        info=b"WebPush: info\x00" + ua_pub_bytes + as_pub_bytes,
    ).derive(shared_secret)

    salt = os.urandom(16)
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

    ciphertext = AESGCM(cek).encrypt(nonce, plaintext + b"\x02", associated_data=None)
    header = salt + struct.pack("!I", 4096) + bytes([len(as_pub_bytes)]) + as_pub_bytes
    return header + ciphertext


def _load_vapid_private_key(private_key_b64: str) -> ec.EllipticCurvePrivateKey:
    raw = _b64url_decode(private_key_b64)
    if len(raw) != 32:
        raise ValueError("VAPID private key must be 32 raw bytes encoded as base64url")
    private_value = int.from_bytes(raw, "big")
    return ec.derive_private_key(private_value, ec.SECP256R1())


def build_vapid_authorization(
    *,
    endpoint: str,
    subject: str,
    private_key_b64: str,
    public_key_b64: str,
    ttl_seconds: int = 12 * 3600,
) -> str:
    """Create the RFC 8292 VAPID Authorization header for a push service origin."""
    parsed = urlparse(endpoint)
    audience = f"{parsed.scheme}://{parsed.netloc}"
    private_key = _load_vapid_private_key(private_key_b64)
    token = jwt.encode(
        {
            "aud": audience,
            "exp": int(time.time()) + ttl_seconds,
            "sub": subject,
        },
        private_key,
        algorithm="ES256",
    )
    return f"vapid t={token}, k={public_key_b64.strip()}"


class WebPushSender:
    """Asynchronous W3C Web Push dispatcher over httpx."""

    def __init__(self, *, private_key_b64: str, public_key_b64: str, subject: str) -> None:
        self.private_key_b64 = private_key_b64.strip()
        self.public_key_b64 = public_key_b64.strip()
        self.subject = subject.strip()

    async def send_to_subscription(
        self,
        subscription: PushSubscription,
        payload: PushPayload,
    ) -> PushDeliveryOutcome:
        try:
            endpoint = validate_push_endpoint(subscription.endpoint)
            encrypted = encrypt_web_push_payload(
                payload.to_bytes(),
                p256dh_b64=subscription.p256dh,
                auth_b64=subscription.auth,
            )
            authorization = build_vapid_authorization(
                endpoint=endpoint,
                subject=self.subject,
                private_key_b64=self.private_key_b64,
                public_key_b64=self.public_key_b64,
            )
            headers = {
                "Authorization": authorization,
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                "TTL": "3600",
                "Urgency": "high",
            }
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
                response = await client.post(endpoint, content=encrypted, headers=headers)
            if response.status_code in (200, 201, 202):
                return "sent"
            if response.status_code in (404, 410):
                return "gone"
            logger.warning("Web Push delivery rejected with HTTP %s", response.status_code)
            return "failed"
        except Exception as exc:
            logger.warning("Web Push delivery failed (%s)", type(exc).__name__)
            return "failed"


def build_web_push_sender(app_settings: Settings = settings) -> WebPushSender | None:
    """Instantiate WebPushSender when VAPID keys and subject are configured."""
    private_key = app_settings.VAPID_PRIVATE_KEY.get_secret_value().strip()
    public_key = app_settings.VAPID_PUBLIC_KEY.strip()
    subject = app_settings.VAPID_SUBJECT.strip()
    if not (private_key and public_key and subject):
        return None
    return WebPushSender(
        private_key_b64=private_key,
        public_key_b64=public_key,
        subject=subject,
    )
