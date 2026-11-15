from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


class VerificationRequest(BaseModel):
    """Payload to perform a physical lab sign-off."""
    verification_type: str = Field(
        default="lab_notebook",
        description="Type: lab_notebook, physical_file, viva, hardware_demo"
    )


class VerificationRevokeRequest(BaseModel):
    """Payload to revoke a physical verification."""
    reason: str = Field(
        ...,
        min_length=5,
        description="Mandatory audit explanation for undoing or revoking verification"
    )


class BulkVerificationRequest(BaseModel):
    """Payload to verify multiple submissions simultaneously from the Quick Sign Grid."""
    submission_ids: List[int] = Field(..., min_length=1, description="List of submission IDs to verify")
    verification_type: str = Field(default="lab_notebook")


class VerificationEventResponse(BaseModel):
    """Audit event for physical sign-off or revocation."""
    id: int
    submission_id: int
    submission_version_id: int
    verifier_id: int
    verifier_name: Optional[str] = None
    event_type: str  # 'VERIFY' | 'REVOKE'
    verification_type: str
    reason: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class QuickSignItem(BaseModel):
    """Row in the Quick Sign Grid for high-speed lab sign-offs."""
    submission_id: int
    assignment_id: int
    assignment_title: str
    student_id: int
    student_name: str
    student_email: str
    attempt_number: int
    submitted_at: datetime
    is_late: bool = False
    verification_status: str  # 'NOT_REQUIRED', 'PENDING', 'VERIFIED'
    grading_status: str       # 'UNGRADED', 'DRAFT', 'RELEASED'
    effective_score: Optional[float] = None
    last_verified_at: Optional[datetime] = None
    last_verifier_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

