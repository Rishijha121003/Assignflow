from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, require_teacher, require_class_teacher, require_assignment_teacher
from app.db.session import get_db
from app.models.classroom import Class, ClassEnrollment
from app.models.assignment import Assignment
from app.models.user import User
from app.schemas.policy import (
    ClassPolicyResponse,
    ClassPolicyUpdate,
    EffectivePolicy,
)
from app.services.policy_service import (
    get_or_create_class_policy,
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

    # Scope read access: owning teacher, or students enrolled in the class.
    if current_user.role == "teacher":
        require_class_teacher(db, class_id, current_user)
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
    summary="Update class academic policy defaults (Teacher only)",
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

    if cls.teacher_id != teacher.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only the teacher of this class can modify its policy.",
        )

    policy = get_or_create_class_policy(db, class_id)

    next_require_sign = (
        payload.require_physical_sign
        if payload.require_physical_sign is not None
        else policy.require_physical_sign
    )
    if payload.block_grading_until_verified is True and not next_require_sign:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="block_grading_until_verified cannot be enabled when require_physical_sign is disabled.",
        )

    if payload.require_physical_sign is not None:
        policy.require_physical_sign = payload.require_physical_sign
        if not payload.require_physical_sign and payload.block_grading_until_verified is None:
            policy.block_grading_until_verified = False
    if payload.block_grading_until_verified is not None:
        policy.block_grading_until_verified = payload.block_grading_until_verified
    if payload.allow_late is not None:
        policy.allow_late = payload.allow_late
    if payload.grace_period_minutes is not None:
        policy.grace_period_minutes = payload.grace_period_minutes
    if payload.late_penalty_percent is not None:
        policy.late_penalty_percent = payload.late_penalty_percent
    if payload.resubmission_policy is not None:
        policy.resubmission_policy = payload.resubmission_policy
    if payload.show_public_leaderboard is not None:
        policy.show_public_leaderboard = payload.show_public_leaderboard
    if payload.leaderboard_top_n is not None:
        policy.leaderboard_top_n = payload.leaderboard_top_n

    db.commit()
    db.refresh(policy)
    return policy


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

