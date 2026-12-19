from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from typing import Any, Dict, Optional
import uuid

import bcrypt
import jwt

from app.core.config import settings

# Precomputed dummy hash used to equalize password verification timing for unknown emails.
_DUMMY_HASH = bcrypt.hashpw(b"assignflow-timing-equalizer-not-a-real-password", bcrypt.gensalt(rounds=12)).decode("utf-8")


def normalize_email(email: str) -> str:
    """Canonical lowercase, whitespace-trimmed email representation."""
    return email.strip().lower()


def hash_password(password: str) -> str:
    """
    Hashes a plaintext password using bcrypt with configured work factor (default 12).
    Note: argon2-cffi is not installed in this environment; bcrypt is the active hasher.
    """
    pwd_bytes = password.encode("utf-8")
    rounds = max(10, min(14, int(settings.BCRYPT_ROUNDS)))
    salt = bcrypt.gensalt(rounds=rounds)
    return bcrypt.hashpw(pwd_bytes, salt).decode("utf-8")


def needs_rehash(hashed_password: str) -> bool:
    """Returns True if a stored bcrypt hash uses a weaker cost factor than configured."""
    try:
        parts = hashed_password.split("$")
        if len(parts) < 4 or parts[1] not in ("2a", "2b", "2y"):
            return True
        cost = int(parts[2])
        target = max(10, min(14, int(settings.BCRYPT_ROUNDS)))
        return cost < target
    except Exception:
        return True


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """
    Verifies a plaintext password against the stored bcrypt hash.
    """
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def verify_dummy_password(plain_password: str) -> None:
    """Runs a constant-cost bcrypt check when an account is absent to reduce timing leaks."""
    try:
        bcrypt.checkpw(plain_password.encode("utf-8"), _DUMMY_HASH.encode("utf-8"))
    except Exception:
        pass


def generate_opaque_token() -> str:
    """Generates a cryptographically secure URL-safe random token for invitations/resets."""
    return secrets.token_urlsafe(32)


def hash_opaque_token(raw_token: str) -> str:
    """Returns the SHA-256 hex digest of an opaque token for safe DB storage."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_rate_limit_key(namespace: str, identifier: str) -> str:
    """Produces a fixed-length SHA-256 rate-limit key without storing raw emails/IPs."""
    digest = hashlib.sha256(identifier.strip().lower().encode("utf-8")).hexdigest()
    return f"{namespace}:{digest}"


def create_access_token(
    data: Dict[str, Any],
    expires_delta: Optional[timedelta] = None,
    *,
    token_version: int = 0,
    jti: Optional[str] = None,
) -> str:
    """
    Creates a cryptographically signed JWT access token with unique jti, token version,
    and explicit 'access' token type claim.
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode.update(
        {
            "iat": now,
            "exp": expire,
            "jti": jti or uuid.uuid4().hex,
            "ver": int(token_version),
            "typ": "access",
        }
    )
    return jwt.encode(
        to_encode,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """
    Decodes and validates a JWT access token strictly enforcing the configured algorithm
    and rejecting non-access token types.
    Returns payload dictionary if valid, None if expired or invalid.
    """
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
        token_type = payload.get("typ")
        if token_type is not None and token_type != "access":
            return None
        return payload
    except (jwt.PyJWTError, Exception):
        return None
