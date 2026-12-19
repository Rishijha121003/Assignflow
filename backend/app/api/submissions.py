import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.core.auth import (
    get_current_user,
    get_teacher_accessible_assignment_ids,
    require_assignment_teacher,
    require_student,
    resolve_authoritative_assignment_teacher_id,
)
from app.db.session import get_db
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.models.user import User
from app.models.correction import SubmissionHistory
from app.schemas.submission import (
    SubmissionResponse,
    SubmissionVersionResponse,
)
from app.services.image_pdf_service import compile_photos_to_pdf, MAX_INPUT_BYTES
from app.services.notification_service import create_notification
from app.services.policy_service import evaluate_submission_attempt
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
        assignment_ids = get_teacher_accessible_assignment_ids(
            db, current_user.id, include_unassigned_legacy=False
        )
        if not assignment_ids:
            return []

        submissions = (
            db.query(Submission)
            .filter(Submission.assignment_id.in_(assignment_ids))
            .order_by(Submission.submitted_at.desc())
            .all()
        )
    elif current_user.role == "student":
        submissions = (
            db.query(Submission)
            .filter(Submission.student_id == current_user.id)
            .order_by(Submission.submitted_at.desc())
            .all()
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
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


def _authorize_submission_access(
    db: Session,
    sub: Optional[Submission],
    current_user: User,
) -> None:
    """
    Enforces strict fail-closed access control for reading a submission or its versions:
    - Students may access ONLY their own submissions.
    - Teachers may access ONLY submissions for assignments they own (directly or via class ownership).
    - Missing submission/assignment metadata or any other role is denied with HTTP 403.
    """
    if sub is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    if current_user.role == "student":
        if sub.student_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
        return
    if current_user.role == "teacher":
        require_assignment_teacher(db, sub.assignment, current_user)
        return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")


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

    _authorize_submission_access(db, sub, current_user)
    assignment = sub.assignment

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

    _authorize_submission_access(db, sub, current_user)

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
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")
    _authorize_submission_access(db, sub, current_user)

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
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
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

    # Collect photo UploadFile references before reading bytes into memory
    photo_uploads = []
    for key, val in form.multi_items():
        if key in ("photos", "photos[]", "photo", "files", "file") and hasattr(val, "filename") and val.filename:
            photo_uploads.append((val.filename, val))

    if not photo_uploads:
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

    existing_pre = (
        db.query(Submission)
        .filter(Submission.assignment_id == assignment.id, Submission.student_id == student.id)
        .first()
    )
    # Fail fast on draft/late/resubmission policy violations before reading or compiling photos
    evaluate_submission_attempt(
        db=db,
        assignment=assignment,
        student_id=student.id,
        existing=existing_pre,
    )

    photo_files = [(fname, await fobj.read()) for fname, fobj in photo_uploads]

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

    old_file_to_delete: Optional[str] = None
    old_storage_backend: Optional[str] = None

    try:
        existing = (
            db.query(Submission)
            .filter(Submission.assignment_id == assignment.id, Submission.student_id == student.id)
            .with_for_update()
            .first()
        )
        decision = evaluate_submission_attempt(
            db=db,
            assignment=assignment,
            student_id=student.id,
            existing=existing,
            now=now,
        )
        policy = decision.effective_policy
        initial_verif_status = "PENDING" if policy.require_physical_sign else "NOT_REQUIRED"

        if existing:
            was_authorized_resubmission = bool(existing.resubmission_allowed)
            if was_authorized_resubmission:
                history_entry = SubmissionHistory(
                    submission_id=existing.id,
                    assignment_id=existing.assignment_id,
                    student_id=existing.student_id,
                    attempt_number=existing.attempt_number or 1,
                    file_path=existing.file_path,
                    file_name=existing.file_name,
                    file_size=existing.file_size,
                    notes=existing.notes,
                    submitted_at=existing.submitted_at,
                    is_late=existing.is_late or False,
                    grade=existing.grade,
                    feedback=existing.feedback,
                    status=existing.status or "submitted",
                    archived_at=now,
                )
                db.add(history_entry)
                existing.attempt_number = (existing.attempt_number or 1) + 1
            elif existing.file_path and existing.file_path != lease.final_target_path:
                old_file_to_delete = existing.file_path
                old_storage_backend = existing.storage_backend

            max_v = (
                db.query(func.max(SubmissionVersion.version_number))
                .filter(SubmissionVersion.submission_id == existing.id)
                .scalar()
                or 0
            )
            ver_num = max(existing.attempt_number or 1, max_v + 1)
            existing.attempt_number = ver_num

            existing.file_path = lease.final_target_path
            existing.file_name = display_filename
            existing.file_size = lease.file_size
            existing.storage_backend = lease.storage_backend
            existing.notes = str(notes).strip() if notes and str(notes).strip() else None
            existing.submitted_at = now
            existing.is_late = decision.is_late
            existing.submission_status = "SUBMITTED"
            existing.verification_status = initial_verif_status
            existing.grading_status = "UNGRADED"
            existing.published_grade_id = None
            existing.grade = None
            existing.feedback = None
            existing.graded_at = None
            existing.released_at = None
            existing.status = "submitted"
            existing.resubmission_allowed = False
            existing.resubmission_deadline = None
            existing.resubmission_note = None

            # Create new SubmissionVersion
            version = SubmissionVersion(
                submission_id=existing.id,
                version_number=ver_num,
                file_path=lease.final_target_path,
                file_name=display_filename,
                file_size=lease.file_size,
                storage_backend=lease.storage_backend,
                file_sha256=file_sha256,
                notes=existing.notes,
                submitted_at=now,
                original_is_late=decision.is_late,
                original_late_minutes=decision.late_minutes,
                is_late=decision.is_late,
                late_minutes=decision.late_minutes,
                snapshot_due_date=decision.effective_deadline,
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
                notes=str(notes).strip() if notes and str(notes).strip() else None,
                submitted_at=now,
                is_late=decision.is_late,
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
                notes=submission.notes,
                submitted_at=now,
                original_is_late=decision.is_late,
                original_late_minutes=decision.late_minutes,
                is_late=decision.is_late,
                late_minutes=decision.late_minutes,
                snapshot_due_date=decision.effective_deadline,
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
    except HTTPException:
        db.rollback()
        try:
            delete_file(lease.final_target_path, storage_backend=lease.storage_backend)
        except Exception:
            logger.warning("Failed to remove staged file %s after policy failure", lease.final_target_path)
        raise
    except Exception:
        db.rollback()
        try:
            delete_file(lease.final_target_path, storage_backend=lease.storage_backend)
        except Exception:
            logger.warning("Failed to remove staged file %s after unexpected error", lease.final_target_path)
        raise

    if old_file_to_delete:
        try:
            delete_file(old_file_to_delete, storage_backend=old_storage_backend)
        except Exception:
            logger.warning("Failed to remove replaced submission file %s after commit", old_file_to_delete)

    target_teacher_id = resolve_authoritative_assignment_teacher_id(db, assignment)
    if target_teacher_id is not None:
        if existing is not None:
            create_notification(
                db=db,
                user_id=target_teacher_id,
                title="Resubmission Received",
                message=f"{student.full_name} resubmitted '{assignment.title}' (Attempt #{sub_to_return.attempt_number or 1}).",
                notif_type="submission_received",
                link="/#assignments",
            )
        else:
            create_notification(
                db=db,
                user_id=target_teacher_id,
                title="New Submission Received",
                message=f"{student.full_name} submitted '{assignment.title}'.",
                notif_type="submission_received",
                link="/#assignments",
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
