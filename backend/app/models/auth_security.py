from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer, String, Text, func

from app.db.session import Base


class AuthToken(Base):
    """
    Single-use, expiring, hashed opaque tokens for account invitations, password resets,
    and Admin MFA login challenges. Plaintext tokens are never persisted in the database.
    """

    __tablename__ = "auth_tokens"
    __table_args__ = (
        CheckConstraint(
            "purpose IN ('invitation', 'password_reset', 'mfa_challenge')",
            name="chk_auth_tokens_purpose",
        ),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash = Column(String(64), unique=True, index=True, nullable=False)
    purpose = Column(String(30), nullable=False, index=True)  # 'invitation' | 'password_reset' | 'mfa_challenge'
    target_email = Column(String(255), nullable=True, index=True)
    institution_id = Column(
        Integer,
        ForeignKey("assignflow.institutions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    academic_unit_id = Column(
        Integer,
        ForeignKey("assignflow.academic_units.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_by_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class RevokedToken(Base):
    """
    Per-session JWT revocation list (keyed by jti) to immediately invalidate logged-out
    Bearer tokens and copied cookies before their natural exp timestamp.
    """

    __tablename__ = "revoked_tokens"
    __table_args__ = {"schema": "assignflow"}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    jti = Column(String(64), unique=True, index=True, nullable=False)
    user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class LoginAttempt(Base):
    """
    Database-backed sliding-window failed attempt tracker for login and sensitive auth routes.
    Stores SHA-256 keyed identifiers so brute-force limits work across multiple workers.
    """

    __tablename__ = "login_attempts"
    __table_args__ = {"schema": "assignflow"}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    attempt_key = Column(String(128), index=True, nullable=False)
    failed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)


class VerifiedStudentRecord(Base):
    """
    Trusted institutional student roster record managed by scoped Admins.
    When verified student registration is active, self-registering students must match
    a pending record (email and optional roll number) in this table.
    """

    __tablename__ = "verified_student_records"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'registered', 'revoked')",
            name="chk_verified_student_status",
        ),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    roll_number = Column(String(64), nullable=True, index=True)
    full_name = Column(String(150), nullable=True)
    academic_unit_id = Column(
        Integer,
        ForeignKey("assignflow.academic_units.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    class_id = Column(
        Integer,
        ForeignKey("assignflow.classes.id", ondelete="SET NULL"),
        nullable=True,
    )
    status = Column(
        String(30),
        nullable=False,
        default="pending",
        server_default="pending",
    )
    registered_user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_by_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class UserMFASetting(Base):
    """
    Stores encrypted TOTP configuration for Admin accounts.
    Plaintext MFA secrets are never stored in the database.
    """

    __tablename__ = "user_mfa_settings"
    __table_args__ = {"schema": "assignflow"}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    secret_encrypted = Column(Text, nullable=False)
    is_enabled = Column(Boolean, nullable=False, default=False, server_default="false")
    enrolled_at = Column(DateTime(timezone=True), nullable=True)
    last_verified_step = Column(Integer, nullable=True)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class MFARecoveryCode(Base):
    """
    Single-use hashed recovery codes for Admin MFA fallback.
    Plaintext codes are returned once at enrollment/regeneration and never stored.
    """

    __tablename__ = "mfa_recovery_codes"
    __table_args__ = {"schema": "assignflow"}

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    code_hash = Column(String(64), nullable=False, index=True)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class SecurityAuditLog(Base):
    """
    Append-only structured security audit trail for authentication, invitation, MFA,
    account lifecycle, and authorization events. Never stores passwords, raw tokens,
    MFA secrets, or recovery codes.
    """

    __tablename__ = "security_audit_logs"
    __table_args__ = (
        CheckConstraint(
            "outcome IN ('success', 'failure', 'denied')",
            name="chk_security_audit_outcome",
        ),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    event_type = Column(String(64), nullable=False, index=True)
    outcome = Column(String(20), nullable=False, index=True)  # 'success' | 'failure' | 'denied'
    actor_user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    target_user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    institution_id = Column(
        Integer,
        ForeignKey("assignflow.institutions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    academic_unit_id = Column(
        Integer,
        ForeignKey("assignflow.academic_units.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(255), nullable=True)
    detail = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
