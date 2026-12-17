from dataclasses import dataclass
import re
from typing import Optional

from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.institution import AcademicUnit, AdminUnitScope, Institution
from app.models.user import User


class BootstrapAlreadyCompletedError(RuntimeError):
    """Raised when initial institutional bootstrap has already been performed."""


class InstitutionNotBootstrappedError(RuntimeError):
    """Raised when provisioning an Admin before an Institution has been bootstrapped."""


@dataclass(frozen=True)
class BootstrapResult:
    institution: Institution
    root_unit: AcademicUnit
    admin_user: User
    admin_scope: AdminUnitScope


@dataclass(frozen=True)
class AdminProvisionResult:
    admin_user: User
    admin_scopes: list[AdminUnitScope]


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def bootstrap_institution_and_admin(
    db: Session,
    *,
    institution_name: str,
    institution_code: Optional[str] = None,
    root_unit_name: str,
    root_unit_code: Optional[str] = None,
    root_unit_type: str = "school",
    admin_email: str,
    admin_full_name: str,
    admin_password: str,
) -> BootstrapResult:
    """
    Controlled, one-time initialization of the singleton Institution, initial
    AcademicUnit, and first scoped Admin account. Fails closed if an Institution
    or any Admin account already exists.
    """
    if db.query(Institution).first() is not None:
        raise BootstrapAlreadyCompletedError("Bootstrap refused: Institution already exists.")

    if db.query(User).filter(User.role == "admin").first() is not None:
        raise BootstrapAlreadyCompletedError("Bootstrap refused: An Admin account already exists.")

    inst_name_clean = institution_name.strip()
    inst_code_clean = institution_code.strip() if institution_code and institution_code.strip() else None
    unit_name_clean = root_unit_name.strip()
    unit_code_clean = root_unit_code.strip() if root_unit_code and root_unit_code.strip() else None
    unit_type_clean = root_unit_type.strip().lower()
    email_clean = admin_email.strip().lower()
    full_name_clean = admin_full_name.strip()

    if not inst_name_clean:
        raise ValueError("Institution name is required.")
    if not unit_name_clean:
        raise ValueError("Root academic unit name is required.")
    if unit_type_clean not in ("school", "department"):
        raise ValueError("root_unit_type must be 'school' or 'department'.")
    if not _EMAIL_RE.match(email_clean):
        raise ValueError("A valid admin email address is required.")
    if len(full_name_clean) < 2:
        raise ValueError("Admin full name must be at least 2 characters.")
    if not admin_password or len(admin_password) < 8:
        raise ValueError("Admin password must be at least 8 characters.")

    if db.query(User).filter(User.email == email_clean).first() is not None:
        raise ValueError("A user account with this email already exists.")

    institution = Institution(
        name=inst_name_clean,
        code=inst_code_clean,
        is_singleton=True,
    )
    db.add(institution)
    db.flush()

    root_unit = AcademicUnit(
        institution_id=institution.id,
        parent_unit_id=None,
        name=unit_name_clean,
        code=unit_code_clean,
        unit_type=unit_type_clean,
    )
    db.add(root_unit)
    db.flush()

    admin_user = User(
        email=email_clean,
        full_name=full_name_clean,
        hashed_password=hash_password(admin_password),
        role="admin",
        is_active=True,
    )
    db.add(admin_user)
    db.flush()

    admin_scope = AdminUnitScope(
        admin_user_id=admin_user.id,
        academic_unit_id=root_unit.id,
    )
    db.add(admin_scope)

    db.commit()
    db.refresh(institution)
    db.refresh(root_unit)
    db.refresh(admin_user)
    db.refresh(admin_scope)

    return BootstrapResult(
        institution=institution,
        root_unit=root_unit,
        admin_user=admin_user,
        admin_scope=admin_scope,
    )


def provision_admin_account(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str,
    academic_unit_ids: list[int],
) -> AdminProvisionResult:
    """
    Controlled operator/CLI provisioning for additional Admin accounts with
    explicit AcademicUnit scopes. Never exposed via public HTTP registration.
    """
    institution = db.query(Institution).first()
    if institution is None:
        raise InstitutionNotBootstrappedError("Institution has not been bootstrapped yet.")

    unique_unit_ids: list[int] = []
    seen_units: set[int] = set()
    for uid in academic_unit_ids or []:
        if not isinstance(uid, int) or uid <= 0:
            raise ValueError("Academic unit IDs must be positive integers.")
        if uid not in seen_units:
            seen_units.add(uid)
            unique_unit_ids.append(uid)

    if not unique_unit_ids:
        raise ValueError("At least one academic_unit_id is required.")

    units = (
        db.query(AcademicUnit)
        .filter(
            AcademicUnit.id.in_(unique_unit_ids),
            AcademicUnit.institution_id == institution.id,
        )
        .all()
    )
    found_ids = {u.id for u in units}
    missing_ids = [uid for uid in unique_unit_ids if uid not in found_ids]
    if missing_ids:
        raise ValueError(f"Invalid or out-of-institution academic unit ID(s): {missing_ids}")

    email_clean = email.strip().lower()
    full_name_clean = full_name.strip()
    if not _EMAIL_RE.match(email_clean):
        raise ValueError("A valid admin email address is required.")
    if len(full_name_clean) < 2:
        raise ValueError("Admin full name must be at least 2 characters.")
    if not password or len(password) < 8:
        raise ValueError("Admin password must be at least 8 characters.")
    if db.query(User).filter(User.email == email_clean).first() is not None:
        raise ValueError("A user account with this email already exists.")

    admin_user = User(
        email=email_clean,
        full_name=full_name_clean,
        hashed_password=hash_password(password),
        role="admin",
        is_active=True,
    )
    db.add(admin_user)
    db.flush()

    scopes: list[AdminUnitScope] = []
    for uid in unique_unit_ids:
        scope = AdminUnitScope(
            admin_user_id=admin_user.id,
            academic_unit_id=uid,
        )
        db.add(scope)
        scopes.append(scope)

    db.commit()
    db.refresh(admin_user)
    for scope in scopes:
        db.refresh(scope)

    return AdminProvisionResult(admin_user=admin_user, admin_scopes=scopes)


def grant_admin_unit_scope(
    db: Session,
    *,
    admin_email: str,
    academic_unit_id: int,
) -> AdminUnitScope:
    """
    Idempotently grant an additional AcademicUnit scope to an existing active Admin.
    """
    institution = db.query(Institution).first()
    if institution is None:
        raise InstitutionNotBootstrappedError("Institution has not been bootstrapped yet.")

    email_clean = admin_email.strip().lower()
    admin_user = (
        db.query(User)
        .filter(User.email == email_clean, User.role == "admin", User.is_active.is_(True))
        .first()
    )
    if admin_user is None:
        raise ValueError("No active Admin account found for that email.")

    unit = (
        db.query(AcademicUnit)
        .filter(AcademicUnit.id == academic_unit_id, AcademicUnit.institution_id == institution.id)
        .first()
    )
    if unit is None:
        raise ValueError(f"Academic unit {academic_unit_id} does not exist in this institution.")

    existing = (
        db.query(AdminUnitScope)
        .filter(
            AdminUnitScope.admin_user_id == admin_user.id,
            AdminUnitScope.academic_unit_id == unit.id,
        )
        .first()
    )
    if existing is not None:
        return existing

    scope = AdminUnitScope(
        admin_user_id=admin_user.id,
        academic_unit_id=unit.id,
    )
    db.add(scope)
    db.commit()
    db.refresh(scope)
    return scope
