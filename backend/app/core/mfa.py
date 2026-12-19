import base64
import hashlib
import hmac
import secrets
import struct
import time
from typing import Optional
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

TOTP_DIGITS = 6
TOTP_PERIOD_SECONDS = 30
TOTP_ALLOWED_DRIFT_STEPS = 1
RECOVERY_CODE_COUNT = 8
_RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _derive_fernet_key() -> bytes:
    """
    Derives a 32-byte urlsafe base64 Fernet key from dedicated MFA_ENCRYPTION_KEY
    if configured, or deterministically from SECRET_KEY otherwise.
    """
    source = (getattr(settings, "MFA_ENCRYPTION_KEY", None) or "").strip()
    if not source:
        source = f"assignflow-mfa-v1:{settings.SECRET_KEY}"
    digest = hashlib.sha256(source.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def _get_fernet() -> Fernet:
    return Fernet(_derive_fernet_key())


def generate_totp_secret() -> str:
    """Generates a 160-bit Base32 TOTP secret without padding (RFC 4648 / RFC 6238)."""
    raw = secrets.token_bytes(20)
    return base64.b32encode(raw).decode("ascii").rstrip("=")


def encrypt_totp_secret(secret_b32: str) -> str:
    """Encrypts a Base32 TOTP secret using authenticated Fernet encryption."""
    return _get_fernet().encrypt(secret_b32.encode("utf-8")).decode("ascii")


def decrypt_totp_secret(ciphertext: str) -> Optional[str]:
    """Decrypts an encrypted TOTP secret; returns None if tampered or invalid."""
    try:
        return _get_fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, TypeError):
        return None


def build_otpauth_uri(secret_b32: str, email: str, issuer: str = "AssignFlow") -> str:
    """Builds a standard otpauth:// URI consumable by authenticator apps."""
    label = quote(f"{issuer}:{email}", safe=":@")
    return (
        f"otpauth://totp/{label}"
        f"?secret={quote(secret_b32)}&issuer={quote(issuer)}&algorithm=SHA1&digits={TOTP_DIGITS}&period={TOTP_PERIOD_SECONDS}"
    )


def _decode_b32_secret(secret_b32: str) -> bytes:
    clean = secret_b32.strip().replace(" ", "").upper()
    padding = "=" * ((8 - (len(clean) % 8)) % 8)
    return base64.b32decode(clean + padding, casefold=True)


def generate_totp_code(secret_b32: str, *, for_time: Optional[float] = None) -> str:
    """Generates a 6-digit RFC 6238 TOTP code (HMAC-SHA1, 30s step)."""
    key = _decode_b32_secret(secret_b32)
    counter = int((time.time() if for_time is None else for_time) // TOTP_PERIOD_SECONDS)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % (10**TOTP_DIGITS)
    return f"{code_int:0{TOTP_DIGITS}d}"


def verify_totp_code(
    secret_b32: str,
    code: str,
    *,
    for_time: Optional[float] = None,
    last_verified_step: Optional[int] = None,
    drift_steps: int = TOTP_ALLOWED_DRIFT_STEPS,
) -> Optional[int]:
    """
    Verifies a 6-digit TOTP code in constant time within +-drift_steps windows.
    Rejects replayed codes whose step <= last_verified_step.
    Returns the matched integer time-step on success, or None on failure.
    """
    normalized = (code or "").strip().replace(" ", "")
    if len(normalized) != TOTP_DIGITS or not normalized.isdigit():
        return None
    now_step = int((time.time() if for_time is None else for_time) // TOTP_PERIOD_SECONDS)
    key = _decode_b32_secret(secret_b32)
    for delta in range(-drift_steps, drift_steps + 1):
        step = now_step + delta
        if step < 0:
            continue
        if last_verified_step is not None and step <= last_verified_step:
            continue
        msg = struct.pack(">Q", step)
        digest = hmac.new(key, msg, hashlib.sha1).digest()
        offset = digest[-1] & 0x0F
        code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % (10**TOTP_DIGITS)
        expected = f"{code_int:0{TOTP_DIGITS}d}"
        if hmac.compare_digest(expected, normalized):
            return step
    return None


def generate_recovery_codes(count: int = RECOVERY_CODE_COUNT) -> list[str]:
    """Generates human-readable single-use recovery codes (e.g. 'ABCD-EFGH-23')."""
    codes: list[str] = []
    for _ in range(count):
        raw = "".join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(10))
        codes.append(f"{raw[:5]}-{raw[5:]}")
    return codes


def normalize_recovery_code(code: str) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())


def hash_recovery_code(user_id: int, code: str) -> str:
    """Computes an HMAC-SHA256 digest of a normalized recovery code bound to user_id."""
    normalized = normalize_recovery_code(code)
    key = hashlib.sha256(f"assignflow-recovery-v1:{settings.SECRET_KEY}".encode("utf-8")).digest()
    msg = f"{user_id}:{normalized}".encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()
