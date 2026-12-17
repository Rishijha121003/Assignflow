from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.auth import (
    VALID_USER_ROLES,
    get_admin_unit_ids,
    require_admin_class_scope,
    require_admin_unit_scope,
)
from app.core.security import hash_password
from app.models.classroom import Class, ClassEnrollment, Subject, generate_join_code
from app.models.institution import (
    AcademicUnit,
    ClassSubjectTeacher,
    Institution,
)
from app.models.semester import Semester
from app.models.user import User
from app.schemas.classroom import StudentEnrollmentResponse
from app.schemas.institution import (
    AcademicUnitCreate,
    AcademicUnitUpdate,
    AdminEnrollStudentRequest,
    AssignSubjectTeacherRequest,
    ClassSubjectTeacherResponse,
    InstitutionalTeacherResponse,
    TeacherCreateRequest,
    TeacherStatusUpdateRequest,
    UnitClassCreate,
    UnitClassUpdate,
    UnitSemesterCreate,
    UnitSubjectUpdate,
)


def get_institution(db: Session) -> Optional[Institution]:
    """Return the singleton Institution row for this deployment, if initialized."""
    return db.query(Institution).order_by(Institution.id.asc()).first()


def list_visible_academic_units(db: Session, current_user: User) -> List[AcademicUnit]:
    """
    Returns academic units visible to the caller based strictly on role and scope:
    - Admin: only AcademicUnits in AdminUnitScope
    - Teacher: only AcademicUnits for classes taught via ClassSubjectTeacher or legacy Class.teacher_id
    - Student: only AcademicUnits for classes enrolled in via ClassEnrollment
    """
    if current_user is None or not current_user.is_active or current_user.role not in VALID_USER_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    if current_user.role == "admin":
        unit_ids = get_admin_unit_ids(db, current_user)
        if not unit_ids:
            return []
        return (
            db.query(AcademicUnit)
            .filter(AcademicUnit.id.in_(unit_ids))
            .order_by(AcademicUnit.name.asc())
            .all()
        )

    if current_user.role == "teacher":
        cst_unit_ids = [
            row[0]
            for row in (
                db.query(Class.academic_unit_id)
                .join(ClassSubjectTeacher, ClassSubjectTeacher.class_id == Class.id)
                .filter(
                    ClassSubjectTeacher.teacher_id == current_user.id,
                    Class.academic_unit_id.isnot(None),
                )
                .distinct()
                .all()
            )
        ]
        legacy_unit_ids = [
            row[0]
            for row in (
                db.query(Class.academic_unit_id)
                .filter(
                    Class.teacher_id == current_user.id,
                    Class.academic_unit_id.isnot(None),
                )
                .distinct()
                .all()
            )
        ]
        unit_ids = sorted(set(cst_unit_ids) | set(legacy_unit_ids))
        if not unit_ids:
            return []
        return (
            db.query(AcademicUnit)
            .filter(AcademicUnit.id.in_(unit_ids))
            .order_by(AcademicUnit.name.asc())
            .all()
        )

    # Student
    enrolled_unit_ids = [
        row[0]
        for row in (
            db.query(Class.academic_unit_id)
            .join(ClassEnrollment, ClassEnrollment.class_id == Class.id)
            .filter(
                ClassEnrollment.student_id == current_user.id,
                Class.academic_unit_id.isnot(None),
            )
            .distinct()
            .all()
        )
    ]
    if not enrolled_unit_ids:
        return []
    return (
        db.query(AcademicUnit)
        .filter(AcademicUnit.id.in_(enrolled_unit_ids))
        .order_by(AcademicUnit.name.asc())
        .all()
    )


def list_admin_academic_units(db: Session, admin: User) -> List[AcademicUnit]:
    """Returns AcademicUnits authorized for the given Admin user."""
    unit_ids = get_admin_unit_ids(db, admin)
    if not unit_ids:
        return []
    return (
        db.query(AcademicUnit)
        .filter(AcademicUnit.id.in_(unit_ids))
        .order_by(AcademicUnit.name.asc())
        .all()
    )


def list_unit_semesters(db: Session, unit_id: int, admin: User) -> List[Semester]:
    """List semesters belonging to unit_id after enforcing Admin unit scope."""
    require_admin_unit_scope(db, unit_id, admin)
    return (
        db.query(Semester)
        .filter(Semester.academic_unit_id == unit_id)
        .order_by(Semester.start_date.desc(), Semester.id.desc())
        .all()
    )


def create_unit_semester(
    db: Session,
    unit_id: int,
    admin: User,
    payload: UnitSemesterCreate,
) -> Semester:
    """Create a semester scoped to unit_id without requiring legacy teacher ownership."""
    require_admin_unit_scope(db, unit_id, admin)
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Semester name cannot be empty.",
        )

    semester = Semester(
        name=clean_name,
        academic_year=payload.academic_year.strip(),
        start_date=payload.start_date,
        end_date=payload.end_date,
        status=payload.status,
        program=payload.program.strip() if payload.program else None,
        teacher_id=None,
        academic_unit_id=unit_id,
    )
    db.add(semester)
    db.commit()
    db.refresh(semester)
    return semester


def list_unit_classes(db: Session, unit_id: int, admin: User) -> List[Class]:
    """List classes belonging to unit_id after enforcing Admin unit scope."""
    require_admin_unit_scope(db, unit_id, admin)
    return (
        db.query(Class)
        .filter(Class.academic_unit_id == unit_id)
        .order_by(Class.created_at.desc(), Class.id.desc())
        .all()
    )


def create_unit_class(
    db: Session,
    unit_id: int,
    admin: User,
    payload: UnitClassCreate,
) -> Class:
    """Create a class inside unit_id after enforcing Admin unit scope."""
    require_admin_unit_scope(db, unit_id, admin)
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Class name cannot be empty.",
        )

    semester_id = None
    if payload.semester_id is not None:
        sem = (
            db.query(Semester)
            .filter(
                Semester.id == payload.semester_id,
                Semester.academic_unit_id == unit_id,
            )
            .first()
        )
        if not sem:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Semester does not exist within this academic unit.",
            )
        semester_id = sem.id

    join_code = None
    for _ in range(10):
        candidate = generate_join_code()
        if not db.query(Class).filter(Class.join_code == candidate).first():
            join_code = candidate
            break
    if not join_code:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate a unique join code.",
        )

    cls = Class(
        name=clean_name,
        description=payload.description.strip() if payload.description else None,
        join_code=join_code,
        teacher_id=None,
        semester_id=semester_id,
        academic_unit_id=unit_id,
    )
    db.add(cls)
    db.commit()
    db.refresh(cls)
    return cls


def list_class_subjects_for_admin(db: Session, class_id: int, admin: User) -> List[Subject]:
    """List subjects in class_id for a scoped Admin."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)
    return (
        db.query(Subject)
        .filter(Subject.class_id == class_id)
        .order_by(Subject.id.asc())
        .all()
    )


def create_class_subject_for_admin(
    db: Session,
    class_id: int,
    admin: User,
    name: str,
) -> Subject:
    """Create a subject inside class_id after enforcing Admin unit scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Subject name cannot be empty.",
        )

    existing = (
        db.query(Subject)
        .filter(
            Subject.class_id == class_id,
            func.lower(Subject.name) == clean_name.lower(),
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Subject '{clean_name}' already exists in this class.",
        )

    subject = Subject(name=clean_name, class_id=class_id)
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return subject


def assign_or_reassign_subject_teacher(
    db: Session,
    class_id: int,
    subject_id: int,
    payload: AssignSubjectTeacherRequest,
    admin: User,
) -> ClassSubjectTeacher:
    """
    Assigns or reassigns the single responsible Teacher for (class_id, subject_id).
    Enforces Admin scope on class_id's academic unit and active Teacher role on target user.
    """
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    subject = (
        db.query(Subject)
        .filter(Subject.id == subject_id, Subject.class_id == class_id)
        .first()
    )
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subject not found in the specified class.",
        )

    teacher = db.query(User).filter(User.id == payload.teacher_id).first()
    if not teacher or not teacher.is_active or teacher.role != "teacher":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target user must be an active teacher account.",
        )

    existing = (
        db.query(ClassSubjectTeacher)
        .filter(
            ClassSubjectTeacher.class_id == class_id,
            ClassSubjectTeacher.subject_id == subject_id,
        )
        .first()
    )
    if existing:
        existing.teacher_id = teacher.id
        existing.assigned_by_id = admin.id
        record = existing
    else:
        record = ClassSubjectTeacher(
            class_id=class_id,
            subject_id=subject_id,
            teacher_id=teacher.id,
            assigned_by_id=admin.id,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    return record


def serialize_cst(cst: ClassSubjectTeacher) -> ClassSubjectTeacherResponse:
    return ClassSubjectTeacherResponse(
        id=cst.id,
        class_id=cst.class_id,
        class_name=cst.classroom.name if cst.classroom else None,
        subject_id=cst.subject_id,
        subject_name=cst.subject.name if cst.subject else None,
        teacher_id=cst.teacher_id,
        teacher_name=cst.teacher.full_name if cst.teacher else None,
        teacher_email=cst.teacher.email if cst.teacher else None,
        assigned_by_id=cst.assigned_by_id,
        created_at=cst.created_at,
        updated_at=cst.updated_at,
    )


def create_academic_unit(
    db: Session,
    admin: User,
    payload: AcademicUnitCreate,
) -> AcademicUnit:
    """Create a child Department under a School governed by the Admin."""
    if payload.parent_unit_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Top-level academic units cannot be created via this endpoint.",
        )

    parent = require_admin_unit_scope(db, payload.parent_unit_id, admin)
    if parent.unit_type != "school":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Child academic units can only be created under a school.",
        )
    if payload.unit_type != "department":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only department units can be created under a school.",
        )

    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Academic unit name cannot be empty.",
        )
    clean_code = payload.code.strip() if payload.code and payload.code.strip() else None

    if (
        db.query(AcademicUnit)
        .filter(
            AcademicUnit.institution_id == parent.institution_id,
            func.lower(AcademicUnit.name) == clean_name.lower(),
        )
        .first()
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Academic unit '{clean_name}' already exists in this institution.",
        )

    if clean_code and (
        db.query(AcademicUnit)
        .filter(
            AcademicUnit.institution_id == parent.institution_id,
            func.lower(AcademicUnit.code) == clean_code.lower(),
        )
        .first()
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Academic unit code '{clean_code}' already exists in this institution.",
        )

    unit = AcademicUnit(
        institution_id=parent.institution_id,
        parent_unit_id=parent.id,
        name=clean_name,
        code=clean_code,
        unit_type="department",
    )
    db.add(unit)
    db.commit()
    db.refresh(unit)
    return unit


def update_academic_unit(
    db: Session,
    unit_id: int,
    admin: User,
    payload: AcademicUnitUpdate,
) -> AcademicUnit:
    """Rename or update code for a scoped academic unit."""
    unit = require_admin_unit_scope(db, unit_id, admin)

    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Academic unit name cannot be empty.",
            )
        dup_name = (
            db.query(AcademicUnit)
            .filter(
                AcademicUnit.institution_id == unit.institution_id,
                func.lower(AcademicUnit.name) == clean_name.lower(),
                AcademicUnit.id != unit.id,
            )
            .first()
        )
        if dup_name:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Academic unit '{clean_name}' already exists in this institution.",
            )
        unit.name = clean_name

    if payload.code is not None:
        clean_code = payload.code.strip() if payload.code.strip() else None
        if clean_code:
            dup_code = (
                db.query(AcademicUnit)
                .filter(
                    AcademicUnit.institution_id == unit.institution_id,
                    func.lower(AcademicUnit.code) == clean_code.lower(),
                    AcademicUnit.id != unit.id,
                )
                .first()
            )
            if dup_code:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Academic unit code '{clean_code}' already exists in this institution.",
                )
        unit.code = clean_code

    db.commit()
    db.refresh(unit)
    return unit


def _teacher_unit_assignment_counts(db: Session, unit_id: int) -> dict[int, int]:
    rows = (
        db.query(ClassSubjectTeacher.teacher_id, func.count(ClassSubjectTeacher.id))
        .join(Class, Class.id == ClassSubjectTeacher.class_id)
        .filter(Class.academic_unit_id == unit_id)
        .group_by(ClassSubjectTeacher.teacher_id)
        .all()
    )
    return {row[0]: int(row[1]) for row in rows}


def list_unit_teachers(
    db: Session,
    unit_id: int,
    admin: User,
    active_only: bool = False,
) -> List[InstitutionalTeacherResponse]:
    """List teacher accounts visible to an Admin scoped to unit_id."""
    require_admin_unit_scope(db, unit_id, admin)
    query = db.query(User).filter(User.role == "teacher")
    if active_only:
        query = query.filter(User.is_active.is_(True))
    teachers = query.order_by(User.full_name.asc(), User.id.asc()).all()
    counts = _teacher_unit_assignment_counts(db, unit_id)
    return [
        InstitutionalTeacherResponse(
            id=t.id,
            email=t.email,
            full_name=t.full_name,
            role=t.role,
            is_active=t.is_active,
            assigned_subject_count=counts.get(t.id, 0),
            created_at=t.created_at,
        )
        for t in teachers
    ]


def create_unit_teacher(
    db: Session,
    unit_id: int,
    admin: User,
    payload: TeacherCreateRequest,
) -> InstitutionalTeacherResponse:
    """Create a new Teacher account on behalf of a scoped Admin."""
    require_admin_unit_scope(db, unit_id, admin)
    email_clean = payload.email.strip().lower()
    full_name_clean = payload.full_name.strip()
    if len(full_name_clean) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Teacher full name must be at least 2 characters.",
        )

    if db.query(User).filter(User.email == email_clean).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    teacher = User(
        email=email_clean,
        full_name=full_name_clean,
        hashed_password=hash_password(payload.password),
        role="teacher",
        is_active=True,
    )
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    return InstitutionalTeacherResponse(
        id=teacher.id,
        email=teacher.email,
        full_name=teacher.full_name,
        role=teacher.role,
        is_active=teacher.is_active,
        assigned_subject_count=0,
        created_at=teacher.created_at,
    )


def update_unit_teacher_status(
    db: Session,
    unit_id: int,
    teacher_id: int,
    admin: User,
    payload: TeacherStatusUpdateRequest,
) -> InstitutionalTeacherResponse:
    """Activate or deactivate a Teacher account after verifying Admin unit scope."""
    require_admin_unit_scope(db, unit_id, admin)
    teacher = db.query(User).filter(User.id == teacher_id).first()
    if not teacher:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Teacher account not found.",
        )
    if teacher.role != "teacher":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target account is not a teacher.",
        )

    allowed_unit_ids = set(get_admin_unit_ids(db, admin))
    cst_units = {
        row[0]
        for row in db.query(Class.academic_unit_id)
        .join(ClassSubjectTeacher, ClassSubjectTeacher.class_id == Class.id)
        .filter(ClassSubjectTeacher.teacher_id == teacher.id)
        .all()
    }
    legacy_units = {
        row[0]
        for row in db.query(Class.academic_unit_id)
        .filter(Class.teacher_id == teacher.id)
        .all()
    }
    assigned_unit_ids = cst_units | legacy_units
    in_scope_units = {u for u in assigned_unit_ids if u is not None and u in allowed_unit_ids}
    external_units = {u for u in assigned_unit_ids if u is None or u not in allowed_unit_ids}

    if external_units and not in_scope_units:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Teacher is assigned to academic units outside your authorized scope.",
        )
    if payload.is_active is False and external_units:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cannot deactivate teacher while they have active teaching assignments in "
                "academic units outside your authorized scope. Reassign or unassign those subjects first."
            ),
        )

    teacher.is_active = payload.is_active
    db.commit()
    db.refresh(teacher)
    counts = _teacher_unit_assignment_counts(db, unit_id)
    return InstitutionalTeacherResponse(
        id=teacher.id,
        email=teacher.email,
        full_name=teacher.full_name,
        role=teacher.role,
        is_active=teacher.is_active,
        assigned_subject_count=counts.get(teacher.id, 0),
        created_at=teacher.created_at,
    )


def update_unit_class(
    db: Session,
    class_id: int,
    admin: User,
    payload: UnitClassUpdate,
) -> Class:
    """Update class metadata, semester link, or rotate join code within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    cls = require_admin_class_scope(db, cls, admin)

    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Class name cannot be empty.",
            )
        cls.name = clean_name

    if payload.description is not None:
        cls.description = payload.description.strip() if payload.description.strip() else None

    if payload.semester_id is not None:
        sem = (
            db.query(Semester)
            .filter(
                Semester.id == payload.semester_id,
                Semester.academic_unit_id == cls.academic_unit_id,
            )
            .first()
        )
        if not sem:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Semester does not exist within this class's academic unit.",
            )
        cls.semester_id = sem.id

    if payload.regenerate_join_code:
        new_code = None
        for _ in range(10):
            candidate = generate_join_code()
            if not db.query(Class).filter(Class.join_code == candidate, Class.id != cls.id).first():
                new_code = candidate
                break
        if not new_code:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to generate a unique join code.",
            )
        cls.join_code = new_code

    db.commit()
    db.refresh(cls)
    return cls


def update_class_subject_for_admin(
    db: Session,
    class_id: int,
    subject_id: int,
    admin: User,
    payload: UnitSubjectUpdate,
) -> Subject:
    """Rename a subject inside class_id within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    subject = (
        db.query(Subject)
        .filter(Subject.id == subject_id, Subject.class_id == class_id)
        .first()
    )
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subject not found in the specified class.",
        )

    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Subject name cannot be empty.",
        )

    dup = (
        db.query(Subject)
        .filter(
            Subject.class_id == class_id,
            func.lower(Subject.name) == clean_name.lower(),
            Subject.id != subject.id,
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Subject '{clean_name}' already exists in this class.",
        )

    subject.name = clean_name
    db.commit()
    db.refresh(subject)
    return subject


def delete_class_subject_for_admin(
    db: Session,
    class_id: int,
    subject_id: int,
    admin: User,
) -> None:
    """Delete a subject inside class_id within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    subject = (
        db.query(Subject)
        .filter(Subject.id == subject_id, Subject.class_id == class_id)
        .first()
    )
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subject not found in the specified class.",
        )

    db.delete(subject)
    db.commit()


def unassign_subject_teacher(
    db: Session,
    class_id: int,
    subject_id: int,
    admin: User,
) -> None:
    """Remove the assigned teacher from (class_id, subject_id) within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    subject = (
        db.query(Subject)
        .filter(Subject.id == subject_id, Subject.class_id == class_id)
        .first()
    )
    if not subject:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subject not found in the specified class.",
        )

    cst = (
        db.query(ClassSubjectTeacher)
        .filter(
            ClassSubjectTeacher.class_id == class_id,
            ClassSubjectTeacher.subject_id == subject_id,
        )
        .first()
    )
    if not cst:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No teacher is currently assigned to this subject.",
        )

    db.delete(cst)
    db.commit()


def list_class_students_for_admin(
    db: Session,
    class_id: int,
    admin: User,
) -> List[StudentEnrollmentResponse]:
    """List students enrolled in class_id within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    rows = (
        db.query(ClassEnrollment, User)
        .join(User, ClassEnrollment.student_id == User.id)
        .filter(ClassEnrollment.class_id == class_id)
        .order_by(ClassEnrollment.enrolled_at.desc(), User.id.asc())
        .all()
    )
    return [
        StudentEnrollmentResponse(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            enrolled_at=enrollment.enrolled_at,
        )
        for enrollment, user in rows
    ]


def enroll_student_in_class_for_admin(
    db: Session,
    class_id: int,
    admin: User,
    payload: AdminEnrollStudentRequest,
) -> StudentEnrollmentResponse:
    """Enroll an existing active Student into class_id within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    student = None
    if payload.student_id is not None:
        student = db.query(User).filter(User.id == payload.student_id).first()
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student account not found.",
            )
        if payload.email and student.email.lower() != payload.email.strip().lower():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provided student_id and email refer to different accounts.",
            )
    elif payload.email is not None:
        student = db.query(User).filter(User.email == payload.email.strip().lower()).first()
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student account not found.",
            )

    if not student or not student.is_active or student.role != "student":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target user must be an active student account.",
        )

    existing = (
        db.query(ClassEnrollment)
        .filter(
            ClassEnrollment.class_id == class_id,
            ClassEnrollment.student_id == student.id,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student is already enrolled in this class.",
        )

    enrollment = ClassEnrollment(class_id=class_id, student_id=student.id)
    db.add(enrollment)
    db.commit()
    db.refresh(enrollment)
    return StudentEnrollmentResponse(
        id=student.id,
        full_name=student.full_name,
        email=student.email,
        enrolled_at=enrollment.enrolled_at,
    )


def remove_student_from_class_for_admin(
    db: Session,
    class_id: int,
    student_id: int,
    admin: User,
) -> None:
    """Remove an enrolled student from class_id within Admin scope."""
    cls = db.query(Class).filter(Class.id == class_id).first()
    require_admin_class_scope(db, cls, admin)

    enrollment = (
        db.query(ClassEnrollment)
        .filter(
            ClassEnrollment.class_id == class_id,
            ClassEnrollment.student_id == student_id,
        )
        .first()
    )
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student is not enrolled in this class.",
        )

    db.delete(enrollment)
    db.commit()
