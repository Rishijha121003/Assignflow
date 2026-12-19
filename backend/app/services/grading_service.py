from datetime import datetime, timezone
import logging
from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.models.assignment import Assignment
from app.models.submission import Submission
from app.models.submission_version import Grade, GradeReleaseEvent
from app.services.notification_service import create_notification
from app.services.policy_service import resolve_effective_policy

logger = logging.getLogger("assignflow.grading")

# A revocation repeated within this window by the same actor with the same
# reason is treated as an accidental double-click and rejected.
DUPLICATE_REVOKE_WINDOW_SECONDS = 5


def evaluate_submission(
    db: Session,
    submission_id: int,
    grader_id: int,
    score: float,
    max_marks: Optional[float] = None,
    feedback: Optional[str] = None,
    feedback_tags: Optional[str] = None,
    is_draft: bool = False,
) -> Grade:
    """
    Evaluates a student submission version.
    - Enforces block_grading_until_verified policy check.
    - Creates or updates authoritative Grade record for the active version.
    - Maintains dual-pointer consistency (published_grade_id vs authoritative_grade).
    - Preserves backward compatibility with legacy submission columns.
    """
    sub = db.query(Submission).filter(Submission.id == submission_id).with_for_update().first()
    if not sub:
        raise ValueError(f"Submission with ID {submission_id} does not exist.")

    if not sub.active_version_id:
        raise ValueError("Submission has no active version to grade.")

    assignment = db.query(Assignment).filter(Assignment.id == sub.assignment_id).first()
    resolved_max_marks = max_marks if max_marks is not None else (assignment.max_marks if assignment else 100.0)

    # 1. Enforce physical verification policy gate
    policy = resolve_effective_policy(db, assignment_id=sub.assignment_id)
    if policy.block_grading_until_verified and sub.verification_status != "VERIFIED":
        raise ValueError(
            "Grading is blocked by policy: physical verification is strictly required before evaluation."
        )

    if score < 0.0 or score > resolved_max_marks:
        raise ValueError(f"Score {score} must be between 0.0 and maximum marks {resolved_max_marks}.")

    now = datetime.now(timezone.utc)

    # 2. Upsert authoritative Grade for this version
    grade = (
        db.query(Grade)
        .filter(
            Grade.submission_version_id == sub.active_version_id,
            Grade.is_authoritative == True,
        )
        .first()
    )

    if grade:
        grade.score = score
        grade.max_marks = resolved_max_marks
        grade.feedback = feedback
        grade.feedback_tags = feedback_tags
        grade.grader_id = grader_id
        grade.updated_at = now
    else:
        grade = Grade(
            submission_id=sub.id,
            submission_version_id=sub.active_version_id,
            grader_id=grader_id,
            score=score,
            max_marks=resolved_max_marks,
            feedback=feedback,
            feedback_tags=feedback_tags,
            is_authoritative=True,
            graded_at=now,
        )
        db.add(grade)
        db.flush()  # populate grade.id

    # 3. Synchronize Submission fields for backward compatibility
    sub.grade = score
    sub.feedback = feedback
    sub.graded_by_id = grader_id
    sub.graded_at = now
    sub.submission_status = "GRADED"

    # 4. Handle Draft vs Immediate Release
    should_notify_release = False
    if is_draft:
        sub.grading_status = "DRAFT"
        sub.status = "graded"
    else:
        # Publish grade immediately.
        # Idempotency: if this exact grade is already published, keep it published
        # without emitting a duplicate RELEASE event.
        already_published = (
            sub.grading_status == "RELEASED" and sub.published_grade_id == grade.id
        )
        if not already_published:
            release_event = GradeReleaseEvent(
                submission_id=sub.id,
                grade_id=grade.id,
                event_type="RELEASE",
                actor_id=grader_id,
                channel="single_manual",
                reason=None,
                created_at=now,
            )
            db.add(release_event)
            sub.released_at = now
            should_notify_release = True
        sub.published_grade_id = grade.id
        sub.grading_status = "RELEASED"
        sub.status = "released"

    assignment_title = assignment.title if assignment else "Assignment"
    student_id = sub.student_id

    db.commit()
    db.refresh(grade)

    if should_notify_release:
        create_notification(
            db=db,
            user_id=student_id,
            title="Grade Released",
            message=f"Your grade for '{assignment_title}' is now released: {grade.score}/{grade.max_marks}.",
            notif_type="grade_released",
            link="/#assignments",
        )

    return grade


def release_grades_for_assignment(
    db: Session,
    assignment_id: int,
    actor_id: int,
    submission_ids: Optional[List[int]] = None,
) -> int:
    """
    Publishes grades in bulk or selectively for an assignment.
    Creates GradeReleaseEvent audit ledger entries and links published_grade_id.
    """
    now = datetime.now(timezone.utc)
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    assignment_title = assignment.title if assignment else "Assignment"

    query = (
        db.query(Submission)
        .filter(
            Submission.assignment_id == assignment_id,
            Submission.active_version_id.isnot(None),
        )
        .with_for_update()
    )

    if submission_ids:
        query = query.filter(Submission.id.in_(submission_ids))

    submissions = query.all()
    released_count = 0
    notifications_to_send: list[tuple[int, float, float]] = []

    for sub in submissions:
        # Find authoritative grade
        grade = (
            db.query(Grade)
            .filter(
                Grade.submission_version_id == sub.active_version_id,
                Grade.is_authoritative == True,
            )
            .first()
        )

        if not grade:
            continue

        # Idempotency: this grade is already the published one — skip a duplicate event.
        if sub.grading_status == "RELEASED" and sub.published_grade_id == grade.id:
            continue

        # Create release audit event
        rel_event = GradeReleaseEvent(
            submission_id=sub.id,
            grade_id=grade.id,
            event_type="RELEASE",
            actor_id=actor_id,
            channel="bulk_class" if not submission_ids else "single_manual",
            created_at=now,
        )
        db.add(rel_event)

        sub.published_grade_id = grade.id
        sub.grading_status = "RELEASED"
        sub.submission_status = "GRADED"
        sub.status = "released"
        sub.released_at = now
        released_count += 1
        notifications_to_send.append((sub.student_id, float(grade.score), float(grade.max_marks)))

    db.commit()

    for student_id, score, max_marks in notifications_to_send:
        create_notification(
            db=db,
            user_id=student_id,
            title="Grade Released",
            message=f"Your grade for '{assignment_title}' is now released: {score}/{max_marks}.",
            notif_type="grade_released",
            link="/#assignments",
        )

    return released_count


def revoke_published_grade(
    db: Session,
    submission_id: int,
    actor_id: int,
    reason: str,
) -> GradeReleaseEvent:
    """
    Revokes the currently published grade for a submission.
    Implements deterministic fallback: if a previously published grade exists that was
    not revoked, it becomes the active published grade; otherwise drops back to DRAFT.
    """
    if not reason or len(reason.strip()) < 5:
        raise ValueError("A valid revocation reason of at least 5 characters is required.")

    sub = db.query(Submission).filter(Submission.id == submission_id).with_for_update().first()
    if not sub:
        raise ValueError(f"Submission with ID {submission_id} does not exist.")

    if not sub.published_grade_id:
        raise ValueError("Submission does not have any currently published grade to revoke.")

    current_grade_id = sub.published_grade_id
    now = datetime.now(timezone.utc)

    # Double-click guard: an identical revocation by the same actor within the
    # window is a duplicate request, not a deliberate fallback revocation.
    recent_revoke = (
        db.query(GradeReleaseEvent)
        .filter(
            GradeReleaseEvent.submission_id == sub.id,
            GradeReleaseEvent.event_type == "REVOKE",
        )
        .order_by(desc(GradeReleaseEvent.created_at))
        .first()
    )
    if (
        recent_revoke
        and recent_revoke.actor_id == actor_id
        and reason.strip() == (recent_revoke.reason or "").strip()
    ):
        prev_created = recent_revoke.created_at
        if prev_created.tzinfo is None:
            prev_created = prev_created.replace(tzinfo=timezone.utc)
        if (now - prev_created).total_seconds() <= DUPLICATE_REVOKE_WINDOW_SECONDS:
            raise ValueError(
                "A revocation with this exact reason was just recorded for this submission. "
                "Duplicate request ignored."
            )

    # 1. Record revocation event
    revoke_event = GradeReleaseEvent(
        submission_id=sub.id,
        grade_id=current_grade_id,
        event_type="REVOKE",
        actor_id=actor_id,
        channel="single_manual",
        reason=reason.strip(),
        created_at=now,
    )
    db.add(revoke_event)

    # 2. Deterministic Fallback Search
    fallback_grades = (
        db.query(Grade)
        .filter(
            Grade.submission_id == sub.id,
            Grade.id != current_grade_id,
        )
        .order_by(desc(Grade.graded_at))
        .all()
    )

    valid_fallback_grade: Optional[Grade] = None
    for fg in fallback_grades:
        has_release = (
            db.query(GradeReleaseEvent)
            .filter(
                GradeReleaseEvent.grade_id == fg.id,
                GradeReleaseEvent.event_type == "RELEASE",
            )
            .first()
        )
        has_revoke = (
            db.query(GradeReleaseEvent)
            .filter(
                GradeReleaseEvent.grade_id == fg.id,
                GradeReleaseEvent.event_type == "REVOKE",
            )
            .first()
        )
        if has_release and not has_revoke:
            valid_fallback_grade = fg
            break

    if valid_fallback_grade:
        sub.published_grade_id = valid_fallback_grade.id
        sub.grading_status = "RELEASED"
        sub.status = "released"
        sub.grade = float(valid_fallback_grade.score)
        sub.feedback = valid_fallback_grade.feedback
    else:
        sub.published_grade_id = None
        sub.grading_status = "DRAFT"
        sub.status = "graded"

    db.commit()
    db.refresh(revoke_event)
    return revoke_event

