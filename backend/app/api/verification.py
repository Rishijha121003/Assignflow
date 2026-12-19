import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.auth import (
    get_current_user,
    get_teacher_authorized_assignments_in_class,
    require_teacher,
    require_assignment_teacher,
)
from app.db.session import get_db
from app.models.assignment import Assignment
from app.models.classroom import Class
from app.models.submission import Submission
from app.models.submission_version import VerificationEvent
from app.models.user import User
from app.schemas.verification import (
    BulkVerificationRequest,
    QuickSignItem,
    VerificationEventResponse,
    VerificationRequest,
    VerificationRevokeRequest,
)
from app.services.verification_service import (
    bulk_verify_submissions,
    get_quick_sign_grid_data,
    revoke_verification,
    verify_submission,
)

logger = logging.getLogger("assignflow.verification")
router = APIRouter(prefix="", tags=["verification"])


def serialize_event(ev: VerificationEvent) -> VerificationEventResponse:
    verifier_name = ev.verifier.full_name if ev.verifier else None
    return VerificationEventResponse(
        id=ev.id,
        submission_id=ev.submission_id,
        submission_version_id=ev.submission_version_id,
        verifier_id=ev.verifier_id,
        verifier_name=verifier_name,
        event_type=ev.event_type,
        verification_type=ev.verification_type,
        reason=ev.reason,
        created_at=ev.created_at,
    )


@router.post(
    "/submissions/{submission_id}/verify",
    response_model=VerificationEventResponse,
    summary="Sign off on physical lab/notebook verification (Teacher only)",
)
def verify_submission_endpoint(
    submission_id: int,
    payload: VerificationRequest,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found.",
        )

    asgn = db.query(Assignment).filter(Assignment.id == sub.assignment_id).first()
    if not asgn:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignment not found.",
        )
    require_assignment_teacher(db, asgn, teacher)

    try:
        event = verify_submission(
            db=db,
            submission_id=submission_id,
            verifier_id=teacher.id,
            verification_type=payload.verification_type,
        )
        return serialize_event(event)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/submissions/{submission_id}/verify/revoke",
    response_model=VerificationEventResponse,
    summary="Revoke previously signed verification with mandatory audit reason (Teacher only)",
)
def revoke_verification_endpoint(
    submission_id: int,
    payload: VerificationRevokeRequest,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found.",
        )

    asgn = db.query(Assignment).filter(Assignment.id == sub.assignment_id).first()
    if not asgn:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assignment not found.",
        )
    require_assignment_teacher(db, asgn, teacher)

    try:
        event = revoke_verification(
            db=db,
            submission_id=submission_id,
            verifier_id=teacher.id,
            reason=payload.reason,
        )
        return serialize_event(event)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/submissions/verify-bulk",
    response_model=List[VerificationEventResponse],
    summary="Bulk physical sign-off for Quick Sign Grid (Teacher only)",
)
def bulk_verify_endpoint(
    payload: BulkVerificationRequest,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    # Authorize every submission before mutating anything: the whole batch is
    # rejected if any entry is missing or belongs to another teacher's class.
    submission_ids = payload.submission_ids
    if submission_ids:
        found_subs = db.query(Submission).filter(Submission.id.in_(submission_ids)).all()
        subs_by_id = {s.id: s for s in found_subs}
        asgn_cache: dict = {}
        for sid in submission_ids:
            sub = subs_by_id.get(sid)
            if not sub:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Submission with ID {sid} not found.",
                )
            asgn_id = sub.assignment_id
            asgn = asgn_cache.get(asgn_id)
            if asgn is None:
                asgn = db.query(Assignment).filter(Assignment.id == asgn_id).first()
                if not asgn:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Assignment not found.",
                    )
                asgn_cache[asgn_id] = asgn
            require_assignment_teacher(db, asgn, teacher)

    result = bulk_verify_submissions(
        db=db,
        submission_ids=payload.submission_ids,
        verifier_id=teacher.id,
        verification_type=payload.verification_type,
    )
    if result["failures"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "message": (
                    f"Failed to verify {len(result['failures'])} of "
                    f"{len(payload.submission_ids)} submission(s)."
                ),
                "failures": result["failures"],
            },
        )
    return [serialize_event(e) for e in result["events"]]


@router.get(
    "/classes/{class_id}/quick-sign-grid",
    response_model=List[QuickSignItem],
    summary="Fetch roster and submissions for Quick Sign Grid (Teacher only)",
)
def get_quick_sign_grid_endpoint(
    class_id: int,
    assignment_id: Optional[int] = None,
    status_filter: Optional[str] = Query(None, description="Filter: PENDING, VERIFIED, NOT_REQUIRED"),
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class not found.")

    allowed_assignments = get_teacher_authorized_assignments_in_class(db, cls, teacher.id)
    allowed_assignment_ids = [a.id for a in allowed_assignments]

    if assignment_id is not None and assignment_id not in allowed_assignment_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permission to view this assignment.",
        )

    data = get_quick_sign_grid_data(
        db=db,
        class_id=class_id,
        assignment_id=assignment_id,
        status_filter=status_filter,
        allowed_assignment_ids=allowed_assignment_ids,
    )
    return [QuickSignItem(**d) for d in data]


@router.get(
    "/submissions/{submission_id}/verification-history",
    response_model=List[VerificationEventResponse],
    summary="Get verification audit history for a submission",
)
def get_verification_history(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    # Scope: the owning class teacher (or assignment creator), or the student who submitted.
    asgn = db.query(Assignment).filter(Assignment.id == sub.assignment_id).first()
    if current_user.role == "teacher":
        if not asgn:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
        require_assignment_teacher(db, asgn, current_user)
    elif current_user.id != sub.student_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    events = (
        db.query(VerificationEvent)
        .filter(VerificationEvent.submission_id == submission_id)
        .order_by(desc(VerificationEvent.created_at))
        .all()
    )
    return [serialize_event(e) for e in events]

