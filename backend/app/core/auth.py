from typing import List, Optional, TYPE_CHECKING
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User
from app.models.classroom import Class, ClassEnrollment
from app.models.semester import Semester
from app.models.institution import AcademicUnit, AdminUnitScope, ClassSubjectTeacher

if TYPE_CHECKING:
    from app.models.assignment import Assignment


VALID_USER_ROLES = frozenset({"admin", "teacher", "student"})


def extract_token_from_request(request: Request) -> Optional[str]:
    """
    Extracts JWT access token from:
    1. Authorization header ('Bearer <token>')
    2. HttpOnly cookie (named settings.COOKIE_NAME, e.g. 'access_token')
    """
    # 1. Check Authorization Bearer header first (for explicit token passed by API client)
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header[7:].strip()

    # 2. Check HttpOnly cookie (primary browser mechanism against XSS)
    cookie_token = request.cookies.get(settings.COOKIE_NAME)
    if cookie_token:
        # Strip any accidental 'Bearer ' prefix in cookie value
        if cookie_token.startswith("Bearer "):
            return cookie_token[7:].strip()
        return cookie_token.strip()

    return None


async def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """
    Dependency that authenticates the user via JWT cookie or Authorization header.
    Returns the active User instance or raises HTTP 401 Unauthorized.
    """
    token = extract_token_from_request(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id_str = payload.get("sub")
    try:
        user_id = int(user_id_str)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token subject.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


def require_role(allowed_roles: List[str]):
    """
    Dependency factory that enforces role-based access control (RBAC).
    Raises HTTP 403 Forbidden if current_user.role is not in allowed_roles.
    """
    def role_dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: {current_user.role.capitalize()} role is not authorized for this operation.",
            )
        return current_user

    return role_dependency


# Common role dependencies
require_admin = require_role(["admin"])
require_teacher = require_role(["teacher"])
require_student = require_role(["student"])
require_admin_or_teacher = require_role(["admin", "teacher"])
require_authenticated = get_current_user


def get_admin_unit_ids(db: Session, user: Optional[User]) -> List[int]:
    """
    Return all AcademicUnit IDs governed by an active Admin user:
    - directly assigned AdminUnitScope units, plus
    - any child AcademicUnit whose parent_unit_id is one of the Admin's directly assigned 'school' units.
    """
    if user is None or not user.is_active or user.role != "admin":
        return []
    direct_rows = (
        db.query(AcademicUnit.id, AcademicUnit.unit_type)
        .join(AdminUnitScope, AdminUnitScope.academic_unit_id == AcademicUnit.id)
        .filter(AdminUnitScope.admin_user_id == user.id)
        .all()
    )
    unit_ids = {row[0] for row in direct_rows}
    school_ids = [row[0] for row in direct_rows if row[1] == "school"]
    if school_ids:
        child_rows = (
            db.query(AcademicUnit.id)
            .filter(AcademicUnit.parent_unit_id.in_(school_ids))
            .all()
        )
        unit_ids.update(row[0] for row in child_rows)
    return sorted(unit_ids)


def require_admin_unit_scope(
    db: Session,
    academic_unit_id: Optional[int],
    admin: Optional[User],
) -> AcademicUnit:
    """
    Fail-closed verification that the caller is an active Admin scoped to academic_unit_id
    (either directly or via a parent School in their AdminUnitScope).
    """
    if admin is None or not admin.is_active or admin.role != "admin" or academic_unit_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have administrative scope for this academic unit.",
        )

    allowed_ids = get_admin_unit_ids(db, admin)
    if academic_unit_id not in allowed_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have administrative scope for this academic unit.",
        )

    unit = db.query(AcademicUnit).filter(AcademicUnit.id == academic_unit_id).first()
    if not unit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have administrative scope for this academic unit.",
        )
    return unit


def require_admin_class_scope(
    db: Session,
    cls: Optional[Class],
    admin: Optional[User],
) -> Class:
    """
    Fail-closed verification that the class belongs to an AcademicUnit within the Admin's scope.
    Rejects unscoped legacy classes (academic_unit_id=None).
    """
    if cls is None or cls.academic_unit_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have administrative scope for this class.",
        )
    require_admin_unit_scope(db, cls.academic_unit_id, admin)
    return cls


def require_admin_semester_scope(
    db: Session,
    semester: Optional[Semester],
    admin: Optional[User],
) -> Semester:
    """
    Fail-closed verification that the semester belongs to an AcademicUnit within the Admin's scope.
    """
    if semester is None or semester.academic_unit_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have administrative scope for this semester.",
        )
    require_admin_unit_scope(db, semester.academic_unit_id, admin)
    return semester


def is_teacher_assigned_to_class_subject(
    db: Session,
    class_id: int,
    subject_id: int,
    teacher_id: int,
) -> bool:
    """Checks whether teacher_id holds the single ClassSubjectTeacher assignment for (class_id, subject_id)."""
    assignment = (
        db.query(ClassSubjectTeacher)
        .filter(
            ClassSubjectTeacher.class_id == class_id,
            ClassSubjectTeacher.subject_id == subject_id,
            ClassSubjectTeacher.teacher_id == teacher_id,
        )
        .first()
    )
    return assignment is not None


def require_class_subject_teacher(
    db: Session,
    class_id: Optional[int],
    subject_id: Optional[int],
    teacher: Optional[User],
) -> ClassSubjectTeacher:
    """
    Fail-closed verification that an active teacher is assigned to the (class_id, subject_id) pair.
    """
    if (
        teacher is None
        or not teacher.is_active
        or teacher.role != "teacher"
        or class_id is None
        or subject_id is None
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not assigned to this class subject.",
        )

    cst = (
        db.query(ClassSubjectTeacher)
        .filter(
            ClassSubjectTeacher.class_id == class_id,
            ClassSubjectTeacher.subject_id == subject_id,
            ClassSubjectTeacher.teacher_id == teacher.id,
        )
        .first()
    )
    if not cst:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not assigned to this class subject.",
        )
    return cst


def get_teacher_assigned_class_subject_pairs(db: Session, teacher_id: int) -> List[tuple[int, int]]:
    """Returns all (class_id, subject_id) pairs assigned to teacher_id."""
    rows = (
        db.query(ClassSubjectTeacher.class_id, ClassSubjectTeacher.subject_id)
        .filter(ClassSubjectTeacher.teacher_id == teacher_id)
        .all()
    )
    return [(row[0], row[1]) for row in rows]


def require_student_enrolled_in_class(
    db: Session,
    class_id: Optional[int],
    student: Optional[User],
) -> ClassEnrollment:
    """Fail-closed verification that an active student is enrolled in class_id."""
    if student is None or not student.is_active or student.role != "student" or class_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not enrolled in this class.",
        )
    enrollment = (
        db.query(ClassEnrollment)
        .filter(
            ClassEnrollment.class_id == class_id,
            ClassEnrollment.student_id == student.id,
        )
        .first()
    )
    if not enrollment:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not enrolled in this class.",
        )
    return enrollment


def is_institutional_class(cls: Optional[Class]) -> bool:
    """
    Returns True if cls is an institutional class (linked to an AcademicUnit or
    created without a single legacy Class.teacher_id owner).
    """
    return bool(cls is not None and (cls.academic_unit_id is not None or cls.teacher_id is None))


def verify_teacher_can_manage_class_subject(
    db: Session,
    target_class: Class,
    subject_id: Optional[int],
    teacher_id: int,
) -> None:
    """
    Authorizes a teacher to create/edit assignments or resources for (target_class, subject_id):
    - Institutional classes require an explicit ClassSubjectTeacher row matching teacher_id.
    - Legacy 1.0 classes honor ClassSubjectTeacher when present for that subject,
      or otherwise fall back to Class.teacher_id == teacher_id.
    """
    if is_institutional_class(target_class):
        if subject_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Institutional assignments require an assigned class subject.",
            )
        cst = (
            db.query(ClassSubjectTeacher)
            .filter(
                ClassSubjectTeacher.class_id == target_class.id,
                ClassSubjectTeacher.subject_id == subject_id,
                ClassSubjectTeacher.teacher_id == teacher_id,
            )
            .first()
        )
        if not cst:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You are not assigned to teach this subject for this class.",
            )
        return

    if subject_id is not None:
        cst = (
            db.query(ClassSubjectTeacher)
            .filter(
                ClassSubjectTeacher.class_id == target_class.id,
                ClassSubjectTeacher.subject_id == subject_id,
            )
            .first()
        )
        if cst is not None:
            if cst.teacher_id == teacher_id:
                return
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You are not assigned to teach this subject for this class.",
            )

    if target_class.teacher_id == teacher_id:
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: You do not own this class.",
    )


def require_class_teacher(db: Session, class_id: int, teacher: User) -> Class:
    """
    Verifies that the given teacher owns the specified class.
    Raises HTTP 403 Forbidden otherwise; mirrors the ownership check already
    used by the class gradebook export.
    """
    cls = db.query(Class).filter(Class.id == class_id, Class.teacher_id == teacher.id).first()
    if not cls:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not own this class.",
        )
    return cls


def require_assignment_teacher(db: Session, assignment: Optional["Assignment"], teacher: User) -> None:
    """
    Verifies that the teacher may manage the given assignment:
    - For institutional classes (Class.academic_unit_id IS NOT NULL or Class.teacher_id IS NULL),
      ownership is EXCLUSIVELY ClassSubjectTeacher(class_id, subject_id) == teacher.id
      (no fallback to created_by_id).
    - For legacy classes, a ClassSubjectTeacher row (if present) takes precedence;
      otherwise falls back to legacy 1.0 ownership (created_by_id or Class.teacher_id).
    Fails closed (HTTP 403) when assignment or ownership metadata is missing or caller is not a teacher.
    """
    if assignment is None or teacher is None or teacher.role != "teacher":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permission to manage this assignment.",
        )
    cls = (
        db.query(Class).filter(Class.id == assignment.class_id).first()
        if assignment.class_id is not None
        else None
    )
    if is_institutional_class(cls):
        if assignment.subject_id is not None:
            cst = (
                db.query(ClassSubjectTeacher)
                .filter(
                    ClassSubjectTeacher.class_id == assignment.class_id,
                    ClassSubjectTeacher.subject_id == assignment.subject_id,
                    ClassSubjectTeacher.teacher_id == teacher.id,
                )
                .first()
            )
            if cst is not None:
                return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permission to manage this assignment.",
        )

    if assignment.class_id is not None and assignment.subject_id is not None:
        cst = (
            db.query(ClassSubjectTeacher)
            .filter(
                ClassSubjectTeacher.class_id == assignment.class_id,
                ClassSubjectTeacher.subject_id == assignment.subject_id,
            )
            .first()
        )
        if cst is not None:
            if cst.teacher_id == teacher.id:
                return
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You do not have permission to manage this assignment.",
            )
    if getattr(assignment, "created_by_id", None) is not None and assignment.created_by_id == teacher.id:
        return
    if assignment.class_id is not None:
        require_class_teacher(db, assignment.class_id, teacher)
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: You do not have permission to manage this assignment.",
    )


def is_teacher_owner_of_assignment(
    db: Session,
    assignment: Optional["Assignment"],
    teacher_id: int,
) -> bool:
    """
    Returns True iff teacher_id currently owns assignment:
    - Institutional classes require ClassSubjectTeacher(class_id, subject_id) == teacher_id.
    - Legacy classes honor ClassSubjectTeacher when present, else created_by_id / Class.teacher_id.
    """
    if assignment is None or teacher_id is None:
        return False
    cls = (
        db.query(Class).filter(Class.id == assignment.class_id).first()
        if assignment.class_id is not None
        else None
    )
    if is_institutional_class(cls):
        if assignment.subject_id is None:
            return False
        cst = (
            db.query(ClassSubjectTeacher)
            .filter(
                ClassSubjectTeacher.class_id == assignment.class_id,
                ClassSubjectTeacher.subject_id == assignment.subject_id,
                ClassSubjectTeacher.teacher_id == teacher_id,
            )
            .first()
        )
        return cst is not None

    if assignment.class_id is not None and assignment.subject_id is not None:
        cst = (
            db.query(ClassSubjectTeacher)
            .filter(
                ClassSubjectTeacher.class_id == assignment.class_id,
                ClassSubjectTeacher.subject_id == assignment.subject_id,
            )
            .first()
        )
        if cst is not None:
            return cst.teacher_id == teacher_id
    if getattr(assignment, "created_by_id", None) is not None and assignment.created_by_id == teacher_id:
        return True
    if cls is not None and cls.teacher_id == teacher_id:
        return True
    return False


def get_teacher_accessible_assignment_ids(
    db: Session,
    teacher_id: int,
    include_unassigned_legacy: bool = False,
) -> List[int]:
    """
    Returns IDs of assignments currently accessible to teacher_id:
    - For institutional classes (academic_unit_id IS NOT NULL or teacher_id IS NULL),
      accessibility requires ClassSubjectTeacher(class_id, subject_id) == teacher_id.
    - Any assignment whose (class_id, subject_id) has a ClassSubjectTeacher row
      is accessible IFF that row points to teacher_id (revoking reassigned-away assignments).
    - Legacy assignments with no governing ClassSubjectTeacher row fall back to
      created_by_id == teacher_id or Class.teacher_id == teacher_id (and optional
      unassigned legacy records when include_unassigned_legacy=True).
    """
    from app.models.assignment import Assignment

    cst_rows = db.query(
        ClassSubjectTeacher.class_id,
        ClassSubjectTeacher.subject_id,
        ClassSubjectTeacher.teacher_id,
    ).all()
    cst_owner_by_pair = {(row[0], row[1]): row[2] for row in cst_rows}

    institutional_class_ids = {
        row[0]
        for row in db.query(Class.id)
        .filter((Class.academic_unit_id.isnot(None)) | (Class.teacher_id.is_(None)))
        .all()
    }

    owned_class_ids = {
        row[0]
        for row in db.query(Class.id).filter(Class.teacher_id == teacher_id).all()
    }

    rows = db.query(
        Assignment.id,
        Assignment.class_id,
        Assignment.subject_id,
        Assignment.created_by_id,
    ).all()

    accessible_ids: List[int] = []
    for asgn_id, cid, sid, created_by_id in rows:
        if cid is not None and cid in institutional_class_ids:
            if sid is not None and cst_owner_by_pair.get((cid, sid)) == teacher_id:
                accessible_ids.append(asgn_id)
            continue

        if cid is not None and sid is not None and (cid, sid) in cst_owner_by_pair:
            if cst_owner_by_pair[(cid, sid)] == teacher_id:
                accessible_ids.append(asgn_id)
            continue

        if created_by_id == teacher_id or (cid is not None and cid in owned_class_ids):
            accessible_ids.append(asgn_id)
        elif include_unassigned_legacy and created_by_id is None and cid is None:
            accessible_ids.append(asgn_id)

    return accessible_ids


def resolve_authoritative_assignment_teacher_id(
    db: Session,
    assignment: Optional["Assignment"],
) -> Optional[int]:
    """
    Returns the active authoritative teacher ID for notifications/routing:
    - Institutional classes require an active ClassSubjectTeacher row (returns None if unassigned/inactive;
      never falls back to created_by_id or Class.teacher_id).
    - Legacy classes honor ClassSubjectTeacher first when present, else fall back to created_by_id / Class.teacher_id.
    """
    if assignment is None:
        return None

    cls = (
        db.query(Class).filter(Class.id == assignment.class_id).first()
        if assignment.class_id is not None
        else None
    )

    candidate_id: Optional[int] = None
    if is_institutional_class(cls):
        if assignment.subject_id is None:
            return None
        cst = (
            db.query(ClassSubjectTeacher)
            .filter(
                ClassSubjectTeacher.class_id == assignment.class_id,
                ClassSubjectTeacher.subject_id == assignment.subject_id,
            )
            .first()
        )
        if cst is None:
            return None
        candidate_id = cst.teacher_id
    else:
        if assignment.class_id is not None and assignment.subject_id is not None:
            cst = (
                db.query(ClassSubjectTeacher)
                .filter(
                    ClassSubjectTeacher.class_id == assignment.class_id,
                    ClassSubjectTeacher.subject_id == assignment.subject_id,
                )
                .first()
            )
            if cst is not None:
                candidate_id = cst.teacher_id
        if candidate_id is None:
            candidate_id = getattr(assignment, "created_by_id", None)
        if candidate_id is None and cls is not None:
            candidate_id = cls.teacher_id

    if candidate_id is None:
        return None

    active_teacher = (
        db.query(User.id)
        .filter(User.id == candidate_id, User.is_active.is_(True))
        .first()
    )
    return candidate_id if active_teacher is not None else None
