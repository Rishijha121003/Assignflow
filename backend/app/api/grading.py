import csv
import io
import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.auth import get_current_user, require_teacher, require_assignment_teacher
from app.db.session import get_db
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.submission import Submission
from app.models.submission_version import Grade, GradeReleaseEvent
from app.models.user import User
from app.schemas.grade import (
    GradeCreateRequest,
    GradeReleaseEventResponse,
    GradeResponse,
    GradeRevokeRequest,
)
from app.schemas.submission import ReleaseGradesResponse
from app.services.grading_service import (
    evaluate_submission,
    release_grades_for_assignment,
    revoke_published_grade,
)

logger = logging.getLogger("assignflow.grading")
router = APIRouter(prefix="", tags=["grading"])


def sanitize_csv_field(val) -> str:
    if val is None:
        return ""
    s = str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{s}"
    return s


def serialize_grade(g: Grade) -> GradeResponse:
    grader_name = g.grader.full_name if g.grader else None
    return GradeResponse(
        id=g.id,
        submission_id=g.submission_id,
        submission_version_id=g.submission_version_id,
        grader_id=g.grader_id,
        grader_name=grader_name,
        score=float(g.score),
        max_marks=float(g.max_marks),
        feedback=g.feedback,
        feedback_tags=g.feedback_tags,
        is_authoritative=g.is_authoritative,
        graded_at=g.graded_at,
        updated_at=g.updated_at,
    )


def serialize_release_event(ev: GradeReleaseEvent) -> GradeReleaseEventResponse:
    actor_name = ev.actor.full_name if ev.actor else None
    return GradeReleaseEventResponse(
        id=ev.id,
        submission_id=ev.submission_id,
        grade_id=ev.grade_id,
        event_type=ev.event_type,
        actor_id=ev.actor_id,
        actor_name=actor_name,
        channel=ev.channel,
        reason=ev.reason,
        created_at=ev.created_at,
    )


@router.post(
    "/submissions/{submission_id}/grade",
    response_model=GradeResponse,
    summary="Evaluate submission version (alias)",
)
@router.post(
    "/submissions/{submission_id}/grade-v2",
    response_model=GradeResponse,
    summary="Evaluate submission version with marks, feedback tags, and draft option (Teacher only)",
)
def grade_submission_v2(
    submission_id: int,
    payload: GradeCreateRequest,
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
        grade = evaluate_submission(
            db=db,
            submission_id=submission_id,
            grader_id=teacher.id,
            score=payload.score,
            max_marks=payload.max_marks,
            feedback=payload.feedback,
            feedback_tags=payload.feedback_tags,
            is_draft=payload.is_draft,
        )
        return serialize_grade(grade)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post(
    "/assignments/{assignment_id}/release-grades-v2",
    response_model=ReleaseGradesResponse,
    summary="Publish grades in bulk or selectively (Teacher only)",
)
def release_grades_v2(
    assignment_id: int,
    submission_ids: Optional[List[int]] = Query(None),
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    asgn = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not asgn:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")

    require_assignment_teacher(db, asgn, teacher)

    count = release_grades_for_assignment(
        db=db,
        assignment_id=assignment_id,
        actor_id=teacher.id,
        submission_ids=submission_ids,
    )
    return ReleaseGradesResponse(
        released_count=count,
        message=f"Successfully released grades for {count} submissions.",
    )


@router.post(
    "/submissions/{submission_id}/revoke-grade",
    response_model=GradeReleaseEventResponse,
    summary="Revoke published grade with mandatory audit reason (Teacher only)",
)
def revoke_grade_endpoint(
    submission_id: int,
    payload: GradeRevokeRequest,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    asgn = db.query(Assignment).filter(Assignment.id == sub.assignment_id).first()
    if not asgn:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
    require_assignment_teacher(db, asgn, teacher)

    try:
        ev = revoke_published_grade(
            db=db,
            submission_id=submission_id,
            actor_id=teacher.id,
            reason=payload.reason,
        )
        return serialize_release_event(ev)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get(
    "/classes/{class_id}/gradebook/export",
    summary="Export complete class gradebook as CSV (Teacher only)",
)
def export_class_gradebook_csv(
    class_id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class not found.")

    if cls.teacher_id != teacher.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    assignments = (
        db.query(Assignment)
        .filter(Assignment.class_id == class_id)
        .order_by(Assignment.unit.asc(), Assignment.id.asc())
        .all()
    )

    enrollments = (
        db.query(ClassEnrollment)
        .filter(ClassEnrollment.class_id == class_id)
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    header = ["Student ID", "Student Name", "Email"]
    for asgn in assignments:
        header.append(f"{asgn.title} (Unit {asgn.unit}) [Max {asgn.max_marks}]")
        header.append(f"{asgn.title} Verification")
    header.extend(["Total Earned", "Total Possible", "Percentage (%)", "Status"])
    writer.writerow(header)

    # Rows
    for enr in enrollments:
        student = enr.student
        row = [
            sanitize_csv_field(student.id),
            sanitize_csv_field(student.full_name),
            sanitize_csv_field(student.email),
        ]

        total_earned = 0.0
        total_possible = 0.0

        for asgn in assignments:
            sub = (
                db.query(Submission)
                .filter(Submission.assignment_id == asgn.id, Submission.student_id == student.id)
                .first()
            )
            max_m = float(asgn.max_marks or 100.0)
            total_possible += max_m

            is_released = bool(
                sub
                and sub.grade is not None
                and (sub.status == "released" or sub.grading_status == "RELEASED")
            )
            if is_released:
                score = float(sub.grade)
                total_earned += score
                row.append(sanitize_csv_field(score))
                row.append(sanitize_csv_field(sub.verification_status))
            elif sub:
                row.append("Submitted (Pending Release)" if sub.grade is not None else "Submitted (Ungraded)")
                row.append(sanitize_csv_field(sub.verification_status))
            else:
                row.append("Unsubmitted")
                row.append("NOT_REQUIRED")

        pct = round((total_earned / total_possible) * 100, 2) if total_possible > 0 else 0.0
        row.append(sanitize_csv_field(round(total_earned, 2)))
        row.append(sanitize_csv_field(round(total_possible, 2)))
        row.append(sanitize_csv_field(pct))
        row.append(sanitize_csv_field("Enrolled"))
        writer.writerow(row)

    output.seek(0)
    filename = f"gradebook_class_{class_id}.csv"
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

