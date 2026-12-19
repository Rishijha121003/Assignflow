from datetime import datetime, timedelta, timezone
import logging
from typing import Optional
from urllib.parse import urlencode

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.mfa import hash_recovery_code
from app.core.security import generate_opaque_token, hash_opaque_token, hash_rate_limit_key
from app.models.auth_security import (
    AuthToken,
    LoginAttempt,
    MFARecoveryCode,
    RevokedToken,
    SecurityAuditLog,
    UserMFASetting,
    VerifiedStudentRecord,
)
from app.models.institution import AcademicUnit, AdminUnitScope, Institution

logger = logging.getLogger("assignflow.security_audit")


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes (e.g. from SQLite) to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_client_ip(request) -> str:
    """
    Returns client IP address. Uses request.client.host directly (do not blindly trust
    spoofable X-Forwarded-For unless running behind a verified proxy stripping header).
    """
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def is_rate_limited(
    db: Session,
    *,
    namespace: str,
    identifier: str,
    max_attempts: int,
    window_minutes: int,
) -> tuple[bool, int]:
    """
    Checks a DB-backed sliding window counter. Returns (limited, retry_after_seconds).
    """
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=window_minutes)
    key = hash_rate_limit_key(namespace, identifier)

    # Prune expired rows for this key so queries stay fast
    db.query(LoginAttempt).filter(
        LoginAttempt.attempt_key == key,
        LoginAttempt.failed_at < cutoff,
    ).delete(synchronize_session=False)

    rows = (
        db.query(LoginAttempt.failed_at)
        .filter(LoginAttempt.attempt_key == key, LoginAttempt.failed_at >= cutoff)
        .order_by(LoginAttempt.failed_at.asc())
        .all()
    )
    if len(rows) >= max_attempts:
        oldest = ensure_utc(rows[0][0])
        retry_after = max(1, int((oldest + timedelta(minutes=window_minutes) - now).total_seconds()))
        db.commit()
        return True, retry_after
    return False, 0


def record_failed_attempt(db: Session, *, namespace: str, identifier: str) -> None:
    """Records a failed authentication or token attempt in the DB-backed sliding window."""
    key = hash_rate_limit_key(namespace, identifier)
    db.add(LoginAttempt(attempt_key=key, failed_at=datetime.now(timezone.utc)))
    db.commit()


def clear_attempts(db: Session, *, namespace: str, identifier: str) -> None:
    """Clears recorded failed attempts for an identifier after a valid login."""
    key = hash_rate_limit_key(namespace, identifier)
    db.query(LoginAttempt).filter(LoginAttempt.attempt_key == key).delete(synchronize_session=False)
    db.commit()


def purge_expired_revoked_tokens(db: Session) -> None:
    """Opportunistically drops already-expired revoked JTI entries."""
    now = datetime.now(timezone.utc)
    db.query(RevokedToken).filter(RevokedToken.expires_at < now).delete(synchronize_session=False)


def revoke_jwt_payload(db: Session, payload: dict, user_id: Optional[int] = None) -> None:
    """Persists a JWT's jti into revoked_tokens so it is immediately rejected."""
    jti = payload.get("jti")
    exp = payload.get("exp")
    if not jti or not isinstance(jti, str):
        return
    if db.query(RevokedToken).filter(RevokedToken.jti == jti).first() is not None:
        return
    if isinstance(exp, (int, float)):
        expires_at = datetime.fromtimestamp(exp, tz=timezone.utc)
    else:
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    purge_expired_revoked_tokens(db)
    db.add(RevokedToken(jti=jti, user_id=user_id, expires_at=expires_at))
    db.commit()


def is_jti_revoked(db: Session, jti: Optional[str]) -> bool:
    """Returns True if the given JWT ID has been explicitly revoked."""
    if not jti or not isinstance(jti, str):
        return False
    return db.query(RevokedToken.id).filter(RevokedToken.jti == jti).first() is not None


def invalidate_user_tokens(db: Session, user_id: int, purpose: str) -> None:
    """Marks all unused tokens for (user_id, purpose) as consumed/invalidated."""
    now = datetime.now(timezone.utc)
    db.query(AuthToken).filter(
        AuthToken.user_id == user_id,
        AuthToken.purpose == purpose,
        AuthToken.used_at.is_(None),
    ).update({"used_at": now}, synchronize_session=False)


def create_auth_token(
    db: Session,
    *,
    user_id: int,
    purpose: str,
    expires_delta: timedelta,
    created_by_id: Optional[int] = None,
    target_email: Optional[str] = None,
    institution_id: Optional[int] = None,
    academic_unit_id: Optional[int] = None,
) -> tuple[str, AuthToken]:
    """
    Issues a single-use, expiring opaque token, persisting only its SHA-256 hash.
    Invalidates any prior unused tokens for the same user and purpose.
    """
    invalidate_user_tokens(db, user_id, purpose)
    raw_token = generate_opaque_token()
    token_row = AuthToken(
        user_id=user_id,
        token_hash=hash_opaque_token(raw_token),
        purpose=purpose,
        target_email=target_email.strip().lower() if target_email else None,
        institution_id=institution_id,
        academic_unit_id=academic_unit_id,
        expires_at=datetime.now(timezone.utc) + expires_delta,
        used_at=None,
        created_by_id=created_by_id,
    )
    db.add(token_row)
    db.flush()
    return raw_token, token_row


def get_latest_invitation_token(db: Session, user_id: int) -> Optional[AuthToken]:
    """Returns the most recent invitation AuthToken record for user_id, if any."""
    return (
        db.query(AuthToken)
        .filter(
            AuthToken.user_id == user_id,
            AuthToken.purpose == "invitation",
        )
        .order_by(AuthToken.created_at.desc(), AuthToken.id.desc())
        .first()
    )


def get_auth_token_by_raw(db: Session, raw_token: str, purpose: str) -> Optional[AuthToken]:
    """Looks up an AuthToken row by SHA-256 hash without checking expiry/used status."""
    cleaned = (raw_token or "").strip()
    if len(cleaned) < 16:
        return None
    token_hash = hash_opaque_token(cleaned)
    return (
        db.query(AuthToken)
        .filter(AuthToken.token_hash == token_hash, AuthToken.purpose == purpose)
        .first()
    )


def get_valid_auth_token_readonly(
    db: Session,
    raw_token: str,
    purpose: str,
) -> Optional[AuthToken]:
    """Checks whether a token exists, matches purpose, is unused, and has not expired."""
    cleaned = (raw_token or "").strip()
    if len(cleaned) < 16:
        return None
    token_hash = hash_opaque_token(cleaned)
    row = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == token_hash,
            AuthToken.purpose == purpose,
        )
        .first()
    )
    if not row or row.used_at is not None:
        return None
    if ensure_utc(row.expires_at) <= datetime.now(timezone.utc):
        return None
    return row


def consume_auth_token_atomic(
    db: Session,
    raw_token: str,
    purpose: str,
) -> Optional[AuthToken]:
    """
    Atomically marks a valid single-use token as used. Returns the AuthToken row if
    this call succeeded in consuming it, or None if invalid, expired, or already used.
    """
    cleaned = (raw_token or "").strip()
    if len(cleaned) < 16:
        return None
    now = datetime.now(timezone.utc)
    token_hash = hash_opaque_token(cleaned)
    updated = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == token_hash,
            AuthToken.purpose == purpose,
            AuthToken.used_at.is_(None),
            AuthToken.expires_at > now,
        )
        .update({"used_at": now}, synchronize_session=False)
    )
    if updated != 1:
        return None
    row = (
        db.query(AuthToken)
        .filter(AuthToken.token_hash == token_hash, AuthToken.purpose == purpose)
        .first()
    )
    return row


def build_auth_action_url(path: str, raw_token: str) -> str:
    """Builds a frontend action URL for activation or password reset links."""
    base = settings.frontend_base_url_effective
    normalized_path = path if path.startswith("/") else f"/{path}"
    query = urlencode({"token": raw_token})
    return f"{base}{normalized_path}?{query}"


def is_institution_configured(db: Session) -> bool:
    return db.query(Institution.id).first() is not None


def is_teacher_self_registration_allowed(db: Session) -> bool:
    """
    Public Teacher self-registration is permanently disabled.
    Teachers must be provisioned by a scoped Admin and activated via single-use invitation link.
    """
    return False


def is_student_verification_required(db: Session) -> bool:
    """
    Student roster verification policy:
    - Explicit REQUIRE_VERIFIED_STUDENT_REGISTRATION env setting always wins.
    - Otherwise enabled whenever verified_student_records contains entries, or in
      production/staging when an Institution has been bootstrapped.
    """
    if settings.REQUIRE_VERIFIED_STUDENT_REGISTRATION is not None:
        return bool(settings.REQUIRE_VERIFIED_STUDENT_REGISTRATION)
    if db.query(VerifiedStudentRecord.id).first() is not None:
        return True
    if settings.ENVIRONMENT.lower() in ("production", "staging") and is_institution_configured(db):
        return True
    return False


def is_mfa_enabled_for_user(db: Session, user_id: int) -> bool:
    row = (
        db.query(UserMFASetting.is_enabled)
        .filter(UserMFASetting.user_id == user_id)
        .first()
    )
    return bool(row and row[0])


def consume_recovery_code_atomic(db: Session, user_id: int, raw_code: str) -> bool:
    """
    Atomically consumes a single-use MFA recovery code belonging to user_id.
    Returns True if matched and marked used, False otherwise.
    """
    code_hash = hash_recovery_code(user_id, raw_code)
    now = datetime.now(timezone.utc)
    updated = (
        db.query(MFARecoveryCode)
        .filter(
            MFARecoveryCode.user_id == user_id,
            MFARecoveryCode.code_hash == code_hash,
            MFARecoveryCode.used_at.is_(None),
        )
        .update({"used_at": now}, synchronize_session=False)
    )
    return updated == 1


def resolve_user_institution_scope(db: Session, user_id: Optional[int]) -> tuple[Optional[int], Optional[int]]:
    """Best-effort resolution of (institution_id, academic_unit_id) for audit events."""
    if user_id is None:
        inst = db.query(Institution.id).order_by(Institution.id.asc()).first()
        return (inst[0] if inst else None), None
    scope = (
        db.query(AcademicUnit.institution_id, AcademicUnit.id)
        .join(AdminUnitScope, AdminUnitScope.academic_unit_id == AcademicUnit.id)
        .filter(AdminUnitScope.admin_user_id == user_id)
        .order_by(AcademicUnit.id.asc())
        .first()
    )
    if scope:
        return scope[0], scope[1]
    inst = db.query(Institution.id).order_by(Institution.id.asc()).first()
    return (inst[0] if inst else None), None


def record_security_event(
    db: Session,
    *,
    event_type: str,
    outcome: str,
    request=None,
    actor_user_id: Optional[int] = None,
    target_user_id: Optional[int] = None,
    institution_id: Optional[int] = None,
    academic_unit_id: Optional[int] = None,
    detail: Optional[str] = None,
    commit: bool = True,
) -> None:
    """
    Appends a structured, sanitized event to assignflow.security_audit_logs.
    Never pass passwords, raw tokens, MFA secrets, or recovery codes in detail.
    """
    try:
        safe_outcome = outcome if outcome in ("success", "failure", "denied") else "failure"
        ip_addr = None
        ua = None
        if request is not None:
            ip_addr = get_client_ip(request)[:64]
            raw_ua = request.headers.get("User-Agent") or ""
            ua = raw_ua.strip()[:255] or None

        resolved_inst_id = institution_id
        resolved_unit_id = academic_unit_id
        if resolved_inst_id is None and resolved_unit_id is not None:
            unit_inst = (
                db.query(AcademicUnit.institution_id)
                .filter(AcademicUnit.id == resolved_unit_id)
                .first()
            )
            resolved_inst_id = unit_inst[0] if unit_inst else None
        if resolved_inst_id is None:
            resolved_inst_id, inferred_unit = resolve_user_institution_scope(
                db, target_user_id or actor_user_id
            )
            if resolved_unit_id is None:
                resolved_unit_id = inferred_unit

        safe_detail = detail.strip()[:255] if detail and detail.strip() else None

        db.add(
            SecurityAuditLog(
                event_type=event_type[:64],
                outcome=safe_outcome,
                actor_user_id=actor_user_id,
                target_user_id=target_user_id,
                institution_id=resolved_inst_id,
                academic_unit_id=resolved_unit_id,
                ip_address=ip_addr,
                user_agent=ua,
                detail=safe_detail,
            )
        )
        if commit:
            db.commit()
    except Exception:
        logger.warning("Failed to record security audit event %s", event_type)
        if commit:
            try:
                db.rollback()
            except Exception:
                pass
