from datetime import date, datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class InstitutionResponse(BaseModel):
    """Public representation of the deployment's single institution."""

    id: int
    name: str
    code: Optional[str] = None
    is_singleton: bool = True
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AcademicUnitResponse(BaseModel):
    """Representation of a School or Department within the institution."""

    id: int
    institution_id: int
    parent_unit_id: Optional[int] = None
    name: str
    code: Optional[str] = None
    unit_type: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AcademicUnitCreate(BaseModel):
    """Payload for a School Admin creating a child Department under their School."""

    name: str = Field(..., min_length=1, max_length=150)
    code: Optional[str] = Field(None, max_length=50)
    unit_type: Literal["school", "department"] = "department"
    parent_unit_id: Optional[int] = None


class AcademicUnitUpdate(BaseModel):
    """Payload for updating a scoped academic unit."""

    name: Optional[str] = Field(None, min_length=1, max_length=150)
    code: Optional[str] = Field(None, max_length=50)


class InstitutionOverviewResponse(BaseModel):
    """Scoped institutional overview visible to the authenticated user."""

    institution: Optional[InstitutionResponse] = None
    academic_units: List[AcademicUnitResponse] = []


class UnitSemesterCreate(BaseModel):
    """Payload for an Admin creating a semester inside their scoped academic unit."""

    name: str = Field(..., min_length=1, max_length=100)
    academic_year: str = Field(..., min_length=1, max_length=50)
    start_date: date
    end_date: date
    status: str = Field(default="active", pattern="^(active|completed|archived)$")
    program: Optional[str] = Field(default="B.Tech CSE", max_length=100)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.start_date > self.end_date:
            raise ValueError("Semester start date must be before or equal to end date.")
        return self


class UnitClassCreate(BaseModel):
    """Payload for an Admin creating a class inside their scoped academic unit."""

    name: str = Field(..., min_length=1, max_length=150)
    description: Optional[str] = Field(None, max_length=1000)
    semester_id: Optional[int] = None


class UnitSubjectCreate(BaseModel):
    """Payload for an Admin creating a subject under a scoped class."""

    name: str = Field(..., min_length=1, max_length=100)


class AssignSubjectTeacherRequest(BaseModel):
    """Payload for assigning or reassigning the sole Teacher for a (Class, Subject) pair."""

    teacher_id: int


class ClassSubjectTeacherResponse(BaseModel):
    """Public representation of a (Class, Subject) -> Teacher assignment."""

    id: int
    class_id: int
    class_name: Optional[str] = None
    subject_id: int
    subject_name: Optional[str] = None
    teacher_id: int
    teacher_name: Optional[str] = None
    teacher_email: Optional[str] = None
    assigned_by_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TeacherCreateRequest(BaseModel):
    """Payload for a scoped Admin creating an institutional Teacher account."""

    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=150)
    password: str = Field(..., min_length=8, max_length=128)


class TeacherStatusUpdateRequest(BaseModel):
    """Payload for activating or deactivating an institutional Teacher account."""

    is_active: bool


class InstitutionalTeacherResponse(BaseModel):
    """Admin view of a Teacher account with assignment count within the scoped unit."""

    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    assigned_subject_count: int = 0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UnitClassUpdate(BaseModel):
    """Payload for updating a scoped institutional Class."""

    name: Optional[str] = Field(None, min_length=1, max_length=150)
    description: Optional[str] = Field(None, max_length=1000)
    semester_id: Optional[int] = None
    regenerate_join_code: bool = False


class UnitSubjectUpdate(BaseModel):
    """Payload for renaming a subject inside a scoped Class."""

    name: str = Field(..., min_length=1, max_length=100)


class AdminEnrollStudentRequest(BaseModel):
    """Payload for an Admin enrolling an existing active Student into a scoped Class."""

    student_id: Optional[int] = None
    email: Optional[EmailStr] = None

    @model_validator(mode="after")
    def validate_identifier(self):
        if self.student_id is None and self.email is None:
            raise ValueError("Provide either student_id or email.")
        return self
