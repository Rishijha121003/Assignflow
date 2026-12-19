from typing import List, Optional, TYPE_CHECKING
from urllib.parse import urlsplit
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User
from app.models.classroom import Class, ClassEnrollment
from app.models.semester import Semester
from app.models.institution import AcademicUnit, AdminUnitScope, ClassSubjectTeacher, Institution
from app.services.auth_security_service import is_jti_revoked, record_security_event

if TYPE_CHECKING:
    from app.models.assignment import Assignment


VALID_USER_ROLES = frozenset({"admin", "teacher", "student"})
_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _is_user_active_and_enabled(user: Optional[User]) -> bool:
    if user is None or not user.is_active:
        return False
    status_val = getattr(user, "account_status", "active")
    return status_val == "active"


def _trusted_origins_for_request(request: Request) -> set[str]:
    trusted: set[str] = set()
    req_origin = f"{request.url.scheme}://{request.url.netloc}".lower().rstrip("/")
    if req_origin:
        trusted.add(req_origin)
    fe_origin = settings.frontend_base_url_effective.lower().rstrip("/")
    if fe_origin:
        parsed_fe = urlsplit(fe_origin)
        if parsed_fe.scheme and parsed_fe.netloc:
            trusted.add(f"{parsed_fe.scheme}://{parsed_fe.netloc}")
    raw_origins = [o.strip() for o in settings.ALLOWED_ORIGINS.split(",") if o.strip()]
    if "*" in raw_origins or not raw_origins:
        trusted.update(
            {
                "http://localhost:8000",
                "http://127.0.0.1:8000",
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "http://localhost:5173",
                "http://127.0.0.1:5173",
            }
        )
    else:
        for origin in raw_origins:
            parsed = urlsplit(origin)
            if parsed.scheme and parsed.netloc:
                trusted.add(f"{parsed.scheme.lower()}://{parsed.netloc.lower()}")
    return trusted


def verify_cookie_csrf(request: Request) -> None:
    """
    Validates Origin/Referer against trusted origins for cookie-authenticated unsafe requests.
    Bearer-header API requests are exempt because browsers never attach Authorization headers cross-site.
    """
    if request.method.upper() not in _UNSAFE_METHODS:
        return
    auth_header = request.headers.get("Authorization") or ""
    if auth_header.startswith("Bearer "):
        return
    if not request.cookies.get(settings.COOKIE_NAME):
        return

    origin = request.headers.get("Origin")
    referer = request.headers.get("Referer")
    candidate = None
    if origin:
        parsed = urlsplit(origin.strip())
        if parsed.scheme and parsed.netloc:
            candidate = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
        else:
            candidate = "__invalid__"
    elif referer:
        parsed = urlsplit(referer.strip())
        if parsed.scheme and parsed.netloc:
            candidate = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
        else:
            candidate = "__invalid__"

    if candidate is None:
        return

    if candidate not in _trusted_origins_for_request(request):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-origin request rejected for cookie-authenticated action.",
        )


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
    Enforces token signature, expiration, jti revocation, token_version match,
    active account_status, and cookie CSRF Origin/Referer validation.
    Returns the active User instance or raises HTTP 401/403.
    """
    verify_cookie_csrf(request)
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

    if is_jti_revoked(db, payload.get("jti")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked. Please log in again.",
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

    if not _is_user_active_and_enabled(user):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token_ver = payload.get("ver", 0)
    try:
        token_ver_int = int(token_ver)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token version.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if token_ver_int != int(getattr(user, "token_version", 0) or 0):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired due to security update. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


def require_role(allowed_roles: List[str]):
    """
    Dependency factory that enforces role-based access control (RBAC).
    Raises HTTP 403 Forbidden if current_user.role is not in allowed_roles.
    """
    def role_dependency(
        request: Request,
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        if current_user.role not in allowed_roles:
            record_security_event(
                db,
                event_type="authorization_denied",
                outcome="denied",
                request=request,
                actor_user_id=current_user.id,
                detail=f"Role '{current_user.role}' denied on {request.url.path}",
            )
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
    if not _is_user_active_and_enabled(user) or user.role != "admin":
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
    if not _is_user_active_and_enabled(admin) or admin.role != "admin" or academic_unit_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have administrative scope for this academic unit.",
        )

    allowed_ids = get_admin_unit_ids(db, admin)
    if academic_unit_id not in allowed_ids:
        record_security_event(
            db,
            event_type="authorization_denied",
            outcome="denied",
            actor_user_id=admin.id,
            detail=f"Admin denied out-of-scope academic unit access (unit_id={academic_unit_id})",
        )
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
        not _is_user_active_and_enabled(teacher)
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


def is_institutional_semester(sem: Optional[Semester]) -> bool:
    """
    Returns True if sem is an institutional semester (linked to an AcademicUnit or
    created without a single legacy Semester.teacher_id owner).
    """
    return bool(sem is not None and (sem.academic_unit_id is not None or sem.teacher_id is None))


def is_institutional_teacher(db: Session, teacher_id: int) -> bool:
    """
    Returns True when the teacher operates inside an institutional context
    (holds ClassSubjectTeacher assignments, or an Institution exists and the
    teacher does not own legacy non-institutional classes).
    """
    has_cst = (
        db.query(ClassSubjectTeacher.id)
        .filter(ClassSubjectTeacher.teacher_id == teacher_id)
        .first()
        is not None
    )
    if has_cst:
        return True
    has_institution = db.query(Institution.id).first() is not None
    if not has_institution:
        return False
    owns_legacy_class = (
        db.query(Class.id)
        .filter(Class.teacher_id == teacher_id, Class.academic_unit_id.is_(None))
        .first()
        is not None
    )
    return not owns_legacy_class


def get_teacher_authorized_assignments_in_class(
    db: Session,
    cls: Class,
    teacher_id: int,
) -> List["Assignment"]:
    """
    Authorizes teacher_id to read class-scoped assignment data (gradebook export,
    Quick Sign grid, semester performance) and returns only assignments belonging
    to subjects owned by teacher_id in cls. Fails closed with HTTP 403.
    """
    from app.models.assignment import Assignment

    assigned_sids = [
        row[0]
        for row in db.query(ClassSubjectTeacher.subject_id)
        .filter(
            ClassSubjectTeacher.class_id == cls.id,
            ClassSubjectTeacher.teacher_id == teacher_id,
        )
        .all()
    ]

    if is_institutional_class(cls):
        if not assigned_sids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied.",
            )
        return (
            db.query(Assignment)
            .filter(
                Assignment.class_id == cls.id,
                Assignment.subject_id.in_(assigned_sids),
            )
            .order_by(Assignment.unit.asc(), Assignment.id.asc())
            .all()
        )

    if cls.teacher_id == teacher_id:
        other_sids = [
            row[0]
            for row in db.query(ClassSubjectTeacher.subject_id)
            .filter(
                ClassSubjectTeacher.class_id == cls.id,
                ClassSubjectTeacher.teacher_id != teacher_id,
            )
            .all()
        ]
        query = db.query(Assignment).filter(Assignment.class_id == cls.id)
        if other_sids:
            query = query.filter(
                (Assignment.subject_id.is_(None)) | (~Assignment.subject_id.in_(other_sids))
            )
        return query.order_by(Assignment.unit.asc(), Assignment.id.asc()).all()

    if assigned_sids:
        return (
            db.query(Assignment)
            .filter(
                Assignment.class_id == cls.id,
                Assignment.subject_id.in_(assigned_sids),
            )
            .order_by(Assignment.unit.asc(), Assignment.id.asc())
            .all()
        )

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied.",
    )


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
