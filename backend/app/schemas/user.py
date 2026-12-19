from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


AccountStatus = Literal["invited", "pending_activation", "active", "suspended"]


class UserRegister(BaseModel):
    """Payload for public Student registration. Teacher and Admin roles are forbidden."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=150, description="User's full name")
    password: str = Field(..., min_length=6, max_length=128, description="Plaintext password")
    role: Literal["student"] = Field("student", description="Public registration is restricted to students only")
    roll_number: Optional[str] = Field(None, max_length=64, description="Optional institutional roll number for verification")


class UserLogin(BaseModel):
    """Payload for user authentication."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(..., min_length=1, description="Account password")


class ForgotPasswordRequest(BaseModel):
    """Payload for initiating a password reset request."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class ResetPasswordRequest(BaseModel):
    """Payload for consuming a single-use password reset token."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)


class ActivateAccountRequest(BaseModel):
    """Payload for activating an invited account, strictly bound to the invited email."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(..., min_length=16, max_length=256)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)


class ChangePasswordRequest(BaseModel):
    """Payload for an authenticated user changing their own password."""

    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class AuthMessageResponse(BaseModel):
    """Generic non-leaking auth action response."""

    message: str


class AuthConfigResponse(BaseModel):
    """Public non-sensitive auth capability flags for the login/register UI."""

    institutional_mode: bool
    teacher_self_registration_enabled: bool
    student_verification_required: bool
    smtp_configured: bool


class TokenValidationResponse(BaseModel):
    """Non-leaking pre-check result for invitation and password-reset tokens."""

    valid: bool
    purpose: Literal["invitation", "password_reset"]
    message: str


class UserResponse(BaseModel):
    """Public user representation returned by API."""

    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    account_status: str = "active"
    mfa_enabled: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    """Authentication token response (or MFA challenge step when mfa_required=True)."""

    access_token: Optional[str] = None
    token_type: str = "bearer"
    user: Optional[UserResponse] = None
    mfa_required: bool = False
    mfa_challenge_token: Optional[str] = None
    mfa_expires_in_seconds: Optional[int] = None


class MFAVerifyLoginRequest(BaseModel):
    """Payload to complete an Admin login MFA challenge with a TOTP or recovery code."""

    model_config = ConfigDict(extra="forbid")

    challenge_token: str = Field(..., min_length=16, max_length=256)
    code: str = Field(..., min_length=6, max_length=32)


class MFAStatusResponse(BaseModel):
    enabled: bool
    enrolled_at: Optional[datetime] = None
    recovery_codes_remaining: int = 0


class MFAEnrollStartRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)


class MFAEnrollStartResponse(BaseModel):
    secret: str
    otpauth_uri: str
    issuer: str = "AssignFlow"


class MFAEnrollConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=6, max_length=16)


class MFAEnrollConfirmResponse(BaseModel):
    message: str
    recovery_codes: List[str]


class MFADisableRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)
    code: str = Field(..., min_length=6, max_length=32)


class MFARecoveryRegenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)
    code: str = Field(..., min_length=6, max_length=16)
