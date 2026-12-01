from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    Boolean,
    Float,
    ForeignKey,
    UniqueConstraint,
    CheckConstraint,
    Enum,
    func,
)
from sqlalchemy.orm import relationship
from app.db.session import Base


class Submission(Base):
    """
    SQLAlchemy model representing a student's submission for an assignment.
    Stored in PostgreSQL under the 'assignflow' schema.
    Enforces one submission per student per assignment in this initial version.
    """
    __tablename__ = "submissions"
    __table_args__ = (
        UniqueConstraint("assignment_id", "student_id", name="uq_assignment_student"),
        CheckConstraint("grade IS NULL OR grade >= 0", name="chk_grade_positive"),
        CheckConstraint("status IN ('submitted', 'graded', 'released')", name="chk_submission_status"),
        CheckConstraint("submission_status IN ('NOT_SUBMITTED', 'SUBMITTED', 'RETURNED', 'GRADED')", name="chk_v2_submission_status"),
        CheckConstraint("verification_status IN ('NOT_REQUIRED', 'PENDING', 'VERIFIED')", name="chk_v2_verification_status"),
        CheckConstraint("grading_status IN ('UNGRADED', 'DRAFT', 'RELEASED')", name="chk_v2_grading_status"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    assignment_id = Column(
        Integer,
        ForeignKey("assignflow.assignments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    file_path = Column(String(500), nullable=False)
    file_name = Column(String(255), nullable=False)
    file_size = Column(Integer, nullable=False)
    storage_backend = Column(Enum("local", "s3", name="storage_backend_enum"), nullable=False, default="local")
    notes = Column(Text, nullable=True)
    submitted_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    is_late = Column(Boolean, default=False, nullable=False)

    # Grading fields
    grade = Column(Float, nullable=True)
    feedback = Column(Text, nullable=True)
    status = Column(String(20), default="submitted", nullable=False)  # submitted, graded, released
    graded_at = Column(DateTime(timezone=True), nullable=True)
    graded_by_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    released_at = Column(DateTime(timezone=True), nullable=True)

    # Resubmission fields
    resubmission_allowed = Column(Boolean, default=False, nullable=False)
    resubmission_deadline = Column(DateTime(timezone=True), nullable=True)
    resubmission_note = Column(Text, nullable=True)
    attempt_number = Column(Integer, default=1, nullable=False)

    # V2 Independent Status & Dual-Pointer Fields
    active_version_id = Column(
        Integer,
        ForeignKey("assignflow.submission_versions.id", ondelete="SET NULL", use_alter=True, name="fk_submission_active_version"),
        nullable=True,
        index=True,
    )
    published_grade_id = Column(
        Integer,
        ForeignKey("assignflow.grades.id", ondelete="SET NULL", use_alter=True, name="fk_submission_published_grade"),
        nullable=True,
        index=True,
    )
    submission_status = Column(String(30), default="NOT_SUBMITTED", nullable=False)
    verification_status = Column(String(30), default="NOT_REQUIRED", nullable=False)
    grading_status = Column(String(30), default="UNGRADED", nullable=False)

    # Relationships
    assignment = relationship("Assignment", back_populates="submissions")
    student = relationship("User", foreign_keys=[student_id], backref="submissions")
    grader = relationship("User", foreign_keys=[graded_by_id])

    active_version = relationship("SubmissionVersion", foreign_keys=[active_version_id], post_update=True)
    published_grade = relationship("Grade", foreign_keys=[published_grade_id], post_update=True)
    versions = relationship("SubmissionVersion", foreign_keys="[SubmissionVersion.submission_id]", back_populates="submission", cascade="all, delete-orphan")
    grades = relationship("Grade", foreign_keys="[Grade.submission_id]", back_populates="submission", cascade="all, delete-orphan")
    verification_events = relationship("VerificationEvent", foreign_keys="[VerificationEvent.submission_id]", back_populates="submission", cascade="all, delete-orphan")
    release_events = relationship("GradeReleaseEvent", foreign_keys="[GradeReleaseEvent.submission_id]", back_populates="submission", cascade="all, delete-orphan")

    @property
    def student_name(self) -> str:
        return self.student.full_name if self.student else ""

    @property
    def student_email(self) -> str:
        return self.student.email if self.student else ""

    def __repr__(self) -> str:
        return f"<Submission(id={self.id}, assignment_id={self.assignment_id}, student_id={self.student_id}, is_late={self.is_late})>"
