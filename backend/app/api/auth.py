from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.core.auth import (
    extract_token_from_request,
    get_current_user,
    require_admin,
    verify_cookie_csrf,
)
from app.core.config import settings
from app.core.mfa import (
    RECOVERY_CODE_COUNT,
    build_otpauth_uri,
    decrypt_totp_secret,
    encrypt_totp_secret,
    generate_recovery_codes,
    generate_totp_secret,
    hash_recovery_code,
    verify_totp_code,
)
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    needs_rehash,
    normalize_email,
    verify_dummy_password,
    verify_password,
)
from app.db.session import get_db
from app.models.auth_security import MFARecoveryCode, UserMFASetting, VerifiedStudentRecord
from app.models.classroom import Class, ClassEnrollment
from app.models.user import User
from app.schemas.user import (
    ActivateAccountRequest,
    AuthConfigResponse,
    AuthMessageResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    MFADisableRequest,
    MFAEnrollConfirmRequest,
    MFAEnrollConfirmResponse,
    MFAEnrollStartRequest,
    MFAEnrollStartResponse,
    MFARecoveryRegenerateRequest,
    MFAStatusResponse,
    MFAVerifyLoginRequest,
    ResetPasswordRequest,
    TokenResponse,
    TokenValidationResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.services.auth_security_service import (
    build_auth_action_url,
    clear_attempts,
    consume_auth_token_atomic,
    consume_recovery_code_atomic,
    create_auth_token,
    get_auth_token_by_raw,
    get_client_ip,
    get_valid_auth_token_readonly,
    invalidate_user_tokens,
    is_institution_configured,
    is_mfa_enabled_for_user,
    is_rate_limited,
    is_student_verification_required,
    is_teacher_self_registration_allowed,
    record_failed_attempt,
    record_security_event,
    revoke_jwt_payload,
)
from app.services.notification_service import send_email_safe

router = APIRouter(prefix="/auth", tags=["auth"])


def set_auth_cookie(response: Response, token: str) -> None:
    """
    Sets a secure, HttpOnly session cookie containing the JWT token.
    Protects against XSS token exfiltration while permitting browser authentication.
    """
    max_age_seconds = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    is_secure = settings.cookie_secure_effective
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=is_secure,
        samesite="lax",
        max_age=max_age_seconds,
        path="/",
    )


def _serialize_user(db: Session, user: User) -> UserResponse:
    mfa_enabled = is_mfa_enabled_for_user(db, user.id) if user.role == "admin" else False
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        account_status=getattr(user, "account_status", "active") or "active",
        mfa_enabled=mfa_enabled,
        created_at=user.created_at,
    )


def _issue_session(db: Session, response: Response, user: User) -> TokenResponse:
    token = create_access_token(
        {
            "sub": str(user.id),
            "email": user.email,
            "role": user.role,
        },
        token_version=int(getattr(user, "token_version", 0) or 0),
    )
    set_auth_cookie(response, token)
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=_serialize_user(db, user),
        mfa_required=False,
    )


def _raise_rate_limited(retry_after: int, detail: str) -> None:
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=detail,
        headers={"Retry-After": str(retry_after)},
    )


def _replace_recovery_codes(db: Session, user_id: int) -> list[str]:
    db.query(MFARecoveryCode).filter(MFARecoveryCode.user_id == user_id).delete(synchronize_session=False)
    plain_codes = generate_recovery_codes(RECOVERY_CODE_COUNT)
    for code in plain_codes:
        db.add(
            MFARecoveryCode(
                user_id=user_id,
                code_hash=hash_recovery_code(user_id, code),
                used_at=None,
            )
        )
    return plain_codes


@router.get(
    "/config",
    response_model=AuthConfigResponse,
    summary="Return non-sensitive authentication capability flags for the UI",
)
def get_auth_config(db: Session = Depends(get_db)):
    return AuthConfigResponse(
        institutional_mode=is_institution_configured(db),
        teacher_self_registration_enabled=is_teacher_self_registration_allowed(db),
        student_verification_required=is_student_verification_required(db),
        smtp_configured=settings.smtp_configured,
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new student account",
)
def register(
    payload: UserRegister,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Creates a new Student account with hashed password and returns an auth session.
    Public Teacher and Admin registration are strictly forbidden; Teachers must be
    invited by an institution administrator and activate via /api/auth/activate.
    """
    verify_cookie_csrf(request)

    if payload.role != "student":
        record_security_event(
            db,
            event_type="student_registration_denied",
            outcome="denied",
            request=request,
            detail="Non-student role rejected on public registration",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Public registration is restricted to students only. Teachers must activate an administrator invitation.",
        )

    email_clean = normalize_email(payload.email)
    full_name_clean = payload.full_name.strip()
    if len(full_name_clean) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Full name must be at least 2 characters.",
        )

    roster_record = None
    if is_student_verification_required(db):
        roster_record = (
            db.query(VerifiedStudentRecord)
            .filter(
                VerifiedStudentRecord.email == email_clean,
                VerifiedStudentRecord.status == "pending",
            )
            .first()
        )
        if not roster_record:
            record_security_event(
                db,
                event_type="student_registration_denied",
                outcome="denied",
                request=request,
                detail="Student email not found on verified institutional roster",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your email is not on the verified institutional student roster. Contact your administrator.",
            )
        if roster_record.roll_number:
            provided_roll = (payload.roll_number or "").strip().lower()
            if not provided_roll or provided_roll != roster_record.roll_number.strip().lower():
                record_security_event(
                    db,
                    event_type="student_registration_denied",
                    outcome="denied",
                    request=request,
                    academic_unit_id=roster_record.academic_unit_id,
                    detail="Student roll number mismatch against verified roster",
                )
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Institutional roll number does not match your verified student record.",
                )

    existing = db.query(User).filter(User.email == email_clean).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists.",
        )

    new_user = User(
        email=email_clean,
        full_name=full_name_clean,
        hashed_password=hash_password(payload.password),
        role="student",
        is_active=True,
        account_status="active",
        token_version=0,
    )
    db.add(new_user)
    db.flush()

    unit_id = None
    if roster_record is not None:
        roster_record.status = "registered"
        roster_record.registered_user_id = new_user.id
        unit_id = roster_record.academic_unit_id
        if roster_record.class_id is not None:
            cls = db.query(Class).filter(Class.id == roster_record.class_id).first()
            if cls is not None:
                already_enrolled = (
                    db.query(ClassEnrollment)
                    .filter(
                        ClassEnrollment.class_id == cls.id,
                        ClassEnrollment.student_id == new_user.id,
                    )
                    .first()
                )
                if not already_enrolled:
                    db.add(ClassEnrollment(class_id=cls.id, student_id=new_user.id))

    record_security_event(
        db,
        event_type="student_registered",
        outcome="success",
        request=request,
        actor_user_id=new_user.id,
        target_user_id=new_user.id,
        academic_unit_id=unit_id,
        detail="Student account created",
        commit=False,
    )
    db.commit()
    db.refresh(new_user)
    return _issue_session(db, response, new_user)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate user and obtain session token (or Admin MFA challenge)",
)
def login(
    payload: UserLogin,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Authenticates user credentials with brute-force rate limiting and establishes
    an authenticated session. Role is always sourced from trusted database records.
    Admin accounts with MFA enrolled receive a single-use 5-minute MFA challenge
    instead of an access token or cookie.
    """
    verify_cookie_csrf(request)
    email_clean = normalize_email(payload.email)
    client_ip = get_client_ip(request)

    limited_email, retry_email = is_rate_limited(
        db,
        namespace="login_email",
        identifier=email_clean,
        max_attempts=settings.LOGIN_MAX_ATTEMPTS_PER_EMAIL,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_email:
        record_security_event(
            db,
            event_type="login_rate_limited",
            outcome="denied",
            request=request,
            detail="Email login rate limit exceeded",
        )
        _raise_rate_limited(
            retry_email,
            "Too many failed login attempts. Please wait before trying again.",
        )

    limited_ip, retry_ip = is_rate_limited(
        db,
        namespace="login_ip",
        identifier=client_ip,
        max_attempts=settings.LOGIN_MAX_ATTEMPTS_PER_IP,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_ip:
        record_security_event(
            db,
            event_type="login_rate_limited",
            outcome="denied",
            request=request,
            detail="IP login rate limit exceeded",
        )
        _raise_rate_limited(
            retry_ip,
            "Too many failed login attempts from this network. Please try again later.",
        )

    user = db.query(User).filter(User.email == email_clean).first()
    if not user:
        verify_dummy_password(payload.password)
        record_failed_attempt(db, namespace="login_email", identifier=email_clean)
        record_failed_attempt(db, namespace="login_ip", identifier=client_ip)
        record_security_event(
            db,
            event_type="login_failure",
            outcome="failure",
            request=request,
            detail="Invalid credentials",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(payload.password, user.hashed_password):
        record_failed_attempt(db, namespace="login_email", identifier=email_clean)
        record_failed_attempt(db, namespace="login_ip", identifier=client_ip)
        record_security_event(
            db,
            event_type="login_failure",
            outcome="failure",
            request=request,
            target_user_id=user.id,
            detail="Invalid credentials",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    account_status = getattr(user, "account_status", "active") or "active"
    if account_status in ("invited", "pending_activation"):
        record_security_event(
            db,
            event_type="login_denied_status",
            outcome="denied",
            request=request,
            target_user_id=user.id,
            detail=f"Login blocked for account_status={account_status}",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has not been activated yet. Please use your invitation link to set your password.",
        )

    if account_status == "suspended" or not user.is_active:
        record_security_event(
            db,
            event_type="login_denied_status",
            outcome="denied",
            request=request,
            target_user_id=user.id,
            detail="Login blocked for suspended/inactive account",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is suspended. Please contact your institution administrator.",
        )

    # Transparently upgrade legacy lower-cost bcrypt hashes on successful password verification
    if needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(payload.password)
        db.commit()
        db.refresh(user)

    # Require MFA challenge step for Admin accounts with TOTP MFA enrolled
    if user.role == "admin" and is_mfa_enabled_for_user(db, user.id):
        expires_seconds = int(settings.MFA_CHALLENGE_EXPIRE_MINUTES) * 60
        challenge_raw, _ = create_auth_token(
            db,
            user_id=user.id,
            purpose="mfa_challenge",
            expires_delta=timedelta(seconds=expires_seconds),
            target_email=user.email,
        )
        record_security_event(
            db,
            event_type="mfa_challenge_issued",
            outcome="success",
            request=request,
            actor_user_id=user.id,
            target_user_id=user.id,
            detail="Admin MFA challenge issued after password verification",
            commit=False,
        )
        db.commit()
        clear_attempts(db, namespace="login_email", identifier=email_clean)
        return TokenResponse(
            access_token=None,
            token_type="bearer",
            user=None,
            mfa_required=True,
            mfa_challenge_token=challenge_raw,
            mfa_expires_in_seconds=expires_seconds,
        )

    clear_attempts(db, namespace="login_email", identifier=email_clean)
    record_security_event(
        db,
        event_type="login_success",
        outcome="success",
        request=request,
        actor_user_id=user.id,
        target_user_id=user.id,
        detail=f"Password login succeeded (role={user.role})",
    )
    return _issue_session(db, response, user)


@router.post(
    "/mfa/verify-login",
    response_model=TokenResponse,
    summary="Complete Admin login MFA challenge with a TOTP or single-use recovery code",
)
def verify_mfa_login(
    payload: MFAVerifyLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    verify_cookie_csrf(request)
    client_ip = get_client_ip(request)
    token_id = payload.challenge_token.strip()

    limited_ip, retry_ip = is_rate_limited(
        db,
        namespace="mfa_login_ip",
        identifier=client_ip,
        max_attempts=20,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_ip:
        _raise_rate_limited(retry_ip, "Too many MFA verification attempts. Please try again later.")

    limited_tok, retry_tok = is_rate_limited(
        db,
        namespace="mfa_challenge",
        identifier=token_id,
        max_attempts=5,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_tok:
        _raise_rate_limited(retry_tok, "Too many MFA attempts for this sign-in challenge. Please sign in again.")

    challenge_row = get_valid_auth_token_readonly(db, token_id, "mfa_challenge")
    if not challenge_row:
        record_failed_attempt(db, namespace="mfa_login_ip", identifier=client_ip)
        record_failed_attempt(db, namespace="mfa_challenge", identifier=token_id)
        record_security_event(
            db,
            event_type="mfa_login_failure",
            outcome="failure",
            request=request,
            detail="Invalid or expired MFA challenge",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA challenge is invalid or expired. Please sign in again.",
        )

    user = db.query(User).filter(User.id == challenge_row.user_id).first()
    if (
        not user
        or user.role != "admin"
        or not user.is_active
        or (getattr(user, "account_status", "active") or "active") != "active"
    ):
        invalidate_user_tokens(db, challenge_row.user_id, "mfa_challenge")
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA challenge is no longer valid. Please sign in again.",
        )

    mfa = db.query(UserMFASetting).filter(UserMFASetting.user_id == user.id, UserMFASetting.is_enabled.is_(True)).first()
    if not mfa:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="MFA is not enabled on this account.",
        )

    secret = decrypt_totp_secret(mfa.secret_encrypted)
    used_recovery = False
    matched_step = None
    if secret:
        matched_step = verify_totp_code(
            secret,
            payload.code,
            last_verified_step=mfa.last_verified_step,
        )

    if matched_step is None:
        used_recovery = consume_recovery_code_atomic(db, user.id, payload.code)

    if matched_step is None and not used_recovery:
        db.rollback()
        record_failed_attempt(db, namespace="mfa_login_ip", identifier=client_ip)
        record_failed_attempt(db, namespace="mfa_challenge", identifier=token_id)
        record_security_event(
            db,
            event_type="mfa_login_failure",
            outcome="failure",
            request=request,
            actor_user_id=user.id,
            target_user_id=user.id,
            detail="Invalid TOTP or recovery code",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication code.",
        )

    consumed = consume_auth_token_atomic(db, token_id, "mfa_challenge")
    if not consumed:
        db.rollback()
        record_security_event(
            db,
            event_type="mfa_login_failure",
            outcome="failure",
            request=request,
            actor_user_id=user.id,
            target_user_id=user.id,
            detail="MFA challenge already consumed",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA challenge has already been used. Please sign in again.",
        )

    if matched_step is not None:
        mfa.last_verified_step = matched_step

    record_security_event(
        db,
        event_type="mfa_recovery_used" if used_recovery else "mfa_login_success",
        outcome="success",
        request=request,
        actor_user_id=user.id,
        target_user_id=user.id,
        detail="Admin MFA verified via recovery code" if used_recovery else "Admin MFA verified via TOTP",
        commit=False,
    )
    db.commit()
    clear_attempts(db, namespace="mfa_challenge", identifier=token_id)
    return _issue_session(db, response, user)


@router.get(
    "/mfa/status",
    response_model=MFAStatusResponse,
    summary="Get MFA enrollment status for the authenticated Admin",
)
def get_mfa_status(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    mfa = db.query(UserMFASetting).filter(UserMFASetting.user_id == admin.id).first()
    remaining = (
        db.query(MFARecoveryCode.id)
        .filter(MFARecoveryCode.user_id == admin.id, MFARecoveryCode.used_at.is_(None))
        .count()
    )
    return MFAStatusResponse(
        enabled=bool(mfa and mfa.is_enabled),
        enrolled_at=mfa.enrolled_at if (mfa and mfa.is_enabled) else None,
        recovery_codes_remaining=remaining if (mfa and mfa.is_enabled) else 0,
    )


@router.post(
    "/mfa/enroll/start",
    response_model=MFAEnrollStartResponse,
    summary="Begin Admin TOTP MFA enrollment (requires current password)",
)
def start_mfa_enrollment(
    payload: MFAEnrollStartRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    limited, retry = is_rate_limited(
        db,
        namespace="mfa_enroll_start",
        identifier=str(admin.id),
        max_attempts=10,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited:
        _raise_rate_limited(retry, "Too many MFA setup attempts. Please wait before trying again.")
    record_failed_attempt(db, namespace="mfa_enroll_start", identifier=str(admin.id))

    if not verify_password(payload.current_password, admin.hashed_password):
        record_security_event(
            db,
            event_type="mfa_login_failure",
            outcome="failure",
            request=request,
            actor_user_id=admin.id,
            target_user_id=admin.id,
            detail="MFA enrollment rejected: incorrect password",
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    existing = db.query(UserMFASetting).filter(UserMFASetting.user_id == admin.id).first()
    if existing and existing.is_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="MFA is already enabled on this account.",
        )

    secret = generate_totp_secret()
    encrypted = encrypt_totp_secret(secret)
    if existing:
        existing.secret_encrypted = encrypted
        existing.is_enabled = False
        existing.enrolled_at = None
        existing.last_verified_step = None
    else:
        db.add(
            UserMFASetting(
                user_id=admin.id,
                secret_encrypted=encrypted,
                is_enabled=False,
                enrolled_at=None,
                last_verified_step=None,
            )
        )
    db.commit()

    return MFAEnrollStartResponse(
        secret=secret,
        otpauth_uri=build_otpauth_uri(secret, admin.email),
        issuer="AssignFlow",
    )


@router.post(
    "/mfa/enroll/confirm",
    response_model=MFAEnrollConfirmResponse,
    summary="Confirm Admin TOTP MFA enrollment and issue single-use recovery codes",
)
def confirm_mfa_enrollment(
    payload: MFAEnrollConfirmRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    limited, retry = is_rate_limited(
        db,
        namespace="mfa_enroll_confirm",
        identifier=str(admin.id),
        max_attempts=10,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited:
        _raise_rate_limited(retry, "Too many MFA verification attempts. Please try again later.")

    mfa = db.query(UserMFASetting).filter(UserMFASetting.user_id == admin.id).first()
    if not mfa:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Start MFA enrollment before confirming a code.",
        )
    if mfa.is_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="MFA is already enabled on this account.",
        )

    secret = decrypt_totp_secret(mfa.secret_encrypted)
    matched_step = verify_totp_code(secret, payload.code) if secret else None
    if matched_step is None:
        record_failed_attempt(db, namespace="mfa_enroll_confirm", identifier=str(admin.id))
        record_security_event(
            db,
            event_type="mfa_login_failure",
            outcome="failure",
            request=request,
            actor_user_id=admin.id,
            target_user_id=admin.id,
            detail="MFA enrollment confirmation failed: invalid TOTP code",
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification code.")

    mfa.is_enabled = True
    mfa.enrolled_at = datetime.now(timezone.utc)
    mfa.last_verified_step = matched_step
    plain_codes = _replace_recovery_codes(db, admin.id)
    record_security_event(
        db,
        event_type="mfa_enrolled",
        outcome="success",
        request=request,
        actor_user_id=admin.id,
        target_user_id=admin.id,
        detail="Admin TOTP MFA enabled",
        commit=False,
    )
    db.commit()
    clear_attempts(db, namespace="mfa_enroll_confirm", identifier=str(admin.id))
    return MFAEnrollConfirmResponse(
        message="MFA enabled. Store these single-use recovery codes securely; they will not be shown again.",
        recovery_codes=plain_codes,
    )


@router.post(
    "/mfa/recovery-codes/regenerate",
    response_model=MFAEnrollConfirmResponse,
    summary="Regenerate single-use MFA recovery codes (requires password + TOTP code)",
)
def regenerate_mfa_recovery_codes(
    payload: MFARecoveryRegenerateRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    limited, retry = is_rate_limited(
        db,
        namespace="mfa_regen",
        identifier=str(admin.id),
        max_attempts=5,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited:
        _raise_rate_limited(retry, "Too many recovery code requests. Please try again later.")

    mfa = db.query(UserMFASetting).filter(UserMFASetting.user_id == admin.id, UserMFASetting.is_enabled.is_(True)).first()
    if not mfa:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MFA is not enabled on this account.")

    if not verify_password(payload.current_password, admin.hashed_password):
        record_failed_attempt(db, namespace="mfa_regen", identifier=str(admin.id))
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    secret = decrypt_totp_secret(mfa.secret_encrypted)
    matched_step = verify_totp_code(secret, payload.code, last_verified_step=mfa.last_verified_step) if secret else None
    if matched_step is None:
        record_failed_attempt(db, namespace="mfa_regen", identifier=str(admin.id))
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification code.")

    mfa.last_verified_step = matched_step
    plain_codes = _replace_recovery_codes(db, admin.id)
    record_security_event(
        db,
        event_type="mfa_recovery_regenerated",
        outcome="success",
        request=request,
        actor_user_id=admin.id,
        target_user_id=admin.id,
        detail="Admin MFA recovery codes regenerated",
        commit=False,
    )
    db.commit()
    return MFAEnrollConfirmResponse(
        message="Recovery codes regenerated. Old codes are now invalid.",
        recovery_codes=plain_codes,
    )


@router.post(
    "/mfa/disable",
    response_model=TokenResponse,
    summary="Disable Admin MFA (requires password + valid TOTP or recovery code)",
)
def disable_mfa(
    payload: MFADisableRequest,
    request: Request,
    response: Response,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    limited, retry = is_rate_limited(
        db,
        namespace="mfa_disable",
        identifier=str(admin.id),
        max_attempts=5,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited:
        _raise_rate_limited(retry, "Too many MFA disable attempts. Please try again later.")

    mfa = db.query(UserMFASetting).filter(UserMFASetting.user_id == admin.id, UserMFASetting.is_enabled.is_(True)).first()
    if not mfa:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="MFA is not enabled on this account.")

    if not verify_password(payload.current_password, admin.hashed_password):
        record_failed_attempt(db, namespace="mfa_disable", identifier=str(admin.id))
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    secret = decrypt_totp_secret(mfa.secret_encrypted)
    matched_step = verify_totp_code(secret, payload.code, last_verified_step=mfa.last_verified_step) if secret else None
    used_recovery = False
    if matched_step is None:
        used_recovery = consume_recovery_code_atomic(db, admin.id, payload.code)
    if matched_step is None and not used_recovery:
        db.rollback()
        record_failed_attempt(db, namespace="mfa_disable", identifier=str(admin.id))
        record_security_event(
            db,
            event_type="mfa_login_failure",
            outcome="failure",
            request=request,
            actor_user_id=admin.id,
            target_user_id=admin.id,
            detail="MFA disable rejected: invalid verification code",
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification code.")

    raw_token = extract_token_from_request(request)
    if raw_token:
        old_payload = decode_access_token(raw_token)
        if old_payload:
            revoke_jwt_payload(db, old_payload, user_id=admin.id)

    db.query(MFARecoveryCode).filter(MFARecoveryCode.user_id == admin.id).delete(synchronize_session=False)
    db.delete(mfa)
    admin.token_version = int(getattr(admin, "token_version", 0) or 0) + 1
    invalidate_user_tokens(db, admin.id, "mfa_challenge")
    record_security_event(
        db,
        event_type="mfa_disabled",
        outcome="success",
        request=request,
        actor_user_id=admin.id,
        target_user_id=admin.id,
        detail="Admin MFA disabled and prior sessions revoked",
        commit=False,
    )
    db.commit()
    db.refresh(admin)
    return _issue_session(db, response, admin)


@router.post(
    "/logout",
    response_model=AuthMessageResponse,
    summary="Terminate and revoke current user session",
)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Revokes the active JWT identifier (jti) server-side and clears the authentication cookie.
    """
    verify_cookie_csrf(request)
    token = extract_token_from_request(request)
    if token:
        payload = decode_access_token(token)
        if payload:
            user_id = None
            try:
                user_id = int(payload.get("sub"))
            except (TypeError, ValueError):
                user_id = None
            revoke_jwt_payload(db, payload, user_id=user_id)
            record_security_event(
                db,
                event_type="logout",
                outcome="success",
                request=request,
                actor_user_id=user_id,
                target_user_id=user_id,
                detail="Session revoked on logout",
            )

    is_secure = settings.cookie_secure_effective
    response.delete_cookie(
        key=settings.COOKIE_NAME,
        path="/",
        httponly=True,
        secure=is_secure,
        samesite="lax",
    )
    return AuthMessageResponse(message="Logged out successfully.")


@router.post(
    "/change-password",
    response_model=TokenResponse,
    summary="Change authenticated user's password and invalidate prior sessions",
)
def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Updates the user's password, increments token_version to invalidate all prior sessions,
    revokes the current jti, and issues a fresh session token for the active caller.
    """
    limited, retry = is_rate_limited(
        db,
        namespace="change_pwd_user",
        identifier=str(current_user.id),
        max_attempts=5,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited:
        _raise_rate_limited(retry, "Too many password change attempts. Please try again later.")

    if not verify_password(payload.current_password, current_user.hashed_password):
        record_failed_attempt(db, namespace="change_pwd_user", identifier=str(current_user.id))
        record_security_event(
            db,
            event_type="password_change_failed",
            outcome="failure",
            request=request,
            actor_user_id=current_user.id,
            target_user_id=current_user.id,
            detail="Incorrect current password",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )

    raw_token = extract_token_from_request(request)
    if raw_token:
        old_payload = decode_access_token(raw_token)
        if old_payload:
            revoke_jwt_payload(db, old_payload, user_id=current_user.id)

    now = datetime.now(timezone.utc)
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.password_changed_at = now
    current_user.token_version = int(getattr(current_user, "token_version", 0) or 0) + 1
    invalidate_user_tokens(db, current_user.id, "password_reset")
    invalidate_user_tokens(db, current_user.id, "mfa_challenge")
    record_security_event(
        db,
        event_type="password_changed",
        outcome="success",
        request=request,
        actor_user_id=current_user.id,
        target_user_id=current_user.id,
        detail="Password updated and prior sessions invalidated",
        commit=False,
    )
    db.commit()
    db.refresh(current_user)
    clear_attempts(db, namespace="change_pwd_user", identifier=str(current_user.id))

    return _issue_session(db, response, current_user)


@router.post(
    "/forgot-password",
    response_model=AuthMessageResponse,
    summary="Initiate password reset without disclosing account existence",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Always returns the same generic message to prevent email enumeration.
    When an active account exists and SMTP is configured, emails a single-use reset link.
    Reset tokens are never returned in the API response or written to logs.
    """
    verify_cookie_csrf(request)
    email_clean = normalize_email(payload.email)
    client_ip = get_client_ip(request)

    limited_email, retry_email = is_rate_limited(
        db,
        namespace="forgot_email",
        identifier=email_clean,
        max_attempts=settings.LOGIN_MAX_ATTEMPTS_PER_EMAIL,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_email:
        _raise_rate_limited(retry_email, "Too many reset requests. Please try again later.")

    limited_ip, retry_ip = is_rate_limited(
        db,
        namespace="forgot_ip",
        identifier=client_ip,
        max_attempts=15,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_ip:
        _raise_rate_limited(retry_ip, "Too many reset requests from this network. Please try again later.")

    record_failed_attempt(db, namespace="forgot_email", identifier=email_clean)
    record_failed_attempt(db, namespace="forgot_ip", identifier=client_ip)

    generic_msg = (
        "If an active account exists for that email address, a password reset link has been sent."
    )

    user = db.query(User).filter(User.email == email_clean).first()
    if (
        user
        and user.is_active
        and (getattr(user, "account_status", "active") or "active") == "active"
    ):
        raw_token, _ = create_auth_token(
            db,
            user_id=user.id,
            purpose="password_reset",
            expires_delta=timedelta(minutes=settings.PASSWORD_RESET_TOKEN_EXPIRE_MINUTES),
            created_by_id=None,
            target_email=user.email,
        )
        record_security_event(
            db,
            event_type="password_reset_requested",
            outcome="success",
            request=request,
            target_user_id=user.id,
            detail="Password reset token generated",
            commit=False,
        )
        db.commit()
        reset_url = build_auth_action_url("/reset-password", raw_token)
        send_email_safe(
            user.email,
            "Reset your AssignFlow password",
            (
                f"Hello {user.full_name},\n\n"
                f"Use the single-use link below to reset your password (expires in "
                f"{settings.PASSWORD_RESET_TOKEN_EXPIRE_MINUTES} minutes):\n\n{reset_url}\n\n"
                "If you did not request this, you can safely ignore this message."
            ),
            sensitive=True,
        )
    else:
        record_security_event(
            db,
            event_type="password_reset_requested",
            outcome="failure",
            request=request,
            detail="Password reset requested for ineligible or unknown email",
        )

    return AuthMessageResponse(message=generic_msg)


@router.get(
    "/tokens/validate",
    response_model=TokenValidationResponse,
    summary="Pre-check whether an invitation or password-reset token is valid",
)
def validate_auth_token(
    request: Request,
    token: str = Query(..., min_length=1),
    purpose: str = Query(..., pattern="^(invitation|password_reset)$"),
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    limited_ip, retry_ip = is_rate_limited(
        db,
        namespace="token_validate_ip",
        identifier=client_ip,
        max_attempts=30,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_ip:
        _raise_rate_limited(retry_ip, "Too many token checks. Please try again later.")

    row = get_valid_auth_token_readonly(db, token, purpose)
    if not row:
        record_failed_attempt(db, namespace="token_validate_ip", identifier=client_ip)
        record_security_event(
            db,
            event_type="invitation_token_invalid" if purpose == "invitation" else "password_reset_failed",
            outcome="failure",
            request=request,
            detail=f"Invalid, expired, or used {purpose} token checked",
        )
        return TokenValidationResponse(
            valid=False,
            purpose=purpose,
            message="This link is invalid, expired, or has already been used.",
        )

    user = db.query(User).filter(User.id == row.user_id).first()
    if not user:
        return TokenValidationResponse(
            valid=False,
            purpose=purpose,
            message="This link is invalid, expired, or has already been used.",
        )

    account_status = getattr(user, "account_status", "active") or "active"
    if purpose == "invitation" and account_status not in ("invited", "pending_activation"):
        return TokenValidationResponse(
            valid=False,
            purpose=purpose,
            message="This invitation can no longer be used.",
        )
    if purpose == "password_reset" and (not user.is_active or account_status != "active"):
        return TokenValidationResponse(
            valid=False,
            purpose=purpose,
            message="This password reset link is no longer valid.",
        )

    return TokenValidationResponse(
        valid=True,
        purpose=purpose,
        message="Link verified. You may continue.",
    )


@router.post(
    "/reset-password",
    response_model=AuthMessageResponse,
    summary="Consume a single-use password reset token and invalidate all prior sessions",
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_cookie_csrf(request)
    client_ip = get_client_ip(request)
    limited_ip, retry_ip = is_rate_limited(
        db,
        namespace="reset_ip",
        identifier=client_ip,
        max_attempts=15,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_ip:
        _raise_rate_limited(retry_ip, "Too many reset attempts. Please try again later.")

    limited_tok, retry_tok = is_rate_limited(
        db,
        namespace="reset_token",
        identifier=payload.token.strip(),
        max_attempts=5,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_tok:
        _raise_rate_limited(retry_tok, "Too many attempts for this reset link. Please try again later.")

    token_row = consume_auth_token_atomic(db, payload.token, "password_reset")
    if not token_row:
        db.rollback()
        record_failed_attempt(db, namespace="reset_ip", identifier=client_ip)
        record_failed_attempt(db, namespace="reset_token", identifier=payload.token.strip())
        record_security_event(
            db,
            event_type="password_reset_failed",
            outcome="failure",
            request=request,
            detail="Password reset failed: invalid, expired, or reused token",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset link is invalid, expired, or has already been used.",
        )

    user = db.query(User).filter(User.id == token_row.user_id).first()
    if (
        not user
        or not user.is_active
        or (getattr(user, "account_status", "active") or "active") != "active"
    ):
        db.rollback()
        record_security_event(
            db,
            event_type="password_reset_failed",
            outcome="denied",
            request=request,
            target_user_id=token_row.user_id,
            detail="Password reset denied for inactive/ineligible account",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account is not eligible for password reset.",
        )

    now = datetime.now(timezone.utc)
    user.hashed_password = hash_password(payload.new_password)
    user.password_changed_at = now
    user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
    invalidate_user_tokens(db, user.id, "password_reset")
    invalidate_user_tokens(db, user.id, "mfa_challenge")
    record_security_event(
        db,
        event_type="password_reset_completed",
        outcome="success",
        request=request,
        actor_user_id=user.id,
        target_user_id=user.id,
        detail="Password reset completed and prior sessions invalidated",
        commit=False,
    )
    db.commit()

    clear_attempts(db, namespace="login_email", identifier=user.email)
    clear_attempts(db, namespace="reset_token", identifier=payload.token.strip())
    return AuthMessageResponse(
        message="Password reset successfully. Please sign in with your new password."
    )


@router.post(
    "/activate",
    response_model=AuthMessageResponse,
    summary="Activate an invited account strictly bound to the invited institutional email",
)
def activate_account(
    payload: ActivateAccountRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    verify_cookie_csrf(request)
    client_ip = get_client_ip(request)
    raw_token = payload.token.strip()
    email_clean = normalize_email(payload.email)

    limited_ip, retry_ip = is_rate_limited(
        db,
        namespace="activate_ip",
        identifier=client_ip,
        max_attempts=15,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_ip:
        _raise_rate_limited(retry_ip, "Too many activation attempts. Please try again later.")

    limited_tok, retry_tok = is_rate_limited(
        db,
        namespace="activate_token",
        identifier=raw_token,
        max_attempts=5,
        window_minutes=settings.LOGIN_WINDOW_MINUTES,
    )
    if limited_tok:
        _raise_rate_limited(retry_tok, "Too many attempts for this invitation link. Please try again later.")

    # Verify target email binding BEFORE finalizing token consumption; atomic UPDATE below
    # protects against concurrent activations. Wrong-email probes roll back without burning token.
    preview_row = get_auth_token_by_raw(db, raw_token, "invitation")
    if preview_row:
        user_check = db.query(User).filter(User.id == preview_row.user_id).first()
        expected_email = normalize_email(preview_row.target_email or (user_check.email if user_check else ""))
        if expected_email and email_clean != expected_email:
            record_failed_attempt(db, namespace="activate_ip", identifier=client_ip)
            record_failed_attempt(db, namespace="activate_token", identifier=raw_token)
            record_security_event(
                db,
                event_type="invitation_activation_failed",
                outcome="denied",
                request=request,
                target_user_id=preview_row.user_id,
                institution_id=preview_row.institution_id,
                academic_unit_id=preview_row.academic_unit_id,
                detail="Activation rejected: email does not match invitation",
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This invitation link is invalid, expired, already used, or does not match the provided email address.",
            )

    token_row = consume_auth_token_atomic(db, raw_token, "invitation")
    if not token_row:
        db.rollback()
        record_failed_attempt(db, namespace="activate_ip", identifier=client_ip)
        record_failed_attempt(db, namespace="activate_token", identifier=raw_token)
        record_security_event(
            db,
            event_type="invitation_activation_failed",
            outcome="failure",
            request=request,
            target_user_id=preview_row.user_id if preview_row else None,
            institution_id=preview_row.institution_id if preview_row else None,
            academic_unit_id=preview_row.academic_unit_id if preview_row else None,
            detail="Activation failed: invalid, expired, revoked, or reused token",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This invitation link is invalid, expired, or has already been used.",
        )

    user = db.query(User).filter(User.id == token_row.user_id).first()
    if not user:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invitation account not found.",
        )

    if normalize_email(user.email) != email_clean:
        db.rollback()
        record_failed_attempt(db, namespace="activate_ip", identifier=client_ip)
        record_failed_attempt(db, namespace="activate_token", identifier=raw_token)
        record_security_event(
            db,
            event_type="invitation_activation_failed",
            outcome="denied",
            request=request,
            target_user_id=user.id,
            institution_id=token_row.institution_id,
            academic_unit_id=token_row.academic_unit_id,
            detail="Activation rejected: account email mismatch",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This invitation link is invalid, expired, already used, or does not match the provided email address.",
        )

    account_status = getattr(user, "account_status", "active") or "active"
    if account_status not in ("invited", "pending_activation"):
        db.rollback()
        record_security_event(
            db,
            event_type="invitation_activation_failed",
            outcome="denied",
            request=request,
            target_user_id=user.id,
            institution_id=token_row.institution_id,
            academic_unit_id=token_row.academic_unit_id,
            detail=f"Activation denied for account_status={account_status}",
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account cannot be activated with this invitation link.",
        )

    now = datetime.now(timezone.utc)
    if payload.full_name and len(payload.full_name.strip()) >= 2:
        user.full_name = payload.full_name.strip()
    user.hashed_password = hash_password(payload.password)
    user.password_changed_at = now
    user.account_status = "active"
    user.is_active = True
    user.token_version = int(getattr(user, "token_version", 0) or 0) + 1
    invalidate_user_tokens(db, user.id, "invitation")
    record_security_event(
        db,
        event_type="invitation_activated",
        outcome="success",
        request=request,
        actor_user_id=user.id,
        target_user_id=user.id,
        institution_id=token_row.institution_id,
        academic_unit_id=token_row.academic_unit_id,
        detail="Invited account activated",
        commit=False,
    )
    db.commit()
    clear_attempts(db, namespace="activate_token", identifier=raw_token)

    return AuthMessageResponse(
        message="Your account has been activated. You can now sign in with your email and password."
    )


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Retrieve currently authenticated user profile",
)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns the profile and role of the currently logged-in user.
    """
    return _serialize_user(db, current_user)
