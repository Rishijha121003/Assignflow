from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import is_institutional_class
from app.models.assignment import Assignment
from app.models.classroom import Class
from app.models.policy import ClassPolicy
from app.models.submission import Submission
from app.models.extension import DeadlineExtension
from app.schemas.policy import ClassPolicyUpdate, EffectivePolicy

logger = logging.getLogger("assignflow.policy")


def get_or_create_class_policy(db: Session, class_id: int) -> ClassPolicy:
    """Retrieves or creates default ClassPolicy for a class.

    Only call this on write paths (e.g. policy PUT under an ownership check).
    Read paths must use get_class_policy instead.
    """
    policy = db.query(ClassPolicy).filter(ClassPolicy.class_id == class_id).first()
    if not policy:
        policy = ClassPolicy(
            class_id=class_id,
            require_physical_sign=False,
            block_grading_until_verified=False,
            allow_late=True,
            grace_period_minutes=0,
            late_penalty_percent=0.00,
            resubmission_policy="approval_only",
            show_public_leaderboard=False,
            leaderboard_top_n=10,
        )
        db.add(policy)
        db.commit()
        db.refresh(policy)
    return policy


def get_class_policy(db: Session, class_id: int) -> Optional[ClassPolicy]:
    """Read-only lookup of the class policy. Never creates rows."""
    return db.query(ClassPolicy).filter(ClassPolicy.class_id == class_id).first()


def apply_class_policy_update(
    db: Session,
    class_id: int,
    payload: ClassPolicyUpdate,
) -> ClassPolicy:
    """Validates and persists ClassPolicy updates for a class."""
    policy = get_or_create_class_policy(db, class_id)

    next_require_sign = (
        payload.require_physical_sign
        if payload.require_physical_sign is not None
        else policy.require_physical_sign
    )
    if payload.block_grading_until_verified is True and not next_require_sign:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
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


def resolve_effective_policy(
    db: Session,
    assignment_id: Optional[int] = None,
    class_id: Optional[int] = None,
) -> EffectivePolicy:
    """
    Computes the effective academic policy for an assignment by resolving
    hierarchical precedence:
    1. Assignment-level override (if not NULL)
    2. Class-level policy default (if present)
    3. System defaults
    """
    assignment = None
    if assignment_id:
        assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
        if assignment and assignment.class_id:
            class_id = assignment.class_id

    target_class = db.query(Class).filter(Class.id == class_id).first() if class_id else None
    institutional_class = is_institutional_class(target_class)

    class_policy = None
    if class_id:
        # Read-only resolution: policy rows are created only by the policy PUT,
        # never as a side effect of reads.
        class_policy = get_class_policy(db, class_id)

    # Defaults
    cp_require_physical_sign = class_policy.require_physical_sign if class_policy else False
    cp_block_grading = class_policy.block_grading_until_verified if class_policy else False
    cp_allow_late = class_policy.allow_late if class_policy else True
    cp_grace_period = class_policy.grace_period_minutes if class_policy else 0
    cp_late_penalty = float(class_policy.late_penalty_percent) if class_policy else 0.0
    cp_resubmission = class_policy.resubmission_policy if class_policy else "approval_only"
    cp_show_public_leaderboard = class_policy.show_public_leaderboard if class_policy else False
    cp_leaderboard_top_n = class_policy.leaderboard_top_n if class_policy else 10

    # Overrides (legacy classes/assignments only; Admin-managed ClassPolicy governs institutional classes)
    if not institutional_class and assignment and assignment.override_require_physical_sign is not None:
        eff_require_physical_sign = assignment.override_require_physical_sign
        src_require_physical_sign = "assignment_override"
    else:
        eff_require_physical_sign = cp_require_physical_sign
        src_require_physical_sign = "class_policy"

    if not institutional_class and assignment and assignment.override_block_grading_until_verified is not None:
        eff_block_grading = assignment.override_block_grading_until_verified
        src_block_grading = "assignment_override"
    else:
        eff_block_grading = cp_block_grading
        src_block_grading = "class_policy"

    if not institutional_class and assignment and assignment.override_allow_late is not None:
        eff_allow_late = assignment.override_allow_late
        src_allow_late = "assignment_override"
    else:
        eff_allow_late = cp_allow_late
        src_allow_late = "class_policy"

    if not institutional_class and assignment and assignment.override_grace_period_minutes is not None:
        eff_grace_period = assignment.override_grace_period_minutes
        src_grace_period = "assignment_override"
    else:
        eff_grace_period = cp_grace_period
        src_grace_period = "class_policy"

    if not institutional_class and assignment and assignment.override_late_penalty_percent is not None:
        eff_late_penalty = float(assignment.override_late_penalty_percent)
        src_late_penalty = "assignment_override"
    else:
        eff_late_penalty = cp_late_penalty
        src_late_penalty = "class_policy"

    if not institutional_class and assignment and assignment.override_resubmission_policy is not None:
        eff_resubmission = assignment.override_resubmission_policy
        src_resubmission = "assignment_override"
    else:
        eff_resubmission = cp_resubmission
        src_resubmission = "class_policy"

    # Grading lock cannot be active when physical verification is disabled.
    if not eff_require_physical_sign:
        eff_block_grading = False

    return EffectivePolicy(
        assignment_id=assignment_id,
        class_id=class_id,
        require_physical_sign=eff_require_physical_sign,
        block_grading_until_verified=eff_block_grading,
        allow_late=eff_allow_late,
        grace_period_minutes=eff_grace_period,
        late_penalty_percent=eff_late_penalty,
        resubmission_policy=eff_resubmission,
        show_public_leaderboard=cp_show_public_leaderboard,
        leaderboard_top_n=cp_leaderboard_top_n,
        source_require_physical_sign=src_require_physical_sign,
        source_block_grading_until_verified=src_block_grading,
        source_allow_late=src_allow_late,
        source_grace_period_minutes=src_grace_period,
        source_late_penalty_percent=src_late_penalty,
        source_resubmission_policy=src_resubmission,
    )


@dataclass(frozen=True)
class SubmissionPolicyDecision:
    is_late: bool
    late_minutes: int
    effective_deadline: datetime
    effective_policy: EffectivePolicy
    allow_late: bool
    grace_period_minutes: int
    resubmission_policy: str


def evaluate_submission_attempt(
    db: Session,
    assignment: Assignment,
    student_id: int,
    existing: Optional[Submission],
    now: Optional[datetime] = None,
) -> SubmissionPolicyDecision:
    """
    Shared submission policy evaluator for standard and multi-photo submissions.
    Resolves policy using assignment overrides -> ClassPolicy (if present) -> V1 Assignment fields,
    checks draft status, deadline extensions, grace period, late policy, and resubmission rules.
    """
    current_time = now or datetime.now(timezone.utc)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=timezone.utc)

    if assignment.status == "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot submit work to a draft assignment.",
        )

    target_class = db.query(Class).filter(Class.id == assignment.class_id).first() if assignment.class_id else None
    eff_policy = resolve_effective_policy(db, assignment_id=assignment.id)

    if is_institutional_class(target_class):
        allow_late = eff_policy.allow_late
        grace_period_minutes = eff_policy.grace_period_minutes
        resubmission_policy = eff_policy.resubmission_policy
        synced_policy = eff_policy
    else:
        class_policy = get_class_policy(db, assignment.class_id) if assignment.class_id else None

        allow_late = (
            assignment.override_allow_late
            if assignment.override_allow_late is not None
            else (class_policy.allow_late if class_policy is not None else bool(assignment.allow_late))
        )
        grace_period_minutes = (
            assignment.override_grace_period_minutes
            if assignment.override_grace_period_minutes is not None
            else (
                class_policy.grace_period_minutes
                if class_policy is not None
                else (assignment.grace_period_minutes or 0)
            )
        )
        resubmission_policy = (
            assignment.override_resubmission_policy
            if assignment.override_resubmission_policy is not None
            else (
                class_policy.resubmission_policy
                if class_policy is not None
                else (assignment.resubmission_policy or "approval_only")
            )
        )
        synced_policy = eff_policy.model_copy(
            update={
                "allow_late": allow_late,
                "grace_period_minutes": grace_period_minutes,
                "resubmission_policy": resubmission_policy,
            }
        )

    ext = (
        db.query(DeadlineExtension)
        .filter(
            DeadlineExtension.assignment_id == assignment.id,
            DeadlineExtension.student_id == student_id,
        )
        .first()
    )
    effective_deadline = ext.extended_due_date if ext else assignment.due_date
    if effective_deadline.tzinfo is None:
        effective_deadline = effective_deadline.replace(tzinfo=timezone.utc)
    grace_deadline = effective_deadline + timedelta(minutes=grace_period_minutes)

    late_minutes = 0
    if existing:
        if existing.resubmission_allowed:
            if existing.resubmission_deadline:
                resub_dl = existing.resubmission_deadline
                if resub_dl.tzinfo is None:
                    resub_dl = resub_dl.replace(tzinfo=timezone.utc)
                if current_time > resub_dl:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="The resubmission deadline for this assignment has expired.",
                    )
                is_late = False
            else:
                is_late = current_time > effective_deadline
                if is_late:
                    late_minutes = max(0, int((current_time - effective_deadline).total_seconds() // 60))
        elif resubmission_policy == "until_due":
            if existing.status in ("graded", "released") or existing.grade is not None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="This submission has already been graded or released. Resubmission requires explicit teacher authorization.",
                )
            if current_time > effective_deadline:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Resubmission deadline has passed. Submissions after due date cannot replace prior work.",
                )
            is_late = False
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You have already submitted work for this assignment. Duplicate submissions are not permitted without teacher authorization.",
            )
    else:
        if current_time <= grace_deadline:
            is_late = False
        else:
            is_late = True
            late_minutes = max(0, int((current_time - effective_deadline).total_seconds() // 60))
            if not allow_late:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Late submissions are not accepted for this assignment.",
                )

    return SubmissionPolicyDecision(
        is_late=is_late,
        late_minutes=late_minutes,
        effective_deadline=effective_deadline,
        effective_policy=synced_policy,
        allow_late=allow_late,
        grace_period_minutes=grace_period_minutes,
        resubmission_policy=resubmission_policy,
    )

