import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.core.auth import get_current_user, require_student
from app.db.session import get_db
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.models.user import User
from app.schemas.submission import (
    SubmissionResponse,
    SubmissionVersionResponse,
)
from app.services.image_pdf_service import compile_photos_to_pdf, MAX_INPUT_BYTES
from app.services.policy_service import resolve_effective_policy
from app.services.storage_service import finalize_staged_upload, stage_file
from app.services.file_serving import delete_file, serve_submission_version

logger = logging.getLogger("assignflow.submissions")

# 35MB compile ceiling + 2MB headroom for multipart envelope overhead
MAX_PHOTO_CONTENT_LENGTH = MAX_INPUT_BYTES + 2 * 1024 * 1024

router = APIRouter(prefix="/submissions", tags=["submissions"])


@router.get("", summary="Get all submissions for current user (role-scoped)")
def list_user_submissions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    """
    Returns submissions scoped to the current user:
    - Teacher: all submissions across the teacher's created assignments and classes.
    - Student: all submissions submitted by the student across all assignments.
    """
    if current_user.role == "teacher":
        teacher_classes = (
            db.query(Class)
            .filter(Class.teacher_id == current_user.id)
            .all()
        )
        teacher_class_ids = [c.id for c in teacher_classes]

        assignments = (
            db.query(Assignment)
            .filter(
                (Assignment.created_by_id == current_user.id)
                | (Assignment.class_id.in_(teacher_class_ids))
            )
            .all()
        )
        assignment_ids = [a.id for a in assignments]
        if not assignment_ids:
            return []

        submissions = (
            db.query(Submission)
            .filter(Submission.assignment_id.in_(assignment_ids))
            .order_by(Submission.submitted_at.desc())
            .all()
        )
    else:
        submissions = (
            db.query(Submission)
            .filter(Submission.student_id == current_user.id)
            .order_by(Submission.submitted_at.desc())
            .all()
        )

    results = []
    is_teacher = (current_user.role == "teacher")
    for s in submissions:
        assignment = s.assignment
        student = s.student
        class_name = "General"
        if assignment:
            if assignment.classroom and assignment.classroom.name:
                class_name = assignment.classroom.name
            elif assignment.subject:
                class_name = assignment.subject

        is_released = (s.status == "released")
        show_grade = is_teacher or is_released
        assignment_max_marks = float(assignment.max_marks) if (assignment and assignment.max_marks is not None) else 100.0

        reeval_req = None
        if is_teacher and s.reevaluation_requests:
            reeval_req = next((r for r in reversed(s.reevaluation_requests) if r.status == "pending"), None)

        results.append(
            {
                "id": s.id,
                "assignment_id": s.assignment_id,
                "assignment_title": assignment.title if assignment else "Assignment",
                "class_name": class_name,
                "student_id": s.student_id,
                "student_name": student.full_name if student else "Student",
                "student_email": student.email if student else "",
                "file_name": s.file_name,
                "file_size": s.file_size,
                "notes": s.notes,
                "submitted_at": s.submitted_at.isoformat() if s.submitted_at else "",
                "due_date": assignment.due_date.isoformat() if assignment and assignment.due_date else None,
                "is_late": s.is_late,
                "status": s.status if show_grade else "submitted",
                "grade": float(s.grade) if (show_grade and s.grade is not None) else None,
                "feedback": s.feedback if show_grade else None,
                "graded_at": s.graded_at.isoformat() if (show_grade and s.graded_at) else None,
                "released_at": s.released_at.isoformat() if (is_released and s.released_at) else None,
                "max_marks": assignment_max_marks,
                "resubmission_allowed": s.resubmission_allowed or False,
                "resubmission_deadline": s.resubmission_deadline.isoformat() if s.resubmission_deadline else None,
                "resubmission_note": s.resubmission_note,
                "attempt_number": s.attempt_number or 1,
                "reevaluation_reason": reeval_req.reason if reeval_req else None,
                "reevaluation_id": reeval_req.id if reeval_req else None,
                "download_url": f"/api/assignments/{s.assignment_id}/submissions/{s.id}/download",
                "preview_url": f"/api/assignments/{s.assignment_id}/submissions/{s.id}/preview",
            }
        )
    return results


@router.get(
    "/{submission_id}",
    response_model=SubmissionResponse,
    summary="Get single submission details by ID",
)
def get_submission_by_id(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    assignment = sub.assignment
    if current_user.role == "student" and sub.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "teacher" and assignment and assignment.created_by_id != current_user.id:
        if assignment.classroom and assignment.classroom.teacher_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    student = sub.student
    is_teacher = (current_user.role == "teacher")
    is_released = (sub.status == "released" or sub.grading_status == "RELEASED")
    show_grade = is_teacher or is_released

    return SubmissionResponse(
        id=sub.id,
        assignment_id=sub.assignment_id,
        student_id=sub.student_id,
        student_name=student.full_name if student else "Student",
        student_email=student.email if student else "",
        file_name=sub.file_name,
        file_size=sub.file_size,
        notes=sub.notes,
        submitted_at=sub.submitted_at,
        is_late=sub.is_late,
        status=sub.status if show_grade else "submitted",
        grade=float(sub.grade) if (show_grade and sub.grade is not None) else None,
        feedback=sub.feedback if show_grade else None,
        submission_status=sub.submission_status or "SUBMITTED",
        # Mask teacher-side workflow state from students (same mask pattern as assignments.py)
        verification_status=(
            (sub.verification_status or "NOT_REQUIRED")
            if is_teacher
            else ("VERIFIED" if sub.verification_status == "VERIFIED" else "NOT_REQUIRED")
        ),
        grading_status=(
            (sub.grading_status or "UNGRADED")
            if is_teacher
            else ("RELEASED" if is_released else "UNGRADED")
        ),
        active_version_id=sub.active_version_id,
        published_grade_id=sub.published_grade_id if show_grade else None,
        attempt_number=sub.attempt_number or 1,
        max_marks=float(assignment.max_marks or 100.0) if assignment else 100.0,
        download_url=f"/api/assignments/{sub.assignment_id}/submissions/{sub.id}/download",
        preview_url=f"/api/assignments/{sub.assignment_id}/submissions/{sub.id}/preview",
    )


@router.get(
    "/{submission_id}/versions",
    response_model=List[SubmissionVersionResponse],
    summary="Get all attempt versions for a submission",
)
def get_submission_versions(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    # Authorization
    if current_user.role == "student" and sub.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    versions = (
        db.query(SubmissionVersion)
        .filter(SubmissionVersion.submission_id == submission_id)
        .order_by(SubmissionVersion.version_number.desc())
        .all()
    )

    results = []
    for v in versions:
        results.append(
            SubmissionVersionResponse(
                id=v.id,
                submission_id=v.submission_id,
                version_number=v.version_number,
                file_name=v.file_name,
                file_size=v.file_size,
                file_sha256=v.file_sha256,
                notes=v.notes,
                submitted_at=v.submitted_at,
                original_is_late=v.original_is_late,
                is_late=v.is_late,
                late_minutes=v.late_minutes,
                download_url=f"/api/submissions/versions/{v.id}/download",
            )
        )
    return results


@router.get(
    "/{submission_id}",
    response_model=SubmissionResponse,
    summary="Get single submission details by ID",
)
def get_submission_by_id(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = db.query(Submission).filter(Submission.id == submission_id).first()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    assignment = sub.assignment
    if current_user.role == "student" and sub.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "teacher" and assignment and assignment.created_by_id != current_user.id:
        if assignment.classroom and assignment.classroom.teacher_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    student = sub.student
    is_teacher = (current_user.role == "teacher")
    is_released = (sub.status == "released" or sub.grading_status == "RELEASED")
    show_grade = is_teacher or is_released

    return SubmissionResponse(
        id=sub.id,
        assignment_id=sub.assignment_id,
        student_id=sub.student_id,
        student_name=student.full_name if student else "Student",
        student_email=student.email if student else "",
        file_name=sub.file_name,
        file_size=sub.file_size,
        notes=sub.notes,
        submitted_at=sub.submitted_at,
        is_late=sub.is_late,
        status=sub.status if show_grade else "submitted",
        grade=float(sub.grade) if (show_grade and sub.grade is not None) else None,
        feedback=sub.feedback if show_grade else None,
        submission_status=sub.submission_status or "SUBMITTED",
        # Mask teacher-side workflow state from students (same mask pattern as assignments.py)
        verification_status=(
            (sub.verification_status or "NOT_REQUIRED")
            if is_teacher
            else ("VERIFIED" if sub.verification_status == "VERIFIED" else "NOT_REQUIRED")
        ),
        grading_status=(
            (sub.grading_status or "UNGRADED")
            if is_teacher
            else ("RELEASED" if is_released else "UNGRADED")
        ),
        active_version_id=sub.active_version_id,
        published_grade_id=sub.published_grade_id if show_grade else None,
        attempt_number=sub.attempt_number or 1,
        max_marks=float(assignment.max_marks or 100.0) if assignment else 100.0,
        download_url=f"/api/assignments/{sub.assignment_id}/submissions/{sub.id}/download",
        preview_url=f"/api/assignments/{sub.assignment_id}/submissions/{sub.id}/preview",
    )


@router.get(
    "/versions/{version_id}/download",
    summary="Download specific historical submission version PDF",
)
def download_submission_version(
    version_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    version = db.query(SubmissionVersion).filter(SubmissionVersion.id == version_id).first()
    if not version:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission version not found.")

    sub = version.submission
    if current_user.role == "student" and sub.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    return serve_submission_version(version, content_disposition="attachment")


@router.post(
    "/upload-photos",
    response_model=SubmissionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload multiple photos compiled into a single PDF submission (Student only)",
)
async def upload_multi_photo_submission(
    request: Request,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    # Reject oversized uploads before reading the entire body into memory.
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            content_length_int = int(content_length)
        except ValueError:
            content_length_int = None
        if content_length_int is not None and content_length_int > MAX_PHOTO_CONTENT_LENGTH:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Upload exceeds the maximum allowed size of {int(MAX_INPUT_BYTES / (1024 * 1024))}MB for photo submissions.",
            )

    content_type = request.headers.get("content-type", "")
    if not content_type.startswith("multipart/form-data"):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Multipart form-data is required.",
        )

    form = await request.form()
    assignment_id_raw = form.get("assignment_id")
    if not assignment_id_raw:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="assignment_id is required.")

    try:
        assignment_id = int(assignment_id_raw)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid assignment_id.")

    notes = form.get("notes")

    # Collect photos from form
    photo_files = []
    for key, val in form.multi_items():
        if key in ("photos", "photos[]", "photo", "files", "file") and hasattr(val, "filename") and val.filename:
            raw = await val.read()
            photo_files.append((val.filename, raw))

    if not photo_files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one photo file is required.",
        )

    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")

    if not assignment.class_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    is_enrolled = (
        db.query(ClassEnrollment)
        .filter(ClassEnrollment.class_id == assignment.class_id, ClassEnrollment.student_id == student.id)
        .first()
    )
    if not is_enrolled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not enrolled in this class.")

    # Compile photos to PDF
    try:
        pdf_bytes, file_sha256 = compile_photos_to_pdf(photo_files)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    now = datetime.now(timezone.utc)
    display_filename = f"compiled_submission_{student.id}_{assignment.id}.pdf"

    # Stage file through 3-Phase Storage
    lease = stage_file(
        db=db,
        user_id=student.id,
        assignment_id=assignment.id,
        file_bytes=pdf_bytes,
        original_filename=display_filename,
    )
    lease = finalize_staged_upload(db=db, staging_token=lease.staging_token)

    # Resolve policy
    policy = resolve_effective_policy(db, assignment_id=assignment.id)
    initial_verif_status = "PENDING" if policy.require_physical_sign else "NOT_REQUIRED"

    due_dt = assignment.due_date
    if due_dt.tzinfo is None:
        due_dt = due_dt.replace(tzinfo=timezone.utc)
    is_late = now > due_dt

    existing = (
        db.query(Submission)
        .filter(Submission.assignment_id == assignment.id, Submission.student_id == student.id)
        .with_for_update()
        .first()
    )

    try:
        if existing:
            new_attempt = (existing.attempt_number or 1) + 1
            existing.file_path = lease.final_target_path
            existing.file_name = display_filename
            existing.file_size = lease.file_size
            existing.storage_backend = lease.storage_backend
            existing.notes = str(notes).strip() if notes else None
            existing.submitted_at = now
            existing.is_late = is_late
            existing.attempt_number = new_attempt
            existing.submission_status = "SUBMITTED"
            existing.verification_status = initial_verif_status
            existing.grading_status = "UNGRADED"
            existing.published_grade_id = None
            existing.grade = None
            existing.feedback = None
            existing.status = "submitted"

            # Create new SubmissionVersion
            version = SubmissionVersion(
                submission_id=existing.id,
                version_number=new_attempt,
                file_path=lease.final_target_path,
                file_name=display_filename,
                file_size=lease.file_size,
                storage_backend=lease.storage_backend,
                file_sha256=file_sha256,
                notes=str(notes).strip() if notes else None,
                submitted_at=now,
                original_is_late=is_late,
                original_late_minutes=0,
                is_late=is_late,
                late_minutes=0,
                snapshot_due_date=due_dt,
                snapshot_require_physical_sign=policy.require_physical_sign,
                snapshot_block_grading_until_verified=policy.block_grading_until_verified,
                snapshot_allow_late=policy.allow_late,
                snapshot_grace_period_minutes=policy.grace_period_minutes,
                snapshot_late_penalty_percent=policy.late_penalty_percent,
                snapshot_resubmission_policy=policy.resubmission_policy,
            )
            db.add(version)
            db.flush()
            existing.active_version_id = version.id
            db.commit()
            db.refresh(existing)
            sub_to_return = existing
        else:
            submission = Submission(
                assignment_id=assignment.id,
                student_id=student.id,
                file_path=lease.final_target_path,
                file_name=display_filename,
                file_size=lease.file_size,
                storage_backend=lease.storage_backend,
                notes=str(notes).strip() if notes else None,
                submitted_at=now,
                is_late=is_late,
                attempt_number=1,
                submission_status="SUBMITTED",
                verification_status=initial_verif_status,
                grading_status="UNGRADED",
                status="submitted",
            )
            db.add(submission)
            db.flush()

            version = SubmissionVersion(
                submission_id=submission.id,
                version_number=1,
                file_path=lease.final_target_path,
                file_name=display_filename,
                file_size=lease.file_size,
                storage_backend=lease.storage_backend,
                file_sha256=file_sha256,
                notes=str(notes).strip() if notes else None,
                submitted_at=now,
                original_is_late=is_late,
                original_late_minutes=0,
                is_late=is_late,
                late_minutes=0,
                snapshot_due_date=due_dt,
                snapshot_require_physical_sign=policy.require_physical_sign,
                snapshot_block_grading_until_verified=policy.block_grading_until_verified,
                snapshot_allow_late=policy.allow_late,
                snapshot_grace_period_minutes=policy.grace_period_minutes,
                snapshot_late_penalty_percent=policy.late_penalty_percent,
                snapshot_resubmission_policy=policy.resubmission_policy,
            )
            db.add(version)
            db.flush()
            submission.active_version_id = version.id
            db.commit()
            db.refresh(submission)
            sub_to_return = submission
    except IntegrityError:
        db.rollback()
        # Remove the staged file created by this request; it is unreferenced after rollback
        try:
            delete_file(lease.final_target_path, storage_backend=lease.storage_backend)
        except Exception:
            logger.warning("Failed to remove staged file %s after rollback", lease.final_target_path)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This submission was updated concurrently. Please retry your upload.",
        )

    return SubmissionResponse(
        id=sub_to_return.id,
        assignment_id=sub_to_return.assignment_id,
        student_id=sub_to_return.student_id,
        student_name=student.full_name,
        student_email=student.email,
        file_name=sub_to_return.file_name,
        file_size=sub_to_return.file_size,
        notes=sub_to_return.notes,
        submitted_at=sub_to_return.submitted_at,
        is_late=sub_to_return.is_late,
        status="submitted",
        submission_status=sub_to_return.submission_status,
        verification_status=sub_to_return.verification_status,
        grading_status=sub_to_return.grading_status,
        active_version_id=sub_to_return.active_version_id,
        attempt_number=sub_to_return.attempt_number or 1,
        max_marks=float(assignment.max_marks or 100.0),
        download_url=f"/api/assignments/{assignment.id}/submissions/{sub_to_return.id}/download",
        preview_url=f"/api/assignments/{assignment.id}/submissions/{sub_to_return.id}/preview",
    )
