import logging
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.models.submission import Submission
from app.models.submission_version import VerificationEvent
from app.models.user import User
from app.services.policy_service import resolve_effective_policy

logger = logging.getLogger("assignflow.verification")


def verify_submission(
    db: Session,
    submission_id: int,
    verifier_id: int,
    verification_type: str = "lab_notebook",
) -> VerificationEvent:
    """
    Records a physical verification / lab notebook sign-off event for the submission's active version.
    Transitions verification_status to 'VERIFIED'.
    """
    sub = db.query(Submission).filter(Submission.id == submission_id).with_for_update().first()
    if not sub:
        raise ValueError(f"Submission with ID {submission_id} does not exist.")

    if not sub.active_version_id:
        raise ValueError("Submission has no active version to verify.")

    event = VerificationEvent(
        submission_id=sub.id,
        submission_version_id=sub.active_version_id,
        verifier_id=verifier_id,
        event_type="VERIFY",
        verification_type=verification_type,
        reason=None,
    )
    db.add(event)
    sub.verification_status = "VERIFIED"
    db.commit()
    db.refresh(event)
    return event


def revoke_verification(
    db: Session,
    submission_id: int,
    verifier_id: int,
    reason: str,
    verification_type: str = "lab_notebook",
) -> VerificationEvent:
    """
    Revokes a previously signed verification with mandatory audit reason.
    Transitions verification_status back to 'PENDING' (or 'NOT_REQUIRED' if not mandated by policy).
    """
    if not reason or len(reason.strip()) < 5:
        raise ValueError("A valid revocation reason of at least 5 characters is strictly required.")

    sub = db.query(Submission).filter(Submission.id == submission_id).with_for_update().first()
    if not sub:
        raise ValueError(f"Submission with ID {submission_id} does not exist.")

    if not sub.active_version_id:
        raise ValueError("Submission has no active version.")

    eff_policy = resolve_effective_policy(db, assignment_id=sub.assignment_id)
    new_status = "PENDING" if eff_policy.require_physical_sign else "NOT_REQUIRED"

    event = VerificationEvent(
        submission_id=sub.id,
        submission_version_id=sub.active_version_id,
        verifier_id=verifier_id,
        event_type="REVOKE",
        verification_type=verification_type,
        reason=reason.strip(),
    )
    db.add(event)
    sub.verification_status = new_status
    db.commit()
    db.refresh(event)
    return event


def bulk_verify_submissions(
    db: Session,
    submission_ids: List[int],
    verifier_id: int,
    verification_type: str = "lab_notebook",
) -> dict:
    """
    Performs bulk verification across multiple submissions.

    Returns a per-item result:
        {"events": [VerificationEvent, ...],
         "failures": [{"submission_id": int, "error": str}, ...]}
    """
    events: List[VerificationEvent] = []
    failures: List[dict] = []
    for sub_id in submission_ids:
        try:
            ev = verify_submission(db, sub_id, verifier_id, verification_type)
            events.append(ev)
        except Exception as e:
            logger.warning("Failed to verify submission %d in bulk run: %s", sub_id, e)
            failures.append({"submission_id": sub_id, "error": str(e)})
    return {"events": events, "failures": failures}


def get_quick_sign_grid_data(
    db: Session,
    class_id: int,
    assignment_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    allowed_assignment_ids: Optional[List[int]] = None,
) -> List[dict]:
    """
    Retrieves a high-throughput roster list of students and their submissions
    for the Quick Sign Grid interface.
    """
    if allowed_assignment_ids is not None and not allowed_assignment_ids:
        return []

    query = (
        db.query(Submission)
        .join(Submission.assignment)
        .filter(Submission.assignment.has(class_id=class_id))
    )

    if allowed_assignment_ids is not None:
        query = query.filter(Submission.assignment_id.in_(allowed_assignment_ids))

    if assignment_id:
        query = query.filter(Submission.assignment_id == assignment_id)

    if status_filter:
        query = query.filter(Submission.verification_status == status_filter.upper())

    submissions = query.order_by(Submission.submitted_at.desc()).all()

    results = []
    for s in submissions:
        last_event = (
            db.query(VerificationEvent)
            .filter(VerificationEvent.submission_id == s.id)
            .order_by(desc(VerificationEvent.created_at))
            .first()
        )

        verifier_name = None
        if last_event and last_event.verifier_id:
            u = db.query(User).filter(User.id == last_event.verifier_id).first()
            if u:
                verifier_name = u.full_name

        results.append({
            "submission_id": s.id,
            "assignment_id": s.assignment_id,
            "assignment_title": s.assignment.title if s.assignment else "",
            "student_id": s.student_id,
            "student_name": s.student.full_name if s.student else "",
            "student_email": s.student.email if s.student else "",
            "attempt_number": s.attempt_number,
            "submitted_at": s.submitted_at,
            "is_late": s.is_late,
            "verification_status": s.verification_status,
            "grading_status": s.grading_status,
            "effective_score": float(s.grade) if s.grade is not None else None,
            "last_verified_at": last_event.created_at if last_event else None,
            "last_verifier_name": verifier_name,
        })

    return results

