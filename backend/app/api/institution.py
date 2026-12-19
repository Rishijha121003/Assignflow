from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.classes import serialize_class
from app.api.semesters import serialize_semester
from app.core.auth import (
    get_current_user,
    require_admin,
    require_admin_class_scope,
    require_admin_or_teacher,
    require_teacher,
)
from app.db.session import get_db
from app.models.classroom import Class
from app.models.institution import ClassSubjectTeacher
from app.models.user import User
from app.schemas.classroom import ClassResponse, StudentEnrollmentResponse, SubjectResponse
from app.schemas.institution import (
    AcademicUnitCreate,
    AcademicUnitResponse,
    AcademicUnitUpdate,
    AdminEnrollStudentRequest,
    AssignSubjectTeacherRequest,
    ClassSubjectTeacherResponse,
    InstitutionOverviewResponse,
    InstitutionResponse,
    InstitutionalTeacherResponse,
    SecurityAuditLogPageResponse,
    SecurityAuditLogResponse,
    TeacherCreateRequest,
    TeacherInviteRequest,
    TeacherStatusUpdateRequest,
    UnitClassCreate,
    UnitClassUpdate,
    UnitSemesterCreate,
    UnitSubjectCreate,
    UnitSubjectUpdate,
    VerifiedStudentCreateRequest,
    VerifiedStudentResponse,
)
from app.schemas.policy import ClassPolicyResponse, ClassPolicyUpdate
from app.schemas.semester import SemesterResponse
from app.services.policy_service import apply_class_policy_update, get_class_policy as get_class_policy_row
from app.services.institution_service import (
    assign_or_reassign_subject_teacher,
    create_academic_unit,
    create_class_subject_for_admin,
    create_unit_class,
    create_unit_semester,
    create_unit_teacher,
    create_unit_verified_student,
    delete_class_subject_for_admin,
    enroll_student_in_class_for_admin,
    get_institution,
    list_admin_academic_units,
    list_class_students_for_admin,
    list_class_subjects_for_admin,
    list_scoped_security_audit_logs,
    list_unit_classes,
    list_unit_semesters,
    list_unit_teachers,
    list_unit_verified_students,
    list_visible_academic_units,
    reinvite_unit_teacher,
    remove_student_from_class_for_admin,
    revoke_unit_teacher_invite,
    revoke_unit_verified_student,
    serialize_cst,
    unassign_subject_teacher,
    update_academic_unit,
    update_class_subject_for_admin,
    update_unit_class,
    update_unit_teacher_status,
)

router = APIRouter(prefix="/institution", tags=["institution"])


@router.get(
    "",
    response_model=InstitutionOverviewResponse,
    summary="Get institution identity and caller-scoped academic units",
)
def get_institution_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inst = get_institution(db)
    units = list_visible_academic_units(db, current_user)
    return InstitutionOverviewResponse(
        institution=InstitutionResponse.model_validate(inst) if inst else None,
        academic_units=[AcademicUnitResponse.model_validate(u) for u in units],
    )


@router.get(
    "/units",
    response_model=List[AcademicUnitResponse],
    summary="List academic units in the current Admin's scope",
)
def list_scoped_units(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    units = list_admin_academic_units(db, admin)
    return [AcademicUnitResponse.model_validate(u) for u in units]


@router.post(
    "/units",
    response_model=AcademicUnitResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a child Department under a scoped School (Admin only)",
)
def create_scoped_unit(
    payload: AcademicUnitCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    unit = create_academic_unit(db, admin, payload)
    return AcademicUnitResponse.model_validate(unit)


@router.patch(
    "/units/{unit_id}",
    response_model=AcademicUnitResponse,
    summary="Update a scoped academic unit (Admin only)",
)
def update_scoped_unit(
    unit_id: int,
    payload: AcademicUnitUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    unit = update_academic_unit(db, unit_id, admin, payload)
    return AcademicUnitResponse.model_validate(unit)


@router.get(
    "/units/{unit_id}/teachers",
    response_model=List[InstitutionalTeacherResponse],
    summary="List teacher accounts for a scoped academic unit (Admin only)",
)
def list_scoped_unit_teachers(
    unit_id: int,
    active_only: bool = False,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return list_unit_teachers(db, unit_id, admin, active_only=active_only)


@router.post(
    "/units/{unit_id}/teachers",
    response_model=InstitutionalTeacherResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create or invite a teacher account within a scoped academic unit (Admin only)",
)
def create_scoped_unit_teacher(
    unit_id: int,
    payload: TeacherCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return create_unit_teacher(db, unit_id, admin, payload)


@router.post(
    "/units/{unit_id}/teachers/invite",
    response_model=InstitutionalTeacherResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Invite a teacher account with a single-use expiring activation link (Admin only)",
)
def invite_scoped_unit_teacher(
    unit_id: int,
    payload: TeacherInviteRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return create_unit_teacher(
        db,
        unit_id,
        admin,
        TeacherCreateRequest(email=payload.email, full_name=payload.full_name, password=None),
    )


@router.post(
    "/units/{unit_id}/teachers/{teacher_id}/reinvite",
    response_model=InstitutionalTeacherResponse,
    summary="Re-issue a single-use activation link for an invited teacher (Admin only)",
)
def reinvite_scoped_unit_teacher(
    unit_id: int,
    teacher_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return reinvite_unit_teacher(db, unit_id, teacher_id, admin)


@router.post(
    "/units/{unit_id}/teachers/{teacher_id}/revoke-invite",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke unused invitation links for an invited teacher (Admin only)",
)
def revoke_scoped_unit_teacher_invite(
    unit_id: int,
    teacher_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    revoke_unit_teacher_invite(db, unit_id, teacher_id, admin)


@router.get(
    "/units/{unit_id}/student-roster",
    response_model=List[VerifiedStudentResponse],
    summary="List verified student roster records inside a scoped academic unit (Admin only)",
)
def list_scoped_unit_student_roster(
    unit_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return [VerifiedStudentResponse.model_validate(r) for r in list_unit_verified_students(db, unit_id, admin)]


@router.post(
    "/units/{unit_id}/student-roster",
    response_model=VerifiedStudentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a student to the verified institutional roster (Admin only)",
)
def create_scoped_unit_student_roster(
    unit_id: int,
    payload: VerifiedStudentCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    record = create_unit_verified_student(db, unit_id, admin, payload)
    return VerifiedStudentResponse.model_validate(record)


@router.delete(
    "/units/{unit_id}/student-roster/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke a pending verified student roster record (Admin only)",
)
def revoke_scoped_unit_student_roster(
    unit_id: int,
    record_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    revoke_unit_verified_student(db, unit_id, record_id, admin)


@router.patch(
    "/units/{unit_id}/teachers/{teacher_id}/status",
    response_model=InstitutionalTeacherResponse,
    summary="Activate or deactivate a teacher account (Admin only)",
)
def update_scoped_unit_teacher_status(
    unit_id: int,
    teacher_id: int,
    payload: TeacherStatusUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return update_unit_teacher_status(db, unit_id, teacher_id, admin, payload)


@router.get(
    "/units/{unit_id}/semesters",
    response_model=List[SemesterResponse],
    summary="List semesters in a scoped academic unit (Admin only)",
)
def list_scoped_unit_semesters(
    unit_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    semesters = list_unit_semesters(db, unit_id, admin)
    return [serialize_semester(s, db) for s in semesters]


@router.post(
    "/units/{unit_id}/semesters",
    response_model=SemesterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a semester inside a scoped academic unit (Admin only)",
)
def create_scoped_unit_semester(
    unit_id: int,
    payload: UnitSemesterCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    semester = create_unit_semester(db, unit_id, admin, payload)
    return serialize_semester(semester, db)


@router.get(
    "/units/{unit_id}/classes",
    response_model=List[ClassResponse],
    summary="List classes in a scoped academic unit (Admin only)",
)
def list_scoped_unit_classes(
    unit_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    classes = list_unit_classes(db, unit_id, admin)
    return [serialize_class(c, db) for c in classes]


@router.post(
    "/units/{unit_id}/classes",
    response_model=ClassResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a class inside a scoped academic unit (Admin only)",
)
def create_scoped_unit_class(
    unit_id: int,
    payload: UnitClassCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    cls = create_unit_class(db, unit_id, admin, payload)
    return serialize_class(cls, db)


@router.patch(
    "/classes/{class_id}",
    response_model=ClassResponse,
    summary="Update a scoped class or rotate join code (Admin only)",
)
def update_scoped_unit_class(
    class_id: int,
    payload: UnitClassUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    cls = update_unit_class(db, class_id, admin, payload)
    return serialize_class(cls, db)


@router.get(
    "/classes/{class_id}/subjects",
    response_model=List[SubjectResponse],
    summary="List subjects in a scoped class (Admin only)",
)
def list_scoped_class_subjects(
    class_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return list_class_subjects_for_admin(db, class_id, admin)


@router.post(
    "/classes/{class_id}/subjects",
    response_model=SubjectResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a subject in a scoped class (Admin only)",
)
def create_scoped_class_subject(
    class_id: int,
    payload: UnitSubjectCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return create_class_subject_for_admin(db, class_id, admin, payload.name)


@router.patch(
    "/classes/{class_id}/subjects/{subject_id}",
    response_model=SubjectResponse,
    summary="Rename a subject inside a scoped class (Admin only)",
)
def update_scoped_class_subject(
    class_id: int,
    subject_id: int,
    payload: UnitSubjectUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return update_class_subject_for_admin(db, class_id, subject_id, admin, payload)


@router.delete(
    "/classes/{class_id}/subjects/{subject_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a subject inside a scoped class (Admin only)",
)
def delete_scoped_class_subject(
    class_id: int,
    subject_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    delete_class_subject_for_admin(db, class_id, subject_id, admin)


@router.put(
    "/classes/{class_id}/subjects/{subject_id}/teacher",
    response_model=ClassSubjectTeacherResponse,
    summary="Assign or reassign the sole Teacher for a class-subject combination (Admin only)",
)
def assign_subject_teacher_endpoint(
    class_id: int,
    subject_id: int,
    payload: AssignSubjectTeacherRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    record = assign_or_reassign_subject_teacher(db, class_id, subject_id, payload, admin)
    return serialize_cst(record)


@router.delete(
    "/classes/{class_id}/subjects/{subject_id}/teacher",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Unassign the Teacher from a class-subject combination (Admin only)",
)
def unassign_subject_teacher_endpoint(
    class_id: int,
    subject_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    unassign_subject_teacher(db, class_id, subject_id, admin)


@router.get(
    "/classes/{class_id}/students",
    response_model=List[StudentEnrollmentResponse],
    summary="List students enrolled in a scoped class (Admin only)",
)
def list_scoped_class_students(
    class_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return list_class_students_for_admin(db, class_id, admin)


@router.post(
    "/classes/{class_id}/students",
    response_model=StudentEnrollmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Enroll an active student in a scoped class (Admin only)",
)
def enroll_scoped_class_student(
    class_id: int,
    payload: AdminEnrollStudentRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return enroll_student_in_class_for_admin(db, class_id, admin, payload)


@router.delete(
    "/classes/{class_id}/students/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a student enrollment from a scoped class (Admin only)",
)
def remove_scoped_class_student(
    class_id: int,
    student_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    remove_student_from_class_for_admin(db, class_id, student_id, admin)


@router.get(
    "/classes/{class_id}/teacher-assignments",
    response_model=List[ClassSubjectTeacherResponse],
    summary="List class-subject teacher assignments (scoped Admin or assigned Teacher)",
)
def list_class_teacher_assignments(
    class_id: int,
    current_user: User = Depends(require_admin_or_teacher),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if current_user.role == "admin":
        require_admin_class_scope(db, cls, current_user)
        rows = (
            db.query(ClassSubjectTeacher)
            .filter(ClassSubjectTeacher.class_id == class_id)
            .order_by(ClassSubjectTeacher.subject_id.asc())
            .all()
        )
        return [serialize_cst(r) for r in rows]

    # Teacher: fail closed unless assigned to at least one subject in class_id, and return only own subjects
    rows = (
        db.query(ClassSubjectTeacher)
        .filter(
            ClassSubjectTeacher.class_id == class_id,
            ClassSubjectTeacher.teacher_id == current_user.id,
        )
        .order_by(ClassSubjectTeacher.subject_id.asc())
        .all()
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not assigned to any subject in this class.",
        )
    return [serialize_cst(r) for r in rows]


@router.get(
    "/teaching-assignments",
    response_model=List[ClassSubjectTeacherResponse],
    summary="List all (class, subject) assignments for the current Teacher",
)
def list_my_teaching_assignments(
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ClassSubjectTeacher)
        .filter(ClassSubjectTeacher.teacher_id == teacher.id)
        .order_by(ClassSubjectTeacher.class_id.asc(), ClassSubjectTeacher.subject_id.asc())
        .all()
    )
    return [serialize_cst(r) for r in rows]


def _get_admin_scoped_class_or_404(db: Session, class_id: int, admin: User) -> Class:
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Class with ID {class_id} not found.",
        )
    return require_admin_class_scope(db, cls, admin)


@router.get(
    "/classes/{class_id}/policy",
    response_model=ClassPolicyResponse,
    summary="Read institutional class policy defaults (Scoped Admin)",
)
def get_admin_class_policy(
    class_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _get_admin_scoped_class_or_404(db, class_id, admin)
    policy = get_class_policy_row(db, class_id)
    if not policy:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No policy configured for this class yet.",
        )
    return policy


@router.put(
    "/classes/{class_id}/policy",
    response_model=ClassPolicyResponse,
    summary="Configure institutional class policy defaults (Scoped Admin)",
)
def update_admin_class_policy(
    class_id: int,
    payload: ClassPolicyUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _get_admin_scoped_class_or_404(db, class_id, admin)
    return apply_class_policy_update(db, class_id, payload)


@router.get(
    "/audit-logs",
    response_model=SecurityAuditLogPageResponse,
    summary="Read scoped security audit events (Admin only, append-only)",
)
def get_security_audit_logs(
    event_type: Optional[str] = Query(None, max_length=64),
    outcome: Optional[str] = Query(None, pattern="^(success|failure|denied)$"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    items, total = list_scoped_security_audit_logs(
        db,
        admin,
        event_type=event_type,
        outcome=outcome,
        limit=limit,
        offset=offset,
    )
    return SecurityAuditLogPageResponse(
        items=[SecurityAuditLogResponse.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )
