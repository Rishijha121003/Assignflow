from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import (
    get_current_user,
    is_institutional_class,
    require_assignment_teacher,
    require_teacher,
)
from app.db.session import get_db
from app.models.classroom import Class, ClassEnrollment
from app.models.institution import ClassSubjectTeacher
from app.models.assignment import Assignment
from app.models.user import User
from app.schemas.policy import (
    ClassPolicyResponse,
    ClassPolicyUpdate,
    EffectivePolicy,
)
from app.services.policy_service import (
    apply_class_policy_update,
    get_class_policy as get_policy_row,
    resolve_effective_policy,
)

router = APIRouter(prefix="", tags=["policies"])


@router.get(
    "/classes/{class_id}/policy",
    response_model=ClassPolicyResponse,
    summary="Get class academic policy defaults",
)
def get_class_policy(
    class_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Class with ID {class_id} not found.",
        )

    # Scope read access: assigned/owning teacher, or students enrolled in the class.
    if current_user.role == "teacher":
        has_cst = (
            db.query(ClassSubjectTeacher.id)
            .filter(
                ClassSubjectTeacher.class_id == class_id,
                ClassSubjectTeacher.teacher_id == current_user.id,
            )
            .first()
            is not None
        )
        if is_institutional_class(cls):
            if not has_cst:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: You are not assigned to this class.",
                )
        elif cls.teacher_id != current_user.id and not has_cst:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You do not own this class.",
            )
    elif current_user.role == "student":
        is_enrolled = (
            db.query(ClassEnrollment)
            .filter(ClassEnrollment.class_id == class_id, ClassEnrollment.student_id == current_user.id)
            .first()
        )
        if not is_enrolled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not enrolled in this class.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    # Read-only: never create a policy row on GET. 404 until a PUT sets one.
    policy = get_policy_row(db, class_id)
    if not policy:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No policy configured for this class yet.",
        )
    return policy


@router.put(
    "/classes/{class_id}/policy",
    response_model=ClassPolicyResponse,
    summary="Update class academic policy defaults (Teacher only for legacy classes)",
)
def update_class_policy(
    class_id: int,
    payload: ClassPolicyUpdate,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Class with ID {class_id} not found.",
        )

    if is_institutional_class(cls):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Institutional class policies can only be modified by an authorized Admin.",
        )
    if cls.teacher_id != teacher.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only the teacher of this class can modify its policy.",
        )

    return apply_class_policy_update(db, class_id, payload)


@router.get(
    "/assignments/{assignment_id}/effective-policy",
    response_model=EffectivePolicy,
    summary="Get resolved effective academic policy for an assignment",
)
@router.get(
    "/assignments/{assignment_id}/policy",
    response_model=EffectivePolicy,
    summary="Get resolved effective academic policy for an assignment (alias)",
)
def get_effective_policy_endpoint(
    assignment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {assignment_id} not found.",
        )

    if current_user.role == "teacher":
        require_assignment_teacher(db, assignment, current_user)
    elif current_user.role == "student":
        if not assignment.class_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied.",
            )
        is_enrolled = (
            db.query(ClassEnrollment)
            .filter(
                ClassEnrollment.class_id == assignment.class_id,
                ClassEnrollment.student_id == current_user.id,
            )
            .first()
        )
        if not is_enrolled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not enrolled in this class.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    return resolve_effective_policy(db, assignment_id=assignment.id)

