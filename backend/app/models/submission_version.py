from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    Boolean,
    Numeric,
    ForeignKey,
    UniqueConstraint,
    CheckConstraint,
    Index,
    Enum,
    func,
)
from sqlalchemy.orm import relationship
from app.db.session import Base


class SubmissionVersion(Base):
    """
    SQLAlchemy model representing an immutable attempt submission for an assignment.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "submission_versions"
    __table_args__ = (
        UniqueConstraint("submission_id", "version_number", name="uq_submission_version"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    submission_id = Column(
        Integer,
        ForeignKey("assignflow.submissions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version_number = Column(Integer, nullable=False, default=1)
    file_path = Column(String(500), nullable=False)
    file_name = Column(String(255), nullable=False)
    file_size = Column(Integer, nullable=False)
    file_sha256 = Column(String(64), nullable=True)  # Nullable for legacy unhashed files
    notes = Column(Text, nullable=True)
    submitted_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    storage_backend = Column(Enum("local", "s3", name="storage_backend_enum"), nullable=False, default="local")

    # Immutable original submission lateness facts
    original_is_late = Column(Boolean, nullable=False, default=False)
    original_late_minutes = Column(Integer, nullable=False, default=0)

    # Effective lateness (recalculated only if retrospective extension is granted)
    is_late = Column(Boolean, nullable=False, default=False)
    late_minutes = Column(Integer, nullable=False, default=0)

    # Submission-time policy snapshot
    snapshot_due_date = Column(DateTime(timezone=True), nullable=True)
    snapshot_require_physical_sign = Column(Boolean, nullable=False, default=False)
    snapshot_block_grading_until_verified = Column(Boolean, nullable=False, default=False)
    snapshot_allow_late = Column(Boolean, nullable=False, default=True)
    snapshot_grace_period_minutes = Column(Integer, nullable=False, default=0)
    snapshot_late_penalty_percent = Column(Numeric(5, 2), nullable=False, default=0.00)
    snapshot_resubmission_policy = Column(String(50), nullable=False, default="approval_only")

    # Relationships
    submission = relationship("Submission", foreign_keys=[submission_id], back_populates="versions")
    grades = relationship("Grade", back_populates="version", cascade="all, delete-orphan")
    verification_events = relationship("VerificationEvent", back_populates="version", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<SubmissionVersion(id={self.id}, sub_id={self.submission_id}, v={self.version_number}, late={self.is_late})>"


class VerificationEvent(Base):
    """
    Append-only historical audit record of physical lab/notebook sign-off or revocation.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "verification_events"
    __table_args__ = (
        CheckConstraint("event_type IN ('VERIFY', 'REVOKE')", name="chk_verif_event_type"),
        CheckConstraint("event_type != 'REVOKE' OR (reason IS NOT NULL AND length(trim(reason)) >= 5)", name="chk_verif_revoke_reason"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    submission_id = Column(
        Integer,
        ForeignKey("assignflow.submissions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    submission_version_id = Column(
        Integer,
        ForeignKey("assignflow.submission_versions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    verifier_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    event_type = Column(String(20), nullable=False)  # 'VERIFY', 'REVOKE'
    verification_type = Column(String(50), nullable=False, default="lab_notebook")  # lab_notebook, physical_file, viva, hardware_demo
    reason = Column(Text, nullable=True)  # Mandatory if event_type == 'REVOKE'
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    submission = relationship("Submission", foreign_keys=[submission_id], back_populates="verification_events")
    version = relationship("SubmissionVersion", back_populates="verification_events")
    verifier = relationship("User", foreign_keys=[verifier_id])

    def __repr__(self) -> str:
        return f"<VerificationEvent(id={self.id}, v_id={self.submission_version_id}, type={self.event_type})>"


class Grade(Base):
    """
    Decoupled evaluation record bound to a specific submission version.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "grades"
    __table_args__ = (
        CheckConstraint("score >= 0.00", name="chk_grade_score_non_negative"),
        CheckConstraint("max_marks > 0.00", name="chk_grade_max_marks_positive"),
        CheckConstraint("score <= max_marks", name="chk_grade_score_lte_max"),
        Index(
            "uq_authoritative_grade_per_version",
            "submission_version_id",
            unique=True,
            postgresql_where=Column("is_authoritative") == True,
        ),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    submission_id = Column(
        Integer,
        ForeignKey("assignflow.submissions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    submission_version_id = Column(
        Integer,
        ForeignKey("assignflow.submission_versions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    grader_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    score = Column(Numeric(6, 2), nullable=False)
    max_marks = Column(Numeric(6, 2), nullable=False, default=100.00)
    feedback = Column(Text, nullable=True)
    feedback_tags = Column(String(255), nullable=True)  # Comma-separated tags
    is_authoritative = Column(Boolean, nullable=False, default=True)
    graded_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relationships
    submission = relationship("Submission", foreign_keys=[submission_id], back_populates="grades")
    version = relationship("SubmissionVersion", back_populates="grades")
    grader = relationship("User", foreign_keys=[grader_id])
    release_events = relationship("GradeReleaseEvent", back_populates="grade", cascade="all, delete-orphan")

    def __repr__(self) -> str:
        return f"<Grade(id={self.id}, ver={self.submission_version_id}, score={self.score}/{self.max_marks})>"


class GradeReleaseEvent(Base):
    """
    Append-only ledger of grade publication and revocation actions.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "grade_release_events"
    __table_args__ = (
        CheckConstraint("event_type IN ('RELEASE', 'REVOKE')", name="chk_release_event_type"),
        CheckConstraint("event_type != 'REVOKE' OR (reason IS NOT NULL AND length(trim(reason)) >= 5)", name="chk_release_revoke_reason"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    submission_id = Column(
        Integer,
        ForeignKey("assignflow.submissions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    grade_id = Column(
        Integer,
        ForeignKey("assignflow.grades.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    event_type = Column(String(20), nullable=False)  # 'RELEASE', 'REVOKE'
    actor_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    channel = Column(String(30), nullable=False, default="single_manual")  # single_manual, bulk_class, auto_finalized
    reason = Column(Text, nullable=True)  # Mandatory if event_type == 'REVOKE'
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    submission = relationship("Submission", foreign_keys=[submission_id], back_populates="release_events")
    grade = relationship("Grade", foreign_keys=[grade_id], back_populates="release_events")
    actor = relationship("User", foreign_keys=[actor_id])

    def __repr__(self) -> str:
        return f"<GradeReleaseEvent(id={self.id}, grade_id={self.grade_id}, type={self.event_type})>"


class ExtensionAuditEvent(Base):
    """
    Historical audit record of deadline extensions granted to students.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "extension_audit_events"
    __table_args__ = {"schema": "assignflow"}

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
    submission_version_id = Column(
        Integer,
        ForeignKey("assignflow.submission_versions.id", ondelete="SET NULL"),
        nullable=True,
    )
    granted_by_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    previous_due_date = Column(DateTime(timezone=True), nullable=False)
    extended_due_date = Column(DateTime(timezone=True), nullable=False)
    reason = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    assignment = relationship("Assignment")
    student = relationship("User", foreign_keys=[student_id])
    granted_by = relationship("User", foreign_keys=[granted_by_id])

    def __repr__(self) -> str:
        return f"<ExtensionAuditEvent(id={self.id}, asgn={self.assignment_id}, std={self.student_id})>"


class UploadStagingLease(Base):
    """
    Transient lease record for robust 3-phase file upload finalization and crash recovery.
    Stored in PostgreSQL under the 'assignflow' schema.
    """
    __tablename__ = "upload_staging_leases"
    __table_args__ = (
        CheckConstraint("status IN ('STAGED', 'FINALIZING', 'COMMITTED', 'ABORTED')", name="chk_staging_status"),
        CheckConstraint("storage_backend IN ('local', 's3')", name="chk_staging_backend"),
        {"schema": "assignflow"},
    )

    staging_token = Column(String(64), primary_key=True)
    user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    assignment_id = Column(
        Integer,
        ForeignKey("assignflow.assignments.id", ondelete="CASCADE"),
        nullable=False,
    )
    temp_file_path = Column(String(500), nullable=False)
    final_target_path = Column(String(500), nullable=False)
    file_sha256 = Column(String(64), nullable=False)
    file_size = Column(Integer, nullable=False)
    status = Column(String(30), nullable=False, default="STAGED")  # STAGED, FINALIZING, COMMITTED, ABORTED
    storage_backend = Column(Enum("local", "s3", name="storage_backend_enum"), nullable=False, default="local")
    lease_expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    def __repr__(self) -> str:
        return f"<UploadStagingLease(token='{self.staging_token}', status='{self.status}', backend='{self.storage_backend}')>"

    @property
    def is_s3(self) -> bool:
        """Check if this lease uses S3 storage."""
        return self.storage_backend == "s3"

    @property
    def is_local(self) -> bool:
        """Check if this lease uses local storage."""
        return self.storage_backend == "local"
