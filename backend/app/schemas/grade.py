from datetime import datetime
from typing import Any, List, Optional, Union
from pydantic import BaseModel, ConfigDict, Field, model_validator


class GradeCreateRequest(BaseModel):
    """Payload to record an evaluation in SpeedGrader."""
    score: Optional[float] = Field(None, ge=0.0, description="Numeric mark obtained")
    marks: Optional[float] = Field(None, ge=0.0, description="Alias for score")
    max_marks: Optional[float] = Field(None, gt=0.0, description="Max marks for assignment (defaults to assignment max)")
    feedback: Optional[str] = Field(None, description="Detailed qualitative feedback")
    feedback_tags: Optional[Union[str, List[str]]] = Field(
        None,
        description="Comma-separated feedback tags or list of tag strings"
    )
    is_draft: bool = Field(
        default=False,
        description="If True, marks are saved as private draft without changing submission status to RELEASED"
    )
    action: Optional[str] = Field(None, description="Optional action hint ('DRAFT' or 'RELEASE')")

    @model_validator(mode="before")
    @classmethod
    def normalize_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if data.get("score") is None and data.get("marks") is not None:
                data["score"] = float(data["marks"])
            if isinstance(data.get("feedback_tags"), list):
                data["feedback_tags"] = ",".join(str(t).strip() for t in data["feedback_tags"] if t)
            if data.get("action") == "DRAFT":
                data["is_draft"] = True
        return data


class GradeRevokeRequest(BaseModel):
    """Payload to revoke an already published grade."""
    reason: str = Field(..., min_length=5, description="Mandatory audit explanation for revoking grade publication")


class GradeResponse(BaseModel):
    """Evaluation record representation."""
    id: int
    submission_id: int
    submission_version_id: int
    grader_id: Optional[int] = None
    grader_name: Optional[str] = None
    score: float
    max_marks: float
    feedback: Optional[str] = None
    feedback_tags: Optional[str] = None
    is_authoritative: bool = True
    graded_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class GradeReleaseEventResponse(BaseModel):
    """Audit ledger record for grade publication/revocation."""
    id: int
    submission_id: int
    grade_id: int
    event_type: str  # 'RELEASE' | 'REVOKE'
    actor_id: int
    actor_name: Optional[str] = None
    channel: str
    reason: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

