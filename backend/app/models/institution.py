from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import relationship

from app.db.session import Base


class Institution(Base):
    """
    Singleton institution record for this AssignFlow deployment.
    Stored in PostgreSQL under the 'assignflow' schema.
    """

    __tablename__ = "institutions"
    __table_args__ = (
        CheckConstraint("is_singleton = true", name="chk_institutions_singleton"),
        UniqueConstraint("is_singleton", name="uq_institutions_singleton"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String(200), nullable=False)
    code = Column(String(50), unique=True, index=True, nullable=True)
    is_singleton = Column(Boolean, nullable=False, default=True, server_default=text("true"))

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    academic_units = relationship(
        "AcademicUnit",
        back_populates="institution",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return f"<Institution(id={self.id}, name='{self.name}', code='{self.code}')>"


class AcademicUnit(Base):
    """
    School or Department within the single institution.
    Defines the administrative boundary for scoped Admin accounts.
    """

    __tablename__ = "academic_units"
    __table_args__ = (
        CheckConstraint("unit_type IN ('school', 'department')", name="chk_academic_unit_type"),
        CheckConstraint("parent_unit_id IS NULL OR parent_unit_id != id", name="chk_academic_unit_not_self_parent"),
        UniqueConstraint("institution_id", "name", name="uq_institution_academic_unit_name"),
        UniqueConstraint("institution_id", "code", name="uq_institution_academic_unit_code"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    institution_id = Column(
        Integer,
        ForeignKey("assignflow.institutions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    parent_unit_id = Column(
        Integer,
        ForeignKey("assignflow.academic_units.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    name = Column(String(150), nullable=False)
    code = Column(String(50), nullable=True, index=True)
    unit_type = Column(String(30), nullable=False, default="department", server_default="department")

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    institution = relationship("Institution", back_populates="academic_units")
    parent = relationship("AcademicUnit", remote_side=[id], back_populates="children")
    children = relationship("AcademicUnit", back_populates="parent")
    admin_scopes = relationship(
        "AdminUnitScope",
        back_populates="academic_unit",
        cascade="all, delete-orphan",
    )
    semesters = relationship("Semester", back_populates="academic_unit")
    classes = relationship("Class", back_populates="academic_unit")

    def __repr__(self) -> str:
        return f"<AcademicUnit(id={self.id}, name='{self.name}', unit_type='{self.unit_type}')>"


class AdminUnitScope(Base):
    """
    Maps an Admin user to one or more authorized AcademicUnits (Schools/Departments).
    Admins have no authority outside their assigned AcademicUnitScope rows.
    """

    __tablename__ = "admin_unit_scopes"
    __table_args__ = (
        UniqueConstraint("admin_user_id", "academic_unit_id", name="uq_admin_user_academic_unit"),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    admin_user_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    academic_unit_id = Column(
        Integer,
        ForeignKey("assignflow.academic_units.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    assigned_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    admin_user = relationship("User", foreign_keys=[admin_user_id], backref="admin_unit_scopes")
    academic_unit = relationship("AcademicUnit", back_populates="admin_scopes")

    def __repr__(self) -> str:
        return f"<AdminUnitScope(id={self.id}, admin_user_id={self.admin_user_id}, academic_unit_id={self.academic_unit_id})>"


class ClassSubjectTeacher(Base):
    """
    Assigns exactly ONE Teacher to a specific (Class, Subject) combination.
    Enforces UNIQUE(class_id, subject_id) and guarantees subject belongs to class.
    """

    __tablename__ = "class_subject_teachers"
    __table_args__ = (
        UniqueConstraint("class_id", "subject_id", name="uq_class_subject_teacher"),
        ForeignKeyConstraint(
            ["subject_id", "class_id"],
            ["assignflow.subjects.id", "assignflow.subjects.class_id"],
            name="fk_cst_subject_class",
            ondelete="CASCADE",
        ),
        {"schema": "assignflow"},
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    class_id = Column(
        Integer,
        ForeignKey("assignflow.classes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_id = Column(
        Integer,
        ForeignKey("assignflow.subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    teacher_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    assigned_by_id = Column(
        Integer,
        ForeignKey("assignflow.users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    classroom = relationship("Class", foreign_keys=[class_id], back_populates="subject_teachers")
    subject = relationship("Subject", foreign_keys=[subject_id], back_populates="teacher_assignment")
    teacher = relationship("User", foreign_keys=[teacher_id], backref="teaching_subject_assignments")
    assigned_by = relationship("User", foreign_keys=[assigned_by_id])

    def __repr__(self) -> str:
        return (
            f"<ClassSubjectTeacher(id={self.id}, class_id={self.class_id}, "
            f"subject_id={self.subject_id}, teacher_id={self.teacher_id})>"
        )
