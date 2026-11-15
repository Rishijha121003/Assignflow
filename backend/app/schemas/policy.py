from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class ClassPolicyBase(BaseModel):
    """Base schema for class-level academic policy."""
    require_physical_sign: bool = Field(
        default=False,
        description="Whether students must obtain physical lab/notebook verification before grading can complete"
    )
    block_grading_until_verified: bool = Field(
        default=False,
        description="Strictly prevent teachers/graders from entering grades until physical verification is signed"
    )
    allow_late: bool = Field(
        default=True,
        description="Whether submissions after due date and grace period are accepted with late penalty"
    )
    grace_period_minutes: int = Field(
        default=0,
        ge=0,
        description="Grace period in minutes during which submissions are not marked late"
    )
    late_penalty_percent: float = Field(
        default=0.0,
        ge=0.0,
        le=100.0,
        description="Percentage mark deduction per late submission"
    )
    resubmission_policy: str = Field(
        default="approval_only",
        max_length=50,
        description="Resubmission rules: until_due, approval_only, or disallowed"
    )
    show_public_leaderboard: bool = Field(
        default=False,
        description="Whether cohort leaderboard shows Top-N peers to students"
    )
    leaderboard_top_n: int = Field(
        default=10,
        ge=1,
        le=100,
        description="Number of top students displayed when public leaderboard is active"
    )


class ClassPolicyCreate(ClassPolicyBase):
    """Schema for initializing a class policy."""
    pass


class ClassPolicyUpdate(BaseModel):
    """Schema for updating class policy fields."""
    require_physical_sign: Optional[bool] = None
    block_grading_until_verified: Optional[bool] = None
    allow_late: Optional[bool] = None
    grace_period_minutes: Optional[int] = Field(None, ge=0)
    late_penalty_percent: Optional[float] = Field(None, ge=0.0, le=100.0)
    resubmission_policy: Optional[str] = Field(None, max_length=50)
    show_public_leaderboard: Optional[bool] = None
    leaderboard_top_n: Optional[int] = Field(None, ge=1, le=100)


class ClassPolicyResponse(ClassPolicyBase):
    """Schema for class policy response."""
    id: int
    class_id: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class EffectivePolicy(ClassPolicyBase):
    """
    Resolved policy computed for a specific assignment taking into account
    the assignment-level overrides falling back to class-level defaults.
    """
    assignment_id: Optional[int] = None
    class_id: Optional[int] = None
    source_require_physical_sign: str = "class_policy"
    source_block_grading_until_verified: str = "class_policy"
    source_allow_late: str = "class_policy"
    source_grace_period_minutes: str = "class_policy"
    source_late_penalty_percent: str = "class_policy"
    source_resubmission_policy: str = "class_policy"

