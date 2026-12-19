import csv
import hashlib
import html
import io
import logging
import os
import re
import tempfile
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional

import mammoth

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from starlette.datastructures import UploadFile
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.auth import (
    get_current_user,
    get_teacher_accessible_assignment_ids,
    is_institutional_class,
    is_institutional_teacher,
    require_teacher,
    require_student,
    resolve_authoritative_assignment_teacher_id,
    verify_teacher_can_manage_class_subject,
)
from app.db.session import get_db
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment, Subject
from app.models.institution import ClassSubjectTeacher
from app.models.semester import Semester
from app.models.user import User
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion, Grade, GradeReleaseEvent
from app.models.extension import DeadlineExtension
from app.models.correction import SubmissionHistory
from app.services.notification_service import create_notification
from app.services.policy_service import evaluate_submission_attempt, resolve_effective_policy
from app.services.file_serving import serve_assignment_pdf, serve_submission_file, serve_submission_version, delete_file
from app.services.storage_backends import InvalidStoragePathError, get_storage_backend
from app.services.storage_service import finalize_staged_upload, stage_file

logger = logging.getLogger("assignflow.assignments")
from app.schemas.assignment import (
    AssignmentCreate,
    AssignmentUpdate,
    AssignmentResponse,
)
from app.schemas.submission import (
    SubmissionResponse,
    GradeSubmissionRequest,
    ReleaseGradesRequest,
    ReleaseGradesResponse,
)

_POLICY_OVERRIDE_FIELDS = (
    "override_require_physical_sign",
    "override_block_grading_until_verified",
    "override_allow_late",
    "override_grace_period_minutes",
    "override_late_penalty_percent",
    "override_resubmission_policy",
)
_V1_POLICY_FIELDS = (
    "allow_late",
    "grace_period_minutes",
    "late_penalty_percent",
    "resubmission_policy",
)


def _institutional_class_policy_defaults(db: Session, class_id: int) -> dict:
    eff = resolve_effective_policy(db, class_id=class_id)
    return {
        "allow_late": bool(eff.allow_late),
        "grace_period_minutes": int(eff.grace_period_minutes),
        "late_penalty_percent": float(eff.late_penalty_percent),
        "resubmission_policy": eff.resubmission_policy,
    }


def _reject_institutional_policy_overrides(overrides: dict) -> None:
    if any(overrides.get(field) is not None for field in _POLICY_OVERRIDE_FIELDS):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Institutional class policies are managed by Admin and cannot be overridden per assignment.",
        )

router = APIRouter(prefix="/assignments", tags=["assignments"])


def validate_and_save_pdf(file: UploadFile) -> tuple[str, str, int, str]:
    """
    Validates that the uploaded file:
    1. Is non-empty.
    2. Does not exceed settings.max_upload_size_bytes.
    3. Contains valid PDF magic bytes (%PDF-).
    Saves to the configured storage backend (local or S3).
    Returns: (stored_file_path_or_key, sanitized_original_filename, file_size_in_bytes, storage_backend)
    - For local backend: returns absolute file path
    - For S3 backend: returns S3 object key
    """
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is missing or invalid.",
        )

    # Reset file pointer if needed
    try:
        file.file.seek(0)
    except Exception:
        pass

    # Read content up to size limit + 1 byte to check for overflow
    contents = file.file.read(settings.max_upload_size_bytes + 1)
    file_size = len(contents)

    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded PDF file is empty.",
        )

    if file_size > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"File size exceeds the maximum allowed limit of {settings.MAX_UPLOAD_SIZE_MB}MB.",
        )

    # Strict magic-bytes verification (%PDF-)
    if not contents.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file format: file must be a valid PDF document (missing %PDF- header).",
        )

    storage = get_storage_backend()
    storage_backend = settings.STORAGE_BACKEND

    # Generate a unique, safe filename
    safe_stored_name = f"{uuid.uuid4().hex}.pdf"

    # Sanitize the original filename for presentation/download headers
    original_stem = Path(file.filename).name
    clean_display_name = re.sub(r"[^a-zA-Z0-9_.-]", "_", original_stem)
    if not clean_display_name.lower().endswith(".pdf"):
        clean_display_name += ".pdf"

    # Determine storage path/key based on backend
    if settings.STORAGE_BACKEND == "s3":
        # S3 uses key-based paths with prefix
        key = f"{settings.S3_ASSIGNMENTS_PREFIX.rstrip('/')}/{safe_stored_name}"
        stored_path = key  # For S3, store the key
    else:
        # Local backend uses absolute paths
        settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        target_path = settings.UPLOAD_DIR / safe_stored_name
        key = str(target_path)
        stored_path = str(target_path)  # For local, store absolute path

    # Write file to storage backend
    try:
        storage.write_staging(key, contents, content_type="application/pdf")
    except Exception:
        logger.exception("Failed to store assignment PDF")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to store assignment file.",
        )

    # Verify the write (HEAD check)
    try:
        head = storage.head(key)
        if head.get("size", 0) != file_size:
            raise RuntimeError(f"Staged object size mismatch: expected {file_size}, got {head.get('size')}")
    except Exception:
        logger.exception("Staged assignment PDF verification failed for key %s", key)
        # Clean up on verification failure
        try:
            storage.delete(key)
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to verify stored assignment file.",
        )

    return stored_path, clean_display_name, file_size, storage_backend


def verify_teacher_class_ownership(class_id: Optional[int], teacher_id: int, db: Session) -> Optional[int]:
    """
    Verifies that if a class_id is provided, the class exists and is owned by the current teacher.
    Raises 404 if class does not exist, or 403 if teacher does not own the class.
    """
    if class_id is None:
        return None

    target_class = db.query(Class).filter(Class.id == class_id).first()
    if not target_class:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Class with ID {class_id} not found.",
        )

    if target_class.teacher_id != teacher_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only publish assignments to classes you own.",
        )

    return target_class.id


def _ensure_legacy_class_access_before_subject_lookup(
    db: Session, target_class: Class, teacher_id: int
) -> None:
    """
    Fail-closed pre-check for legacy 1.0 classes before subject lookup/auto-creation,
    preserving the exact legacy 403 error while still allowing CST co-teachers.
    """
    if not is_institutional_class(target_class) and target_class.teacher_id != teacher_id:
        has_any_cst = (
            db.query(ClassSubjectTeacher.id)
            .filter(
                ClassSubjectTeacher.class_id == target_class.id,
                ClassSubjectTeacher.teacher_id == teacher_id,
            )
            .first()
            is not None
        )
        if not has_any_cst:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only publish assignments to classes you own.",
            )


def verify_teacher_assignment_ownership(assignment: Optional[Assignment], teacher_id: int) -> None:
    """
    Verifies that the teacher is assigned to the assignment's (class, subject) pair when
    institutional subject ownership applies, or otherwise created / owns the legacy class.
    Fails closed (HTTP 403 Forbidden) if assignment or ownership metadata is missing.
    """
    if assignment is None or teacher_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not own this assignment.",
        )
    if assignment.classroom is not None and is_institutional_class(assignment.classroom):
        if (
            assignment.subject_ref is not None
            and assignment.subject_ref.class_id == assignment.class_id
            and assignment.subject_ref.teacher_assignment is not None
            and assignment.subject_ref.teacher_assignment.teacher_id == teacher_id
        ):
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not own this assignment.",
        )
    if (
        assignment.class_id is not None
        and assignment.subject_ref is not None
        and assignment.subject_ref.teacher_assignment is not None
    ):
        if assignment.subject_ref.teacher_assignment.teacher_id == teacher_id:
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not own this assignment.",
        )
    if assignment.created_by_id is not None and assignment.created_by_id == teacher_id:
        return
    if assignment.classroom is not None and assignment.classroom.teacher_id == teacher_id:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: You do not own this assignment. You can only edit your own assignments.",
    )


def validate_class_subject_relationship(
    db: Session,
    target_class_id: Optional[int],
    subject_str: Optional[str],
    subject_id: Optional[int] = None,
) -> tuple[str, Optional[int]]:
    """
    Validates that the given subject / subject_id is genuinely associated with target_class_id.
    - If target_class_id is None, preserves the standalone assignment workflow (no class association required).
    - If subject_id is provided, validates that the subject exists and its class_id matches target_class_id.
    - If subject_str is provided, validates that it matches an associated subject of target_class_id.
    - Institutional classes never auto-create subjects from arbitrary strings.
    - Legacy generic default subjects (Computer Science, Mathematics, Science, Design, Other)
      are rejected unless genuinely associated with target_class_id.
    - Returns (resolved_subject_name, resolved_subject_id).
    """
    clean_subject = str(subject_str).strip() if subject_str else ""
    DEFAULT_GENERIC_SUBJECTS = {"computer science", "mathematics", "science", "design", "other"}

    if target_class_id is None:
        # Standalone assignment workflow where no class is selected
        if not clean_subject:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Subject is required and cannot be empty.",
            )
        return clean_subject, None

    target_class = db.query(Class).filter(Class.id == target_class_id).first()
    if not target_class:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Class with ID {target_class_id} not found.",
        )

    institutional = is_institutional_class(target_class)

    # 1. If subject_id is provided, validate it belongs to target_class_id
    if subject_id is not None:
        sub = db.query(Subject).filter(Subject.id == subject_id).first()
        if not sub:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Subject with ID {subject_id} not found.",
            )
        if sub.class_id != target_class_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Mismatched class and subject IDs: Subject {subject_id} belongs to class {sub.class_id}, not class {target_class_id}.",
            )
        return sub.name, sub.id

    if not clean_subject:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "A valid assigned subject is required for institutional classes."
                if institutional
                else "Subject is required and cannot be empty."
            ),
        )

    # 2. Check subjects associated with target_class_id
    class_subjects = db.query(Subject).filter(Subject.class_id == target_class_id).all()
    if class_subjects:
        matching_sub = next(
            (s for s in class_subjects if s.name.lower() == clean_subject.lower()),
            None,
        )
        if matching_sub:
            return matching_sub.name, matching_sub.id

        # Subject name was not found in associated subjects
        if institutional:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Subject does not exist in this class. Institutional subjects must be configured by an Admin.",
            )
        if clean_subject.lower() in DEFAULT_GENERIC_SUBJECTS or target_class.semester_id is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Subject '{clean_subject}' is not associated with class {target_class_id}.",
            )
    elif institutional:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Subject does not exist in this class. Institutional subjects must be configured by an Admin.",
        )

    # 3. Legacy class currently has no matching subject in assignflow.subjects
    # Automatically create the subject association for this independent legacy class
    new_sub = Subject(name=clean_subject, class_id=target_class.id)
    db.add(new_sub)
    db.commit()
    db.refresh(new_sub)
    return new_sub.name, new_sub.id


@router.post(
    "",
    response_model=AssignmentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new assignment",
)
async def create_assignment(
    request: Request,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Creates a new assignment in PostgreSQL.
    A teacher can publish an assignment to one of their own classes only.
    Supports multipart/form-data with attached question PDF, as well as JSON payloads.
    """
    content_type = request.headers.get("content-type", "")
    saved_file_path: Optional[str] = None

    if content_type.startswith("multipart/form-data") or content_type.startswith("application/x-www-form-urlencoded"):
        form = await request.form()
        title = form.get("title")
        subject = form.get("subject")
        description = form.get("description")
        due_date_str = form.get("due_date")
        status_val = form.get("status") or "active"
        upload_file = form.get("file")
        class_id_raw = form.get("class_id")
        semester_id_raw = form.get("semester_id")
        subject_id_raw = form.get("subject_id")
        assignment_type = form.get("assignment_type") or "Assignment"
        max_marks_raw = form.get("max_marks")
        unit_raw = form.get("unit")

        has_subject_id = bool(
            subject_id_raw is not None
            and str(subject_id_raw).strip()
            and str(subject_id_raw).lower() != "null"
        )

        # Field validation
        if not title or not str(title).strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Title is required and cannot be empty.",
            )
        if (not subject or not str(subject).strip()) and not has_subject_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Subject is required and cannot be empty.",
            )
        if not due_date_str:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Due date is required.",
            )

        try:
            due_date = datetime.fromisoformat(str(due_date_str).replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid ISO due_date format.",
            )

        now = datetime.now(timezone.utc)
        if due_date.tzinfo is None:
            due_date = due_date.replace(tzinfo=timezone.utc)
        if str(status_val).lower() == "active" and due_date <= now:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Due date must be in the future when publishing an assignment.",
            )

        max_marks_val = 100.0
        if max_marks_raw is not None and str(max_marks_raw).strip():
            try:
                max_marks_val = float(max_marks_raw)
                if max_marks_val <= 0 or max_marks_val > 1000:
                    raise ValueError
                max_marks_val = round(max_marks_val, 2)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Maximum marks must be a positive number up to 1000 with at most 2 decimal places.",
                )

        unit_val = 1
        if unit_raw is not None and str(unit_raw).strip():
            try:
                unit_val = int(unit_raw)
                if unit_val < 1:
                    raise ValueError
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="unit must be a positive integer (e.g. 1, 2, 3).",
                )

        # Parse target class & subject, then verify ownership
        target_class_id = None
        target_class = None
        if class_id_raw is not None and str(class_id_raw).strip() and str(class_id_raw).lower() != "null":
            try:
                target_class_id = int(class_id_raw)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Invalid class_id format: must be an integer.",
                )
            target_class = db.query(Class).filter(Class.id == target_class_id).first()
            if not target_class:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Class with ID {target_class_id} not found.",
                )

        if target_class is not None:
            _ensure_legacy_class_access_before_subject_lookup(db, target_class, teacher.id)
        elif is_institutional_teacher(db, teacher.id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Standalone assignments are not allowed for institutional teachers. Select an assigned class and subject.",
            )

        subject_id_val = None
        if has_subject_id:
            try:
                subject_id_val = int(subject_id_raw)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Invalid subject_id format: must be an integer.",
                )

        resolved_subject, resolved_subject_id = validate_class_subject_relationship(
            db, target_class_id, subject, subject_id_val
        )

        if target_class is not None:
            verify_teacher_can_manage_class_subject(db, target_class, resolved_subject_id, teacher.id)

        target_semester_id = None
        if semester_id_raw is not None and str(semester_id_raw).strip() and str(semester_id_raw).lower() != "null":
            try:
                target_semester_id = int(semester_id_raw)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Invalid semester_id format: must be an integer.",
                )

        # Enforce exact class-semester relationship
        if target_class:
            if target_class.semester_id is None:
                if target_semester_id is not None:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Class {target_class.id} is an independent class and does not belong to any semester.",
                    )
                target_semester_id = None
            else:
                if target_semester_id is not None and target_semester_id != target_class.semester_id:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Class {target_class.id} belongs to semester {target_class.semester_id}, not semester {target_semester_id}.",
                    )
                target_semester_id = target_class.semester_id

        if target_semester_id is not None:
            sem = db.query(Semester).filter(Semester.id == target_semester_id).first()
            if not sem:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Semester with ID {target_semester_id} not found.",
                )
            if not target_class_id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Assignments created within a semester must be assigned to a specific subject/class (cannot be General / Unassigned).",
                )
            if not is_institutional_class(target_class) and sem.teacher_id != teacher.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You can only publish assignments to semesters you own.",
                )

        # Check duplicate unit assessment (Requirement 2: Each unit contains one assessment)
        if target_class_id is not None:
            duplicate_unit = (
                db.query(Assignment)
                .filter(
                    Assignment.class_id == target_class_id,
                    func.lower(Assignment.subject) == resolved_subject.strip().lower(),
                    Assignment.unit == unit_val,
                )
                .first()
            )
            if duplicate_unit:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An assessment already exists for Unit {unit_val} in '{resolved_subject}' for this class. Each unit contains only one assessment.",
                )

        # Instructions / Question PDF validation (required when publishing, optional for drafts)
        clean_description = str(description).strip() if description and str(description).strip() else None
        has_upload = upload_file and hasattr(upload_file, "filename") and bool(upload_file.filename)

        if str(status_val).lower() != "draft" and not clean_description and not has_upload:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one of Instructions or Question PDF is required when publishing.",
            )

        # Parse policy & override fields before storing any uploaded PDF
        late_policy_raw = form.get("late_policy") or form.get("allow_late")
        allow_late_val = True
        if late_policy_raw is not None:
            if str(late_policy_raw).lower() in ("reject", "false", "0", "no"):
                allow_late_val = False

        resub_policy_raw = form.get("resubmission_policy") or "until_due"
        resub_policy_val = "approval_only" if "approval" in str(resub_policy_raw).lower() else "until_due"

        grace_period_raw = form.get("grace_period_minutes")
        grace_period_val = 0
        if grace_period_raw is not None and str(grace_period_raw).strip():
            try:
                grace_period_val = int(grace_period_raw)
                if grace_period_val < 0:
                    raise ValueError
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="grace_period_minutes must be a non-negative integer.",
                )

        allow_late_raw = form.get("allow_late")
        if allow_late_raw is not None:
            allow_late_val = str(allow_late_raw).lower() in ("true", "1", "yes")

        late_penalty_raw = form.get("late_penalty_percent")
        late_penalty_val = 0.0
        if late_penalty_raw is not None and str(late_penalty_raw).strip():
            try:
                late_penalty_val = float(late_penalty_raw)
                if late_penalty_val < 0.0 or late_penalty_val > 100.0:
                    raise ValueError
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="late_penalty_percent must be a number between 0 and 100.",
                )

        override_phys = form.get("override_require_physical_sign")
        override_phys_val = None
        if override_phys is not None and str(override_phys).strip() and str(override_phys).strip().lower() not in ("null", "none"):
            override_phys_val = str(override_phys).lower() in ("true", "1", "yes")

        override_block_verif = form.get("override_block_grading_until_verified")
        override_block_verif_val = None
        if override_block_verif is not None and str(override_block_verif).strip() and str(override_block_verif).strip().lower() not in ("null", "none"):
            override_block_verif_val = str(override_block_verif).lower() in ("true", "1", "yes")

        override_late = form.get("override_allow_late")
        override_late_val = None
        if override_late is not None and str(override_late).strip() and str(override_late).strip().lower() not in ("null", "none"):
            override_late_val = str(override_late).lower() in ("true", "1", "yes")

        override_grace = form.get("override_grace_period_minutes")
        override_grace_val = None
        if override_grace is not None and str(override_grace).strip() and str(override_grace).strip().lower() not in ("null", "none"):
            try:
                override_grace_val = int(override_grace)
            except ValueError:
                pass

        override_late_pen = form.get("override_late_penalty_percent")
        override_late_pen_val = None
        if override_late_pen is not None and str(override_late_pen).strip() and str(override_late_pen).strip().lower() not in ("null", "none"):
            try:
                override_late_pen_val = float(override_late_pen)
            except ValueError:
                pass

        override_resub = form.get("override_resubmission_policy")
        override_resub_val = None
        if override_resub is not None and str(override_resub).strip() and str(override_resub).strip().lower() not in ("null", "none"):
            override_resub_val = str(override_resub).strip()

        if is_institutional_class(target_class):
            _reject_institutional_policy_overrides({
                "override_require_physical_sign": override_phys_val,
                "override_block_grading_until_verified": override_block_verif_val,
                "override_allow_late": override_late_val,
                "override_grace_period_minutes": override_grace_val,
                "override_late_penalty_percent": override_late_pen_val,
                "override_resubmission_policy": override_resub_val,
            })
            inst_defaults = _institutional_class_policy_defaults(db, target_class.id)
            allow_late_val = inst_defaults["allow_late"]
            grace_period_val = inst_defaults["grace_period_minutes"]
            late_penalty_val = inst_defaults["late_penalty_percent"]
            resub_policy_val = inst_defaults["resubmission_policy"]
            override_phys_val = None
            override_block_verif_val = None
            override_late_val = None
            override_grace_val = None
            override_late_pen_val = None
            override_resub_val = None

        saved_file_path = None
        display_name = None
        file_size = None
        saved_storage_backend = None
        if has_upload:
            saved_file_path, display_name, file_size, saved_storage_backend = validate_and_save_pdf(upload_file)

        db_assignment = Assignment(
            title=str(title).strip(),
            subject=resolved_subject,
            subject_id=resolved_subject_id,
            description=clean_description,
            due_date=due_date,
            status=str(status_val),
            max_marks=max_marks_val,
            unit=unit_val,
            class_id=target_class_id,
            semester_id=target_semester_id,
            assignment_type=str(assignment_type),
            grace_period_minutes=grace_period_val,
            allow_late=allow_late_val,
            late_penalty_percent=late_penalty_val,
            resubmission_policy=resub_policy_val,
            override_require_physical_sign=override_phys_val,
            override_block_grading_until_verified=override_block_verif_val,
            override_allow_late=override_late_val,
            override_grace_period_minutes=override_grace_val,
            override_late_penalty_percent=override_late_pen_val,
            override_resubmission_policy=override_resub_val,
            file_path=saved_file_path,
            file_name=display_name,
            file_size=file_size,
            storage_backend=settings.STORAGE_BACKEND,
            created_by_id=teacher.id,
        )

        try:
            db.add(db_assignment)
            db.commit()
            db.refresh(db_assignment)
            return db_assignment
        except Exception:
            db.rollback()
            logger.exception("Database error while saving assignment")
            if saved_file_path:
                try:
                    delete_file(saved_file_path, storage_backend=saved_storage_backend)
                except Exception:
                    pass
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to save assignment due to an internal error.",
            )

    elif content_type.startswith("application/json") or not content_type:
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid JSON payload format.",
            )

        try:
            assignment_in = AssignmentCreate(**body)
        except Exception as err:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(err),
            )

        target_class_id = assignment_in.class_id
        target_class = None
        if target_class_id is not None:
            target_class = db.query(Class).filter(Class.id == target_class_id).first()
            if not target_class:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Class with ID {target_class_id} not found.",
                )

        if target_class is not None:
            _ensure_legacy_class_access_before_subject_lookup(db, target_class, teacher.id)
        elif is_institutional_teacher(db, teacher.id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Standalone assignments are not allowed for institutional teachers. Select an assigned class and subject.",
            )

        resolved_subject, resolved_subject_id = validate_class_subject_relationship(
            db, target_class_id, assignment_in.subject, assignment_in.subject_id
        )
        if target_class is not None:
            verify_teacher_can_manage_class_subject(db, target_class, resolved_subject_id, teacher.id)

        target_semester_id = assignment_in.semester_id

        # Enforce exact class-semester relationship
        if target_class:
            if target_class.semester_id is None:
                if target_semester_id is not None:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Class {target_class.id} is an independent class and does not belong to any semester.",
                    )
                target_semester_id = None
            else:
                if target_semester_id is not None and target_semester_id != target_class.semester_id:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Class {target_class.id} belongs to semester {target_class.semester_id}, not semester {target_semester_id}.",
                    )
                target_semester_id = target_class.semester_id

        if target_semester_id is not None:
            sem = db.query(Semester).filter(Semester.id == target_semester_id).first()
            if not sem:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Semester with ID {target_semester_id} not found.",
                )
            if not target_class_id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Assignments created within a semester must be assigned to a specific subject/class (cannot be General / Unassigned).",
                )
            if not is_institutional_class(target_class) and sem.teacher_id != teacher.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You can only publish assignments to semesters you own.",
                )

        # Validate future due date if active
        now = datetime.now(timezone.utc)
        due_date = assignment_in.due_date
        if due_date.tzinfo is None:
            due_date = due_date.replace(tzinfo=timezone.utc)
        if str(assignment_in.status).lower() == "active" and due_date <= now:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Due date must be in the future when publishing an assignment.",
            )

        # Validate max marks
        if assignment_in.max_marks <= 0 or assignment_in.max_marks > 1000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Maximum marks must be a positive number up to 1000 with at most 2 decimal places.",
            )
        rounded_max_marks = round(assignment_in.max_marks, 2)

        # Clean description if provided
        clean_description = (
            str(assignment_in.description).strip()
            if assignment_in.description and str(assignment_in.description).strip()
            else None
        )

        # Check duplicate unit assessment (Requirement 2: Each unit contains one assessment)
        if target_class_id is not None:
            duplicate_unit = (
                db.query(Assignment)
                .filter(
                    Assignment.class_id == target_class_id,
                    func.lower(Assignment.subject) == resolved_subject.strip().lower(),
                    Assignment.unit == assignment_in.unit,
                )
                .first()
            )
            if duplicate_unit:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An assessment already exists for Unit {assignment_in.unit} in '{resolved_subject}' for this class. Each unit contains only one assessment.",
                )

        if is_institutional_class(target_class):
            _reject_institutional_policy_overrides(assignment_in.model_dump())
            inst_defaults = _institutional_class_policy_defaults(db, target_class.id)
            grace_period_val = inst_defaults["grace_period_minutes"]
            allow_late_val = inst_defaults["allow_late"]
            late_penalty_val = inst_defaults["late_penalty_percent"]
            resub_policy_val = inst_defaults["resubmission_policy"]
            override_fields = {f: None for f in _POLICY_OVERRIDE_FIELDS}
        else:
            grace_period_val = assignment_in.grace_period_minutes
            allow_late_val = assignment_in.allow_late
            late_penalty_val = assignment_in.late_penalty_percent
            resub_policy_val = assignment_in.resubmission_policy or "until_due"
            override_fields = {
                "override_require_physical_sign": assignment_in.override_require_physical_sign,
                "override_block_grading_until_verified": assignment_in.override_block_grading_until_verified,
                "override_allow_late": assignment_in.override_allow_late,
                "override_grace_period_minutes": assignment_in.override_grace_period_minutes,
                "override_late_penalty_percent": assignment_in.override_late_penalty_percent,
                "override_resubmission_policy": assignment_in.override_resubmission_policy,
            }

        db_assignment = Assignment(
            title=assignment_in.title.strip(),
            subject=resolved_subject,
            subject_id=resolved_subject_id,
            description=clean_description,
            due_date=due_date,
            status=assignment_in.status,
            max_marks=rounded_max_marks,
            unit=assignment_in.unit,
            class_id=target_class_id,
            semester_id=target_semester_id,
            assignment_type=assignment_in.assignment_type or "Assignment",
            grace_period_minutes=grace_period_val,
            allow_late=allow_late_val,
            late_penalty_percent=late_penalty_val,
            resubmission_policy=resub_policy_val,
            **override_fields,
            created_by_id=teacher.id,
        )
        db.add(db_assignment)
        db.commit()
        db.refresh(db_assignment)
        return db_assignment

    else:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported content type. Send multipart/form-data or application/json.",
        )


@router.get("", response_model=List[AssignmentResponse], summary="List assignments")
def list_assignments(
    class_id: Optional[int] = None,
    semester_id: Optional[int] = None,
    subject: Optional[str] = None,
    unit: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieves assignments based on user role and class enrollment:
    - Teachers: view assignments they created (or unassigned legacy assignments), optionally filtered by class_id, semester_id, subject, unit.
    - Students: view assignments ONLY for classes they have joined, optionally filtered by class_id, semester_id, subject, unit.
    """
    if current_user.role == "teacher":
        accessible_ids = get_teacher_accessible_assignment_ids(
            db, current_user.id, include_unassigned_legacy=True
        )
        query = db.query(Assignment).filter(Assignment.id.in_(accessible_ids)) if accessible_ids else db.query(Assignment).filter(False)
        if class_id is not None:
            target_class = db.query(Class).filter(Class.id == class_id).first()
            has_cst_in_class = (
                db.query(ClassSubjectTeacher)
                .filter(
                    ClassSubjectTeacher.class_id == class_id,
                    ClassSubjectTeacher.teacher_id == current_user.id,
                )
                .first()
                is not None
            )
            if not target_class or (target_class.teacher_id != current_user.id and not has_cst_in_class):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: You do not own this class.",
                )
            query = query.filter(Assignment.class_id == class_id)

        if semester_id is not None:
            sem = db.query(Semester).filter(Semester.id == semester_id).first()
            has_cst_in_sem = (
                db.query(ClassSubjectTeacher.id)
                .join(Class, Class.id == ClassSubjectTeacher.class_id)
                .filter(
                    Class.semester_id == semester_id,
                    ClassSubjectTeacher.teacher_id == current_user.id,
                )
                .first()
                is not None
            )
            if not sem or (sem.teacher_id != current_user.id and not has_cst_in_sem):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: You do not own this semester.",
                )
            query = query.filter(Assignment.semester_id == semester_id)

        if subject is not None and subject.strip() and subject.lower() != "all":
            query = query.filter(func.lower(Assignment.subject) == subject.strip().lower())
        if unit is not None:
            query = query.filter(Assignment.unit == unit)
        return query.order_by(Assignment.id.desc()).all()

    elif current_user.role == "student":
        # Student access: strictly scoped to joined classes
        enrolled_class_ids = [
            row[0]
            for row in db.query(ClassEnrollment.class_id)
            .filter(ClassEnrollment.student_id == current_user.id)
            .all()
        ]

        query = db.query(Assignment).filter(Assignment.class_id.in_(enrolled_class_ids))
        query = query.filter(Assignment.status != "draft")
        if class_id is not None:
            if class_id not in enrolled_class_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: You are not enrolled in this class.",
                )
            query = query.filter(Assignment.class_id == class_id)
        if semester_id is not None:
            query = query.filter(Assignment.semester_id == semester_id)
        if subject is not None and subject.strip() and subject.lower() != "all":
            query = query.filter(func.lower(Assignment.subject) == subject.strip().lower())
        if unit is not None:
            query = query.filter(Assignment.unit == unit)

        return query.order_by(Assignment.id.desc()).all()

    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )


@router.get("/structure/units", summary="Get assessment organization by class, subject, and unit")
def get_assessment_structure(
    class_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns assessments hierarchically organized by:
    Class -> Subject -> Unit -> Assessment details.
    Enforces role-based class scoping for teachers and enrolled students.
    """
    if current_user.role == "teacher":
        accessible_ids = get_teacher_accessible_assignment_ids(
            db, current_user.id, include_unassigned_legacy=False
        )
        query = db.query(Assignment).filter(Assignment.id.in_(accessible_ids)) if accessible_ids else db.query(Assignment).filter(False)
        if class_id is not None:
            target_class = db.query(Class).filter(Class.id == class_id).first()
            has_cst_in_class = (
                db.query(ClassSubjectTeacher)
                .filter(
                    ClassSubjectTeacher.class_id == class_id,
                    ClassSubjectTeacher.teacher_id == current_user.id,
                )
                .first()
                is not None
            )
            if not target_class or (target_class.teacher_id != current_user.id and not has_cst_in_class):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: You do not own this class.",
                )
            query = query.filter(Assignment.class_id == class_id)
        assignments = query.order_by(Assignment.subject.asc(), Assignment.unit.asc()).all()

    elif current_user.role == "student":
        enrolled_class_ids = [
            row[0]
            for row in db.query(ClassEnrollment.class_id)
            .filter(ClassEnrollment.student_id == current_user.id)
            .all()
        ]

        if class_id is not None:
            if class_id not in enrolled_class_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: You are not enrolled in this class.",
                )
            query = db.query(Assignment).filter(Assignment.class_id == class_id)
        else:
            if not enrolled_class_ids:
                return []
            query = db.query(Assignment).filter(Assignment.class_id.in_(enrolled_class_ids))

        query = query.filter(Assignment.status != "draft")
        assignments = query.order_by(Assignment.subject.asc(), Assignment.unit.asc()).all()

    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    # Build hierarchical tree: class_name -> subject -> list of units
    tree = {}
    for a in assignments:
        c_name = a.class_name or "General"
        subj = a.subject or "Unassigned"
        if c_name not in tree:
            tree[c_name] = {"class_id": a.class_id, "class_name": c_name, "subjects": {}}
        if subj not in tree[c_name]["subjects"]:
            tree[c_name]["subjects"][subj] = []

        tree[c_name]["subjects"][subj].append({
            "unit": a.unit,
            "assignment_id": a.id,
            "title": a.title,
            "due_date": a.due_date.isoformat() if a.due_date else None,
            "max_marks": a.max_marks,
            "status": a.status,
            "has_attachment": bool(a.file_path),
        })

    # Format into list
    result = []
    for c_data in tree.values():
        subj_list = []
        for s_name, units in c_data["subjects"].items():
            subj_list.append({
                "subject": s_name,
                "units": sorted(units, key=lambda u: u["unit"]),
            })
        result.append({
            "class_id": c_data["class_id"],
            "class_name": c_data["class_name"],
            "subjects": subj_list,
        })

    return result


@router.get("/{id}", response_model=AssignmentResponse, summary="Get assignment by ID")
def get_assignment(
    id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieves a single assignment by ID.
    - Teachers can view assignments they created or in classes they own (or unassigned legacy).
    - Students can view assignments ONLY if they are enrolled in the assignment's class.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    if current_user.role == "teacher":
        verify_teacher_assignment_ownership(assignment, current_user.id)
    elif current_user.role == "student":
        # Student access verification: drafts are hidden from students
        if assignment.status == "draft":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Draft assignments are not visible to students.",
            )
        if not assignment.class_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You are not enrolled in the class for this assignment.",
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
                detail="Access denied: You are not enrolled in the class for this assignment.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    return assignment


@router.put("/{id}", response_model=AssignmentResponse, summary="Update an assignment")
@router.patch("/{id}", response_model=AssignmentResponse, summary="Update an assignment")
async def update_assignment(
    id: int,
    request: Request,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Updates an existing assignment.
    A teacher can update their own assignments and link them only to classes they own.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)
    original_class_id = assignment.class_id
    original_class = (
        db.query(Class).filter(Class.id == original_class_id).first()
        if original_class_id is not None
        else None
    )
    original_subject = assignment.subject

    content_type = request.headers.get("content-type", "")

    if content_type.startswith("multipart/form-data") or content_type.startswith("application/x-www-form-urlencoded"):
        form = await request.form()
        title = form.get("title")
        subject = form.get("subject")
        description = form.get("description")
        due_date_str = form.get("due_date")
        status_val = form.get("status")
        upload_file = form.get("file")
        class_id_raw = form.get("class_id")

        if title is not None and str(title).strip():
            assignment.title = str(title).strip()
        if subject is not None and str(subject).strip():
            assignment.subject = str(subject).strip()
        if description is not None:
            assignment.description = str(description).strip() if description else None
        if due_date_str is not None:
            try:
                assignment.due_date = datetime.fromisoformat(str(due_date_str).replace("Z", "+00:00"))
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Invalid ISO due_date format.",
                )
        if status_val is not None:
            assignment.status = str(status_val)

        sub_count = db.query(Submission).filter(Submission.assignment_id == id).count()

        if class_id_raw is not None:
            if not str(class_id_raw).strip() or str(class_id_raw).lower() == "null":
                target_cid = None
            else:
                try:
                    target_cid = int(class_id_raw)
                except ValueError:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="Invalid class_id format: must be an integer.",
                    )
            if sub_count > 0 and target_cid != assignment.class_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot change the class of an assignment that already has student submissions.",
                )
            if target_cid is None:
                if is_institutional_class(original_class):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Institutional assignments cannot be detached from their class.",
                    )
                if original_class_id is not None and is_institutional_teacher(db, teacher.id):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="Institutional teachers cannot detach an assignment into a standalone assignment.",
                    )
                assignment.class_id = None
            else:
                target_cls_obj = db.query(Class).filter(Class.id == target_cid).first()
                if not target_cls_obj:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Class with ID {target_cid} not found.",
                    )
                assignment.class_id = target_cls_obj.id

        max_marks_raw = form.get("max_marks")
        if max_marks_raw is not None and str(max_marks_raw).strip():
            try:
                m_val = float(max_marks_raw)
                if m_val <= 0 or m_val > 1000:
                    raise ValueError
                assignment.max_marks = round(m_val, 2)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Maximum marks must be a positive number up to 1000 with at most 2 decimal places.",
                )

        assignment_type_val = form.get("assignment_type")
        if assignment_type_val is not None and str(assignment_type_val).strip():
            assignment.assignment_type = str(assignment_type_val).strip()

        final_target_class = (
            db.query(Class).filter(Class.id == assignment.class_id).first()
            if assignment.class_id is not None
            else None
        )

        if is_institutional_class(final_target_class):
            supplied_overrides = {}
            for field in _POLICY_OVERRIDE_FIELDS:
                raw_val = form.get(field)
                if raw_val is not None and str(raw_val).strip() and str(raw_val).strip().lower() not in ("null", "none"):
                    supplied_overrides[field] = str(raw_val).strip()
            _reject_institutional_policy_overrides(supplied_overrides)
            inst_defaults = _institutional_class_policy_defaults(db, final_target_class.id)
            assignment.allow_late = inst_defaults["allow_late"]
            assignment.grace_period_minutes = inst_defaults["grace_period_minutes"]
            assignment.late_penalty_percent = inst_defaults["late_penalty_percent"]
            assignment.resubmission_policy = inst_defaults["resubmission_policy"]
            for field in _POLICY_OVERRIDE_FIELDS:
                setattr(assignment, field, None)
        else:
            late_policy_raw = form.get("late_policy") or form.get("allow_late")
            if late_policy_raw is not None:
                assignment.allow_late = False if str(late_policy_raw).lower() in ("reject", "false", "0", "no") else True

            resub_policy_raw = form.get("resubmission_policy")
            if resub_policy_raw is not None:
                assignment.resubmission_policy = "approval_only" if str(resub_policy_raw).lower() in ("approval_only", "approval") else "until_due"

            grace_period_raw = form.get("grace_period_minutes")
            if grace_period_raw is not None and str(grace_period_raw).strip():
                try:
                    gp = int(grace_period_raw)
                    if gp < 0:
                        raise ValueError
                    assignment.grace_period_minutes = gp
                except ValueError:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="grace_period_minutes must be a non-negative integer.",
                    )

            late_penalty_raw = form.get("late_penalty_percent")
            if late_penalty_raw is not None and str(late_penalty_raw).strip():
                try:
                    lp = float(late_penalty_raw)
                    if lp < 0.0 or lp > 100.0:
                        raise ValueError
                    assignment.late_penalty_percent = lp
                except ValueError:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="late_penalty_percent must be a number between 0 and 100.",
                    )

            # V2 Policy Overrides
            override_phys = form.get("override_require_physical_sign")
            if override_phys is not None:
                if str(override_phys).strip().lower() in ("null", "none", ""):
                    assignment.override_require_physical_sign = None
                else:
                    assignment.override_require_physical_sign = str(override_phys).lower() in ("true", "1", "yes")

            override_block_verif = form.get("override_block_grading_until_verified")
            if override_block_verif is not None:
                if str(override_block_verif).strip().lower() in ("null", "none", ""):
                    assignment.override_block_grading_until_verified = None
                else:
                    assignment.override_block_grading_until_verified = str(override_block_verif).lower() in ("true", "1", "yes")

            override_late = form.get("override_allow_late")
            if override_late is not None:
                if str(override_late).strip().lower() in ("null", "none", ""):
                    assignment.override_allow_late = None
                else:
                    assignment.override_allow_late = str(override_late).lower() in ("true", "1", "yes")

            override_grace = form.get("override_grace_period_minutes")
            if override_grace is not None:
                if str(override_grace).strip().lower() in ("null", "none", ""):
                    assignment.override_grace_period_minutes = None
                else:
                    try:
                        assignment.override_grace_period_minutes = int(override_grace)
                    except ValueError:
                        pass

            override_late_pen = form.get("override_late_penalty_percent")
            if override_late_pen is not None:
                if str(override_late_pen).strip().lower() in ("null", "none", ""):
                    assignment.override_late_penalty_percent = None
                else:
                    try:
                        assignment.override_late_penalty_percent = float(override_late_pen)
                    except ValueError:
                        pass

            override_resub = form.get("override_resubmission_policy")
            if override_resub is not None:
                if str(override_resub).strip().lower() in ("null", "none", ""):
                    assignment.override_resubmission_policy = None
                else:
                    assignment.override_resubmission_policy = str(override_resub).strip()

        semester_id_raw = form.get("semester_id")
        if semester_id_raw is not None:
            if not str(semester_id_raw).strip() or str(semester_id_raw).lower() == "null":
                assignment.semester_id = None
            else:
                try:
                    target_semester_id = int(semester_id_raw)
                except ValueError:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="Invalid semester_id format: must be an integer.",
                    )
                sem = db.query(Semester).filter(Semester.id == target_semester_id).first()
                if not sem:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Semester with ID {target_semester_id} not found.",
                    )
                if not is_institutional_class(final_target_class) and sem.teacher_id != teacher.id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="You can only publish assignments to semesters you own.",
                    )
                assignment.semester_id = target_semester_id
        if assignment.class_id:
            target_class = final_target_class
            if target_class:
                if target_class.semester_id is None:
                    if assignment.semester_id is not None:
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                            detail=f"Class {target_class.id} is an independent class and does not belong to any semester.",
                        )
                    assignment.semester_id = None
                else:
                    if assignment.semester_id is not None and assignment.semester_id != target_class.semester_id:
                        raise HTTPException(
                            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                            detail=f"Class {target_class.id} belongs to semester {target_class.semester_id}, not semester {assignment.semester_id}.",
                        )
                    assignment.semester_id = target_class.semester_id

        if assignment.semester_id is not None:
            if not assignment.class_id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Assignments created within a semester must be assigned to a specific subject/class (cannot be General / Unassigned).",
                )

        # Validate class-subject relationship & target CST authorization
        if final_target_class is not None:
            _ensure_legacy_class_access_before_subject_lookup(db, final_target_class, teacher.id)

        subject_id_raw = form.get("subject_id")
        subject_id_val = None
        if subject_id_raw is not None and str(subject_id_raw).strip() and str(subject_id_raw).lower() != "null":
            try:
                subject_id_val = int(subject_id_raw)
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Invalid subject_id format: must be an integer.",
                )
        elif (
            (subject is not None and str(subject).strip() and str(subject).strip().lower() != (original_subject or "").strip().lower())
            or assignment.class_id != original_class_id
        ):
            subject_id_val = None
        else:
            subject_id_val = assignment.subject_id

        resolved_subject, resolved_subject_id = validate_class_subject_relationship(
            db, assignment.class_id, assignment.subject, subject_id_val
        )
        if final_target_class is not None:
            verify_teacher_can_manage_class_subject(db, final_target_class, resolved_subject_id, teacher.id)
        if sub_count > 0 and resolved_subject_id != assignment.subject_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot change the subject of an assignment that already has student submissions.",
            )
        assignment.subject = resolved_subject
        assignment.subject_id = resolved_subject_id

        max_marks_raw = form.get("max_marks")
        if max_marks_raw is not None and str(max_marks_raw).strip():
            try:
                mm = float(max_marks_raw)
                if mm <= 0:
                    raise ValueError
                assignment.max_marks = mm
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="max_marks must be a positive number.",
                )

        unit_raw = form.get("unit")
        if unit_raw is not None and str(unit_raw).strip():
            try:
                u = int(unit_raw)
                if u < 1:
                    raise ValueError
                assignment.unit = u
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="unit must be a positive integer (e.g. 1, 2, 3).",
                )

        # Check duplicate unit assessment on update
        if assignment.class_id is not None:
            dup = (
                db.query(Assignment)
                .filter(
                    Assignment.class_id == assignment.class_id,
                    func.lower(Assignment.subject) == assignment.subject.lower(),
                    Assignment.unit == assignment.unit,
                    Assignment.id != assignment.id,
                )
                .first()
            )
            if dup:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An assessment already exists for Unit {assignment.unit} in '{assignment.subject}' for this class. Each unit contains only one assessment.",
                )

        # Optional replacement PDF file
        new_file_path = None
        new_storage_backend = None
        old_file_path = None
        old_storage_backend = None
        if upload_file and hasattr(upload_file, "filename") and upload_file.filename:
            old_file_path = assignment.file_path
            old_storage_backend = assignment.storage_backend
            new_file_path, new_file_name, new_file_size, new_storage_backend = validate_and_save_pdf(upload_file)

            assignment.file_path = new_file_path
            assignment.file_name = new_file_name
            assignment.file_size = new_file_size
            assignment.storage_backend = new_storage_backend
        # When publishing (non-draft), require at least one of instructions or question PDF
        if str(assignment.status).lower() != "draft":
            has_desc = bool(assignment.description and str(assignment.description).strip())
            has_pdf = bool(new_file_path or assignment.file_path)
            if not has_desc and not has_pdf:
                if new_file_path:
                    try:
                        delete_file(new_file_path, storage_backend=new_storage_backend)
                    except Exception:
                        pass
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="At least one of Instructions or Question PDF is required when publishing.",
                )

        try:
            db.commit()
            db.refresh(assignment)

            if new_file_path and old_file_path:
                try:
                    delete_file(old_file_path, storage_backend=old_storage_backend)
                except Exception:
                    pass

            return assignment
        except Exception:
            db.rollback()
            logger.exception("Database error while updating assignment %s", id)
            if new_file_path:
                try:
                    delete_file(new_file_path, storage_backend=new_storage_backend)
                except Exception:
                    pass
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to update assignment due to an internal error.",
            )

    else:
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid JSON payload format.",
            )

        try:
            assignment_in = AssignmentUpdate(**body)
        except Exception as err:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(err),
            )

        update_data = assignment_in.model_dump(exclude_unset=True)
        if "class_id" in update_data:
            target_class_id = update_data["class_id"]
            if target_class_id is None:
                if is_institutional_class(original_class):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Institutional assignments cannot be detached from their class.",
                    )
                if original_class_id is not None and is_institutional_teacher(db, teacher.id):
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="Institutional teachers cannot detach an assignment into a standalone assignment.",
                    )
            else:
                target_cls_obj = db.query(Class).filter(Class.id == target_class_id).first()
                if not target_cls_obj:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Class with ID {target_class_id} not found.",
                    )

        # Check final class_id and semester_id consistency
        final_class_id = update_data.get("class_id", assignment.class_id)
        final_sem_id = update_data.get("semester_id", assignment.semester_id)
        cls = db.query(Class).filter(Class.id == final_class_id).first() if final_class_id else None

        if is_institutional_class(cls):
            _reject_institutional_policy_overrides(update_data)
            for field in (*_V1_POLICY_FIELDS, *_POLICY_OVERRIDE_FIELDS):
                update_data.pop(field, None)
            update_data.update(_institutional_class_policy_defaults(db, cls.id))
            for field in _POLICY_OVERRIDE_FIELDS:
                update_data[field] = None

        if "semester_id" in update_data:
            target_sem_id = update_data["semester_id"]
            if target_sem_id is not None:
                sem = db.query(Semester).filter(Semester.id == target_sem_id).first()
                if not sem:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Semester with ID {target_sem_id} not found.",
                    )
                if not is_institutional_class(cls) and sem.teacher_id != teacher.id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="You can only publish assignments to semesters you own.",
                    )

        if cls:
            if cls.semester_id is None:
                if final_sem_id is not None:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Class {cls.id} is an independent class and does not belong to any semester.",
                    )
                final_sem_id = None
                update_data["semester_id"] = None
            else:
                if final_sem_id is not None and final_sem_id != cls.semester_id:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"Class {cls.id} belongs to semester {cls.semester_id}, not semester {final_sem_id}.",
                    )
                final_sem_id = cls.semester_id
                update_data["semester_id"] = final_sem_id

        if final_sem_id is not None:
            if not final_class_id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Assignments created within a semester must be assigned to a specific subject/class (cannot be General / Unassigned).",
                )

        sub_count = db.query(Submission).filter(Submission.assignment_id == id).count()
        if sub_count > 0:
            if "class_id" in update_data and update_data["class_id"] != assignment.class_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot change the class of an assignment that already has student submissions.",
                )
            if "subject_id" in update_data and update_data["subject_id"] != assignment.subject_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot change the subject of an assignment that already has student submissions.",
                )

        # Validate class-subject relationship & target CST authorization
        if cls is not None:
            _ensure_legacy_class_access_before_subject_lookup(db, cls, teacher.id)

        final_subject = update_data.get("subject", assignment.subject)
        if "subject_id" in update_data:
            final_subject_id = update_data["subject_id"]
        elif (
            ("subject" in update_data and (update_data["subject"] or "").strip().lower() != (assignment.subject or "").strip().lower())
            or ("class_id" in update_data and update_data["class_id"] != assignment.class_id)
        ):
            final_subject_id = None
        else:
            final_subject_id = assignment.subject_id

        resolved_subject, resolved_subject_id = validate_class_subject_relationship(
            db, final_class_id, final_subject, final_subject_id
        )
        if cls is not None:
            verify_teacher_can_manage_class_subject(db, cls, resolved_subject_id, teacher.id)
        if sub_count > 0 and resolved_subject_id != assignment.subject_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot change the subject of an assignment that already has student submissions.",
            )

        update_data["subject"] = resolved_subject
        update_data["subject_id"] = resolved_subject_id

        target_status = update_data.get("status", assignment.status)
        if str(target_status).lower() != "draft":
            target_desc = update_data.get("description", assignment.description)
            has_desc = bool(target_desc and str(target_desc).strip())
            has_pdf = bool(assignment.file_path)
            if not has_desc and not has_pdf:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="At least one of Instructions or Question PDF is required when publishing.",
                )

        for field, value in update_data.items():
            setattr(assignment, field, value)

        if assignment.class_id is not None:
            dup = (
                db.query(Assignment)
                .filter(
                    Assignment.class_id == assignment.class_id,
                    func.lower(Assignment.subject) == assignment.subject.lower(),
                    Assignment.unit == assignment.unit,
                    Assignment.id != assignment.id,
                )
                .first()
            )
            if dup:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An assessment already exists for Unit {assignment.unit} in '{assignment.subject}' for this class. Each unit contains only one assessment.",
                )

        db.commit()
        db.refresh(assignment)
        return assignment


@router.delete("/{id}", summary="Delete an assignment")
def delete_assignment(
    id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Deletes an assignment from PostgreSQL by ID and removes any associated file from disk.
    Only the owning teacher may delete the assignment.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    # Clean up submission files from storage if any
    for sub in (assignment.submissions or []):
        if sub.file_path:
            try:
                delete_file(sub.file_path, storage_backend=sub.storage_backend)
            except Exception:
                pass

    if assignment.file_path:
        try:
            delete_file(assignment.file_path, storage_backend=assignment.storage_backend)
        except Exception:
            pass

    db.delete(assignment)
    db.commit()
    return {"message": f"Assignment with ID {id} successfully deleted", "id": id}


@router.get("/{id}/download", summary="Download assignment question PDF")
def download_assignment_pdf(
    id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Secure download endpoint for the question PDF attached to an assignment.
    Students can download assignment PDFs ONLY for classes they have joined.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    # Scoped authorization
    if current_user.role == "student":
        if assignment.status == "draft":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Draft assignments are not visible to students.",
            )
        if not assignment.class_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You are not enrolled in the class for this assignment.",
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
                detail="Access denied: You are not enrolled in the class for this assignment.",
            )
    elif current_user.role == "teacher":
        verify_teacher_assignment_ownership(assignment, current_user.id)
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    return serve_assignment_pdf(assignment, content_disposition="inline")


# ==========================================================================
# Student Assignment Submissions
# ==========================================================================

ALLOWED_SUBMISSION_EXTENSIONS = {".pdf", ".docx", ".doc", ".zip", ".txt"}
UPLOAD_READ_CHUNK_SIZE = 64 * 1024


def validate_submission_upload(file: UploadFile) -> tuple[bytes, str, int, str]:
    """
    Validates a student submission upload using bounded chunked reads:
    1. Valid filename and allowed extension (PDF, DOCX, DOC, TXT, ZIP).
    2. Non-empty and <= settings.max_upload_size_bytes.
    3. Format checks (%PDF- magic bytes for PDF files).
    Returns: (file_bytes, sanitized_display_name, file_size, sha256_hex)
    """
    if not file or not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is missing or invalid.",
        )

    file_ext = Path(file.filename).suffix.lower()
    if file_ext not in ALLOWED_SUBMISSION_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file type: '{file_ext}' is not supported. Allowed formats are PDF, DOCX, DOC, TXT, and ZIP.",
        )

    try:
        file.file.seek(0)
    except Exception:
        pass

    chunks: List[bytes] = []
    file_size = 0
    max_bytes = settings.max_upload_size_bytes
    while True:
        chunk = file.file.read(min(UPLOAD_READ_CHUNK_SIZE, max_bytes - file_size + 1))
        if not chunk:
            break
        file_size += len(chunk)
        if file_size > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"File size exceeds the maximum allowed limit of {settings.MAX_UPLOAD_SIZE_MB}MB.",
            )
        chunks.append(chunk)

    contents = b"".join(chunks)

    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded submission file is empty.",
        )

    # Magic-bytes verification for PDF files
    if file_ext == ".pdf" and not contents.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file format: file must be a valid PDF document (missing %PDF- header).",
        )

    # Sanitize the original filename for presentation/download headers
    clean_display_name = re.sub(r"[^a-zA-Z0-9_.-]", "_", Path(file.filename).name)
    if not clean_display_name.lower().endswith(file_ext):
        clean_display_name += file_ext

    file_sha256 = hashlib.sha256(contents).hexdigest()
    return contents, clean_display_name, file_size, file_sha256


def serialize_submission(sub: Submission, viewer_role: str = "teacher") -> SubmissionResponse:
    """
    Helper to convert Submission model to SubmissionResponse without exposing server file paths.
    Enforces privacy wall:
    - If viewer is student and status is NOT 'released', marks, feedback, and timestamps are masked.
    - If viewer is teacher, or status is 'released', full grade and feedback are returned.
    """
    is_teacher = (viewer_role == "teacher")
    is_released = (sub.status == "released")
    show_grade = is_teacher or is_released

    assignment_max_marks = float(sub.assignment.max_marks) if (sub.assignment and sub.assignment.max_marks is not None) else 100.0

    v2_sub_status = sub.submission_status or ("GRADED" if sub.status in ("graded", "released") else ("SUBMITTED" if sub.status == "submitted" else "NOT_SUBMITTED"))
    v2_verif_status = sub.verification_status or "NOT_REQUIRED"
    v2_grad_status = sub.grading_status or ("RELEASED" if sub.status == "released" else ("DRAFT" if sub.status == "graded" else "UNGRADED"))

    return SubmissionResponse(
        id=sub.id,
        assignment_id=sub.assignment_id,
        student_id=sub.student_id,
        student_name=sub.student.full_name if sub.student else None,
        student_email=sub.student.email if sub.student else None,
        file_name=sub.file_name,
        file_size=sub.file_size,
        notes=sub.notes,
        submitted_at=sub.submitted_at,
        is_late=sub.is_late,
        grade=float(sub.grade) if (show_grade and sub.grade is not None) else None,
        feedback=sub.feedback if show_grade else None,
        status=sub.status if show_grade else "submitted",
        submission_status=v2_sub_status,
        verification_status=v2_verif_status,
        grading_status=v2_grad_status if is_teacher else ("RELEASED" if is_released else "UNGRADED"),
        active_version_id=sub.active_version_id,
        published_grade_id=sub.published_grade_id,
        effective_score=float(sub.grade) if (show_grade and sub.grade is not None) else None,
        graded_at=sub.graded_at if show_grade else None,
        released_at=sub.released_at if (is_released or is_teacher) else None,
        max_marks=assignment_max_marks,
        resubmission_allowed=sub.resubmission_allowed or False,
        resubmission_deadline=sub.resubmission_deadline,
        resubmission_note=sub.resubmission_note,
        attempt_number=sub.attempt_number or 1,
        download_url=f"/api/assignments/{sub.assignment_id}/submissions/{sub.id}/download",
        preview_url=f"/api/assignments/{sub.assignment_id}/submissions/{sub.id}/preview",
    )


@router.post(
    "/{id}/submissions",
    response_model=SubmissionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit work for an assignment (Student only)",
)
async def submit_assignment_work(
    id: int,
    request: Request,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    """
    Submits completed work against an assignment.
    - Only students enrolled in the assignment's class can submit.
    - Enforces one submission per student per assignment.
    - Evaluates whether the submission is late based on assignment.due_date.
    - Validates file type and size.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    if assignment.status == "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot submit work to a draft assignment.",
        )

    if not assignment.class_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not enrolled in the class for this assignment.",
        )

    is_enrolled = (
        db.query(ClassEnrollment)
        .filter(
            ClassEnrollment.class_id == assignment.class_id,
            ClassEnrollment.student_id == student.id,
        )
        .first()
    )
    if not is_enrolled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not enrolled in the class for this assignment.",
        )

    now = datetime.now(timezone.utc)

    # Fail fast on draft/late/resubmission policy rules before parsing/staging uploaded file
    existing_pre = (
        db.query(Submission)
        .filter(
            Submission.assignment_id == id,
            Submission.student_id == student.id,
        )
        .first()
    )
    evaluate_submission_attempt(
        db=db,
        assignment=assignment,
        student_id=student.id,
        existing=existing_pre,
        now=now,
    )

    content_type = request.headers.get("content-type", "")
    if not (content_type.startswith("multipart/form-data") or content_type.startswith("application/x-www-form-urlencoded")):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported content type. Send multipart/form-data with a completed-work file.",
        )

    form = await request.form()
    upload_file = form.get("file")
    notes = form.get("notes")

    if not upload_file or not hasattr(upload_file, "filename") or not upload_file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A completed-work file is required for submission.",
        )

    file_bytes, clean_display_name, file_size, file_sha256 = validate_submission_upload(upload_file)

    lease = stage_file(
        db=db,
        user_id=student.id,
        assignment_id=assignment.id,
        file_bytes=file_bytes,
        original_filename=clean_display_name,
    )
    lease = finalize_staged_upload(db=db, staging_token=lease.staging_token)

    saved_file_path = lease.final_target_path
    storage_backend = lease.storage_backend
    old_file_path_to_delete: Optional[str] = None
    old_storage_backend: Optional[str] = None

    try:
        sub_query = db.query(Submission).filter(
            Submission.assignment_id == id,
            Submission.student_id == student.id,
        )
        bind = db.get_bind()
        if bind and bind.dialect.name in ("postgresql", "mysql"):
            sub_query = sub_query.with_for_update()
        existing = sub_query.first()

        # Re-evaluate policy under row lock before committing metadata
        decision = evaluate_submission_attempt(
            db=db,
            assignment=assignment,
            student_id=student.id,
            existing=existing,
            now=now,
        )
        eff_policy = decision.effective_policy
        init_verif = "PENDING" if eff_policy.require_physical_sign else "NOT_REQUIRED"

        if existing:
            was_authorized_resubmission = bool(existing.resubmission_allowed)
            if was_authorized_resubmission:
                # Preserve current submission in history for teacher-authorized resubmissions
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
            elif existing.file_path and existing.file_path != saved_file_path:
                # Defer deleting old ungraded until_due file until after db.commit() succeeds
                old_file_path_to_delete = existing.file_path
                old_storage_backend = existing.storage_backend

            # Update existing submission
            existing.file_path = saved_file_path
            existing.file_name = clean_display_name
            existing.file_size = file_size
            existing.storage_backend = storage_backend
            existing.notes = str(notes).strip() if notes and str(notes).strip() else None
            existing.submitted_at = now
            existing.is_late = decision.is_late
            existing.status = "submitted"
            existing.submission_status = "SUBMITTED"
            existing.verification_status = init_verif
            existing.grading_status = "UNGRADED"
            existing.published_grade_id = None
            existing.grade = None
            existing.feedback = None
            existing.graded_at = None
            existing.released_at = None
            existing.resubmission_allowed = False
            existing.resubmission_deadline = None
            existing.resubmission_note = None

            max_v = (
                db.query(func.max(SubmissionVersion.version_number))
                .filter(SubmissionVersion.submission_id == existing.id)
                .scalar()
                or 0
            )
            ver_num = max(existing.attempt_number or 1, max_v + 1)
            existing.attempt_number = ver_num

            new_v = SubmissionVersion(
                submission_id=existing.id,
                version_number=ver_num,
                file_path=saved_file_path,
                file_name=clean_display_name,
                file_size=file_size,
                storage_backend=storage_backend,
                file_sha256=file_sha256,
                notes=existing.notes,
                submitted_at=now,
                original_is_late=decision.is_late,
                original_late_minutes=decision.late_minutes,
                is_late=decision.is_late,
                late_minutes=decision.late_minutes,
                snapshot_due_date=decision.effective_deadline,
                snapshot_require_physical_sign=eff_policy.require_physical_sign,
                snapshot_block_grading_until_verified=eff_policy.block_grading_until_verified,
                snapshot_allow_late=eff_policy.allow_late,
                snapshot_grace_period_minutes=eff_policy.grace_period_minutes,
                snapshot_late_penalty_percent=eff_policy.late_penalty_percent,
                snapshot_resubmission_policy=eff_policy.resubmission_policy,
            )
            db.add(new_v)
            db.flush()
            existing.active_version_id = new_v.id

            db.commit()
            db.refresh(existing)

            if old_file_path_to_delete:
                try:
                    delete_file(old_file_path_to_delete, storage_backend=old_storage_backend)
                except Exception:
                    logger.warning("Failed to delete replaced submission file %s after commit", old_file_path_to_delete)

            create_notification(
                db=db,
                user_id=student.id,
                title="Resubmission Received",
                message=f"Your resubmission for '{assignment.title}' (Attempt #{existing.attempt_number}) has been received.",
                notif_type="submission_received",
                link="/#assignments",
            )
            target_teacher_id = resolve_authoritative_assignment_teacher_id(db, assignment)
            if target_teacher_id is not None:
                create_notification(
                    db=db,
                    user_id=target_teacher_id,
                    title="Resubmission Received",
                    message=f"{student.full_name} resubmitted '{assignment.title}' (Attempt #{existing.attempt_number}).",
                    notif_type="submission_received",
                    link="/#assignments",
                )
            return serialize_submission(existing)
        else:
            submission = Submission(
                assignment_id=assignment.id,
                student_id=student.id,
                file_path=saved_file_path,
                file_name=clean_display_name,
                file_size=file_size,
                storage_backend=storage_backend,
                notes=str(notes).strip() if notes and str(notes).strip() else None,
                submitted_at=now,
                is_late=decision.is_late,
                attempt_number=1,
                submission_status="SUBMITTED",
                verification_status=init_verif,
                grading_status="UNGRADED",
                status="submitted",
            )
            db.add(submission)
            db.flush()

            v1 = SubmissionVersion(
                submission_id=submission.id,
                version_number=1,
                file_path=saved_file_path,
                file_name=clean_display_name,
                file_size=file_size,
                storage_backend=storage_backend,
                file_sha256=file_sha256,
                notes=submission.notes,
                submitted_at=now,
                original_is_late=decision.is_late,
                original_late_minutes=decision.late_minutes,
                is_late=decision.is_late,
                late_minutes=decision.late_minutes,
                snapshot_due_date=decision.effective_deadline,
                snapshot_require_physical_sign=eff_policy.require_physical_sign,
                snapshot_block_grading_until_verified=eff_policy.block_grading_until_verified,
                snapshot_allow_late=eff_policy.allow_late,
                snapshot_grace_period_minutes=eff_policy.grace_period_minutes,
                snapshot_late_penalty_percent=eff_policy.late_penalty_percent,
                snapshot_resubmission_policy=eff_policy.resubmission_policy,
            )
            db.add(v1)
            db.flush()
            submission.active_version_id = v1.id
            db.commit()
            db.refresh(submission)

            create_notification(
                db=db,
                user_id=student.id,
                title="Submission Received",
                message=f"Your submission for '{assignment.title}' was successfully received.",
                notif_type="submission_received",
                link="/#assignments",
            )
            target_teacher_id = resolve_authoritative_assignment_teacher_id(db, assignment)
            if target_teacher_id is not None:
                create_notification(
                    db=db,
                    user_id=target_teacher_id,
                    title="New Submission Received",
                    message=f"{student.full_name} submitted '{assignment.title}'.",
                    notif_type="submission_received",
                    link="/#assignments",
                )
            return serialize_submission(submission)
    except IntegrityError:
        db.rollback()
        if saved_file_path:
            try:
                delete_file(saved_file_path, storage_backend=storage_backend)
            except Exception:
                logger.warning("Failed to remove staged submission file %s after rollback", saved_file_path)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This submission was updated concurrently. Please retry your upload.",
        )
    except HTTPException:
        db.rollback()
        if saved_file_path:
            try:
                delete_file(saved_file_path, storage_backend=storage_backend)
            except Exception:
                logger.warning("Failed to remove staged submission file %s after failure", saved_file_path)
        raise
    except Exception:
        db.rollback()
        logger.exception("Database error while saving submission for assignment %s", id)
        if saved_file_path:
            try:
                delete_file(saved_file_path, storage_backend=storage_backend)
            except Exception:
                pass
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save submission due to an internal error.",
        )


@router.get(
    "/{id}/submissions/me",
    response_model=SubmissionResponse,
    summary="View own submission for an assignment (Student only)",
)
def get_my_submission(
    id: int,
    student: User = Depends(require_student),
    db: Session = Depends(get_db),
):
    """
    Allows an enrolled student to view their own submission details and late status.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    if not assignment.class_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not enrolled in the class for this assignment.",
        )

    is_enrolled = (
        db.query(ClassEnrollment)
        .filter(
            ClassEnrollment.class_id == assignment.class_id,
            ClassEnrollment.student_id == student.id,
        )
        .first()
    )
    if not is_enrolled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You are not enrolled in the class for this assignment.",
        )

    submission = (
        db.query(Submission)
        .filter(
            Submission.assignment_id == id,
            Submission.student_id == student.id,
        )
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No submission found for this assignment.",
        )

    return serialize_submission(submission, viewer_role="student")


@router.get(
    "/{id}/submissions/{submission_id}/download",
    summary="Download student submission file (Authorized Teacher or Submitting Student)",
)
def download_submission_file(
    id: int,
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Secure download endpoint for student-submitted work.
    - Submitting student can download their own submission.
    - Class-owning teacher can download any student's submission.
    - Unauthorized students or other teachers are denied (403).
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    submission = (
        db.query(Submission)
        .filter(
            Submission.id == submission_id,
            Submission.assignment_id == id,
        )
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    if current_user.role == "student":
        if submission.student_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You cannot download another student's submission.",
            )
    elif current_user.role == "teacher":
        verify_teacher_assignment_ownership(assignment, current_user.id)
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    return serve_submission_file(submission, content_disposition="attachment")


@router.get(
    "/{id}/submissions",
    response_model=List[SubmissionResponse],
    summary="List all submissions for an assignment (Teacher only)",
)
def list_assignment_submissions(
    id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Allows the owning teacher to view all student submissions for an assignment without exposing server file paths.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    submissions = (
        db.query(Submission)
        .filter(Submission.assignment_id == id)
        .order_by(Submission.submitted_at.desc())
        .all()
    )

    return [serialize_submission(s, viewer_role="teacher") for s in submissions]


@router.get(
    "/{id}/submissions/{submission_id}/preview",
    summary="In-browser PDF preview of student submission (Owning Teacher or Submitting Student)",
)
def preview_submission_file(
    id: int,
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Streams the student's submission file for in-browser preview if it is a PDF.
    Non-PDF submissions return HTTP 415 Unsupported Media Type with download guidance.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    submission = (
        db.query(Submission)
        .filter(
            Submission.id == submission_id,
            Submission.assignment_id == id,
        )
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    if current_user.role == "student":
        if submission.student_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: You cannot preview another student's submission.",
            )
    elif current_user.role == "teacher":
        verify_teacher_assignment_ownership(assignment, current_user.id)
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied.",
        )

    file_ext = Path(submission.file_name).suffix.lower()
    if file_ext == ".pdf":
        return serve_submission_file(submission, content_disposition="inline")
    elif file_ext == ".docx":
        # For DOCX, we need to stream the content for conversion
        storage = get_storage_backend(getattr(submission, "storage_backend", None))
        try:
            if not storage.exists(submission.file_path):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="File not found in storage.",
                )
            # Read the entire file for conversion (DOCX files are small)
            docx_bytes = storage.read(submission.file_path)
        except InvalidStoragePathError:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="File not found in storage.",
            )

        try:
            conversion_result = mammoth.convert_to_html(io.BytesIO(docx_bytes))
            raw_html = conversion_result.value
        except Exception as exc:
            logger.warning("Failed to convert DOCX submission %s for preview: %s", submission.id, exc)
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unable to preview document: The DOCX file is corrupted, encrypted, or invalid.",
            )

        sanitized_body = sanitize_docx_html(raw_html)
        full_html = wrap_docx_html(sanitized_body, title=submission.file_name or "Document Preview")

        return Response(
            content=full_html,
            media_type="text/html; charset=utf-8",
            headers={
                "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline';",
                "X-Content-Type-Options": "nosniff",
            },
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="In-browser preview is available for PDF and DOCX files only. Please use the download endpoint.",
        )


def sanitize_docx_html(raw_html: str) -> str:
    """
    Sanitizes HTML generated from DOCX conversion:
    1. Removes dangerous elements (script, style, iframe, object, embed, applet, form)
    2. Strips inline event handlers (onclick, onload, onerror, etc.)
    3. Neutralizes javascript: and data: schemes in href attributes
    4. Strips remote image/resource sources (http://, https://, //) to prevent external tracking/requests
    """
    dangerous_blocks = [
        r"<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>",
        r"<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>",
        r"<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>",
        r"<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>",
        r"<embed\b[^>]*>",
        r"<applet\b[^<]*(?:(?!<\/applet>)<[^<]*)*<\/applet>",
        r"<form\b[^<]*(?:(?!<\/form>)<[^<]*)*<\/form>",
    ]
    cleaned = raw_html
    for pattern in dangerous_blocks:
        cleaned = re.sub(pattern, "", cleaned, flags=re.IGNORECASE)

    # Strip any remaining disallowed tags
    cleaned = re.sub(
        r"<\/?(script|style|iframe|object|embed|applet|form|input|button|link|meta|base)\b[^>]*>",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )

    # Strip inline event handlers: onclick="...", onload='...', etc.
    cleaned = re.sub(r'\s+on[a-zA-Z]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)', "", cleaned)

    # Neutralize dangerous URI schemes in href attributes
    cleaned = re.sub(
        r'href\s*=\s*(?:"javascript:[^"]*"|\'javascript:[^\']*\'|javascript:[^\s>]+)',
        'href="#"',
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r'href\s*=\s*(?:"data:[^"]*"|\'data:[^\']*\'|data:[^\s>]+)',
        'href="#"',
        cleaned,
        flags=re.IGNORECASE,
    )

    # Strip remote resources (http://, https://, //) from src attributes
    cleaned = re.sub(
        r'src\s*=\s*(?:"https?:[^"]*"|\'https?:[^\']*\'|https?:[^\s>]+)',
        'src=""',
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r'src\s*=\s*(?:"\/\/[^"]*"|\'\/\/[^\']*\'|\/\/[^\s>]+)',
        'src=""',
        cleaned,
        flags=re.IGNORECASE,
    )

    return cleaned


def wrap_docx_html(body_html: str, title: str = "Document Preview") -> str:
    """
    Wraps sanitized DOCX HTML into a standalone, styled document with strict CSP meta tag.
    Preserves headings, paragraphs, tables, lists, and inline styles in a clean, readable layout.
    """
    escaped_title = html.escape(title)
    rendered_body = body_html.strip() if body_html.strip() else "<p style='color: #64748b; font-style: italic;'>[This document has no readable text content.]</p>"

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escaped_title}</title>
  <style>
    *, *::before, *::after {{
      box-sizing: border-box;
    }}
    html {{
      width: 100%;
      max-width: 100%;
      overflow-x: hidden;
    }}
    body {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
      color: #1e293b;
      background-color: #ffffff;
      padding: clamp(1rem, 3vw, 2.25rem);
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      overflow-x: hidden;
      overflow-wrap: anywhere;
      word-wrap: break-word;
      word-break: break-word;
    }}
    h1, h2, h3, h4, h5, h6, p, li, blockquote, a {{
      max-width: 100%;
      overflow-wrap: anywhere;
      word-break: break-word;
    }}
    h1, h2, h3, h4, h5, h6 {{
      color: #0f172a;
      font-weight: 700;
      line-height: 1.25;
      margin-top: 1.5em;
      margin-bottom: 0.5em;
    }}
    h1 {{ font-size: 1.75rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.4rem; }}
    h2 {{ font-size: 1.4rem; }}
    h3 {{ font-size: 1.2rem; }}
    p {{
      margin-top: 0;
      margin-bottom: 1em;
      color: #334155;
    }}
    table {{
      border-collapse: collapse;
      width: 100%;
      max-width: 100%;
      table-layout: fixed;
      margin: 1.5em 0;
      font-size: clamp(0.8rem, 1.8vw, 0.95rem);
    }}
    th, td {{
      border: 1px solid #cbd5e1;
      padding: 0.5rem 0.65rem;
      text-align: left;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
    }}
    th {{
      background-color: #f1f5f9;
      font-weight: 600;
      color: #0f172a;
    }}
    tr:nth-child(even) {{
      background-color: #f8fafc;
    }}
    ul, ol {{
      margin-top: 0;
      margin-bottom: 1em;
      padding-left: 1.5em;
      color: #334155;
    }}
    li {{ margin-bottom: 0.35em; }}
    img, svg, figure {{
      max-width: 100%;
      height: auto;
      border-radius: 4px;
      margin: 1em 0;
    }}
    blockquote {{
      border-left: 4px solid #6366f1;
      padding-left: 1rem;
      margin: 1.2em 0;
      color: #475569;
      font-style: italic;
    }}
    strong {{ font-weight: 600; color: #0f172a; }}
    code, pre {{
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #f1f5f9;
      padding: 0.2em 0.4em;
      border-radius: 4px;
      font-size: 0.9em;
      max-width: 100%;
      overflow-wrap: anywhere;
      word-break: break-word;
    }}
    pre {{
      white-space: pre-wrap;
      padding: 0.75rem 1rem;
    }}
  </style>
</head>
<body>
  {rendered_body}
</body>
</html>"""



@router.put(
    "/{id}/submissions/{submission_id}/grade",
    response_model=SubmissionResponse,
    summary="Grade or update marks and feedback for a student submission (Teacher only)",
)
def grade_submission(
    id: int,
    submission_id: int,
    payload: GradeSubmissionRequest,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Saves marks and feedback for a student submission as a draft (status='graded').
    Never releases grades to students. Validates 0 <= grade <= assignment.max_marks.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    sub_query = (
        db.query(Submission)
        .filter(
            Submission.id == submission_id,
            Submission.assignment_id == id,
        )
    )
    bind = db.get_bind()
    if bind and bind.dialect.name in ("postgresql", "mysql"):
        sub_query = sub_query.with_for_update()
    submission = sub_query.first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    eff_policy = resolve_effective_policy(db, assignment_id=assignment.id)
    if eff_policy.block_grading_until_verified and submission.verification_status != "VERIFIED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Grading is blocked by policy: physical verification is strictly required before evaluation.",
        )

    # Validate grade against assignment max_marks
    if payload.grade < 0.0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Grade cannot be negative.",
        )
    if assignment.max_marks is not None and payload.grade > assignment.max_marks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Grade cannot exceed assignment maximum marks of {assignment.max_marks}.",
        )

    submission.grade = payload.grade
    submission.feedback = payload.feedback.strip() if payload.feedback else None
    if submission.status != "released":
        submission.status = "graded"
        submission.grading_status = "DRAFT"
    else:
        submission.grading_status = "RELEASED"
    submission.submission_status = "GRADED"
    submission.graded_at = datetime.now(timezone.utc)
    submission.graded_by_id = teacher.id

    if submission.active_version_id:
        g = (
            db.query(Grade)
            .filter(
                Grade.submission_version_id == submission.active_version_id,
                Grade.is_authoritative == True,
            )
            .first()
        )
        if g:
            g.score = payload.grade
            g.max_marks = assignment.max_marks or 100.0
            g.feedback = submission.feedback
            g.grader_id = teacher.id
            g.updated_at = submission.graded_at
        else:
            g = Grade(
                submission_id=submission.id,
                submission_version_id=submission.active_version_id,
                grader_id=teacher.id,
                score=payload.grade,
                max_marks=assignment.max_marks or 100.0,
                feedback=submission.feedback,
                is_authoritative=True,
                graded_at=submission.graded_at,
            )
            db.add(g)
            db.flush()
        if submission.status == "released":
            submission.published_grade_id = g.id

    db.commit()
    db.refresh(submission)

    return serialize_submission(submission, viewer_role="teacher")


@router.post(
    "/{id}/submissions/{submission_id}/release",
    response_model=SubmissionResponse,
    summary="Release grade and feedback to student for a single submission (Teacher only)",
)
def release_single_submission_grade(
    id: int,
    submission_id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Releases a graded submission to the student (status='released').
    Rejects submissions that have not yet been graded.
    Repeated release requests on already-released submissions are safely idempotent.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    submission = (
        db.query(Submission)
        .filter(
            Submission.id == submission_id,
            Submission.assignment_id == id,
        )
        .with_for_update()
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    if submission.grade is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot release un-graded submission. Please grade the submission first.",
        )

    was_already_released = submission.status == "released" and submission.grading_status == "RELEASED"
    submission.status = "released"
    submission.grading_status = "RELEASED"
    submission.submission_status = "GRADED"
    if not submission.released_at:
        submission.released_at = datetime.now(timezone.utc)

    newly_published_grade = False
    if submission.active_version_id:
        g = (
            db.query(Grade)
            .filter(
                Grade.submission_version_id == submission.active_version_id,
                Grade.is_authoritative == True,
            )
            .first()
        )
        if g:
            already_published_grade = (
                was_already_released and submission.published_grade_id == g.id
            )
            submission.published_grade_id = g.id
            if not already_published_grade:
                newly_published_grade = True
                rel_ev = GradeReleaseEvent(
                    submission_id=submission.id,
                    grade_id=g.id,
                    event_type="RELEASE",
                    actor_id=teacher.id,
                    channel="single_manual",
                    created_at=submission.released_at,
                )
                db.add(rel_ev)

    db.commit()
    db.refresh(submission)

    if not was_already_released or newly_published_grade:
        create_notification(
            db=db,
            user_id=submission.student_id,
            title="Grade Released",
            message=f"Your grade for '{assignment.title}' is now released: {submission.grade}/{assignment.max_marks}.",
            notif_type="grade_released",
            link="/#assignments",
        )

    return serialize_submission(submission, viewer_role="teacher")


@router.post(
    "/{id}/release-grades",
    response_model=ReleaseGradesResponse,
    summary="Release grades for all graded submissions or a specified subset (Teacher only)",
)
def release_assignment_grades(
    id: int,
    payload: Optional[ReleaseGradesRequest] = None,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Atomically releases grades for graded submissions under an assignment.
    Ungraded submissions remain 'submitted' and are unaffected.
    Rolls back the entire transaction if any failure occurs.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    query = (
        db.query(Submission)
        .filter(
            Submission.assignment_id == id,
            Submission.grade.isnot(None),
            Submission.status != "released",
        )
    )

    if payload and payload.submission_ids is not None:
        if len(payload.submission_ids) == 0:
            return ReleaseGradesResponse(
                released_count=0,
                message="No submissions selected for release."
            )
        query = query.filter(Submission.id.in_(payload.submission_ids))

    bind = db.get_bind()
    if bind and bind.dialect.name in ("postgresql", "mysql"):
        query = query.with_for_update()

    try:
        submissions_to_release = query.all()
        now_utc = datetime.now(timezone.utc)
        count = len(submissions_to_release)

        for sub in submissions_to_release:
            sub.status = "released"
            sub.grading_status = "RELEASED"
            sub.submission_status = "GRADED"
            if not sub.released_at:
                sub.released_at = now_utc

            if sub.active_version_id:
                g = (
                    db.query(Grade)
                    .filter(
                        Grade.submission_version_id == sub.active_version_id,
                        Grade.is_authoritative == True,
                    )
                    .first()
                )
                if g:
                    sub.published_grade_id = g.id
                    rel_ev = GradeReleaseEvent(
                        submission_id=sub.id,
                        grade_id=g.id,
                        event_type="RELEASE",
                        actor_id=teacher.id,
                        channel="bulk_class",
                        created_at=now_utc,
                    )
                    db.add(rel_ev)

            create_notification(
                db=db,
                user_id=sub.student_id,
                title="Grade Released",
                message=f"Your grade for '{assignment.title}' is now released: {sub.grade}/{assignment.max_marks}.",
                notif_type="grade_released",
                link="/#assignments",
            )

        db.commit()

        return ReleaseGradesResponse(
            released_count=count,
            message=f"Successfully released grades for {count} student{'s' if count != 1 else ''}."
        )
    except Exception:
        db.rollback()
        logger.exception("Database transaction error while releasing grades for assignment %s", id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to release grades due to an internal error.",
        )


def sanitize_csv_value(value: any) -> str:
    """
    Prevents CSV formula injection (DDE attacks) for spreadsheet viewers.
    Prefixes cells starting with =, +, -, @, \\t, or \\r with a single quote.
    """
    if value is None:
        return ""
    val_str = str(value)
    if val_str and val_str[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{val_str}"
    return val_str


@router.get(
    "/{id}/export/csv",
    summary="Export assignment submissions to CSV (Teacher only)",
)
def export_assignment_submissions_csv(
    id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Exports all student submissions for an assignment to CSV.
    Only the owning teacher is authorized (403 for non-owners/students).
    Includes student identifiers, submission status, grade, max marks, percentage, feedback, release status.
    All cells are sanitized against spreadsheet formula injection.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    submissions = (
        db.query(Submission)
        .filter(Submission.assignment_id == id)
        .order_by(Submission.submitted_at.desc())
        .all()
    )

    max_marks = float(assignment.max_marks) if assignment.max_marks is not None else 100.0
    safe_title = re.sub(r"[^\w\-]", "_", assignment.title.strip()).strip("_") or f"assignment_{id}"
    class_name = assignment.classroom.name if assignment.classroom else ""

    output = io.StringIO()
    writer = csv.writer(output, quoting=csv.QUOTE_MINIMAL)

    headers = [
        "Student ID",
        "Student Name",
        "Student Email",
        "Assignment Title",
        "Class",
        "Submitted At (UTC)",
        "Late Submission",
        "Submission Status",
        "Grade",
        "Maximum Marks",
        "Percentage",
        "Grade Released",
        "Released At (UTC)",
        "Teacher Feedback",
        "Submission Filename",
    ]
    writer.writerow(headers)

    for sub in submissions:
        student_id = sub.student_id
        student_name = sub.student.full_name if sub.student else ""
        student_email = sub.student.email if sub.student else ""
        submitted_at_str = sub.submitted_at.isoformat() if sub.submitted_at else ""
        is_late_str = "Yes" if sub.is_late else "No"
        status_str = sub.status
        grade_str = str(sub.grade) if sub.grade is not None else ""
        max_marks_str = str(max_marks)
        percentage_str = (
            f"{round((float(sub.grade) / max_marks) * 100, 2)}%"
            if sub.grade is not None
            else ""
        )
        grade_released_str = "Yes" if sub.status == "released" else "No"
        released_at_str = sub.released_at.isoformat() if sub.released_at else ""
        feedback_str = sub.feedback if sub.feedback else ""
        filename_str = sub.file_name if sub.file_name else ""

        row = [
            sanitize_csv_value(student_id),
            sanitize_csv_value(student_name),
            sanitize_csv_value(student_email),
            sanitize_csv_value(assignment.title),
            sanitize_csv_value(class_name),
            sanitize_csv_value(submitted_at_str),
            sanitize_csv_value(is_late_str),
            sanitize_csv_value(status_str),
            sanitize_csv_value(grade_str),
            sanitize_csv_value(max_marks_str),
            sanitize_csv_value(percentage_str),
            sanitize_csv_value(grade_released_str),
            sanitize_csv_value(released_at_str),
            sanitize_csv_value(feedback_str),
            sanitize_csv_value(filename_str),
        ]
        writer.writerow(row)

    csv_content = output.getvalue()
    filename = f"{safe_title}_submissions.csv"

    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"'
        },
    )


@router.get(
    "/{id}/export/zip",
    summary="Download all student-submitted files as a ZIP archive (Teacher only)",
)
def export_assignment_submissions_zip(
    id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """
    Packages all actual student-submitted files for an assignment into a ZIP archive.
    Only the owning teacher is authorized (403 for non-owners/students).
    CRITICAL: Never includes the teacher's original assignment attachment.
    Prevents path traversal, disambiguates collisions, and safely handles missing files.
    """
    assignment = db.query(Assignment).filter(Assignment.id == id).first()
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment with ID {id} not found",
        )

    verify_teacher_assignment_ownership(assignment, teacher.id)

    submissions = (
        db.query(Submission)
        .filter(Submission.assignment_id == id)
        .all()
    )

    safe_title = re.sub(r"[^\w\-]", "_", assignment.title.strip()).strip("_") or f"assignment_{id}"
    temp_zip = tempfile.NamedTemporaryFile(delete=False, suffix=".zip")
    temp_zip_path = temp_zip.name
    temp_zip.close()

    try:
        with zipfile.ZipFile(temp_zip_path, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            seen_filenames = set()

            for sub in submissions:
                if not sub.file_path:
                    continue

                sub_storage = get_storage_backend(getattr(sub, "storage_backend", None))
                # Check if file exists in storage; skip invalid or missing paths safely
                try:
                    if not sub_storage.exists(sub.file_path):
                        continue
                except InvalidStoragePathError:
                    logger.warning("Skipping invalid storage path during ZIP export for submission %s", sub.id)
                    continue

                # CRITICAL SECURITY: Never include teacher's assignment attachment
                if assignment.file_path and sub.file_path == assignment.file_path:
                    continue

                # Safe student name prefix
                raw_student_name = (
                    sub.student.full_name
                    if (sub.student and sub.student.full_name)
                    else f"student_{sub.student_id}"
                )
                student_slug = re.sub(r"[^\w\-]", "_", raw_student_name).strip("_") or f"student_{sub.student_id}"

                # Strip path traversal: use Path.name strictly
                original_basename = Path(sub.file_name or "submission").name
                safe_basename = re.sub(r"[^\w\.\-\s]", "_", original_basename).strip() or "submission.bin"

                base_arcname = f"{student_slug}_{sub.student_id}_{safe_basename}"

                # Disambiguate duplicate filenames in the archive
                candidate = base_arcname
                counter = 1
                arc_p = Path(base_arcname)
                stem = arc_p.stem
                suffix = arc_p.suffix

                while candidate.lower() in seen_filenames:
                    candidate = f"{stem}_{counter}{suffix}"
                    counter += 1

                seen_filenames.add(candidate.lower())

                # Read file from storage and write to zip
                try:
                    file_bytes = sub_storage.read(sub.file_path)
                except InvalidStoragePathError:
                    logger.warning("Skipping invalid storage path read during ZIP export for submission %s", sub.id)
                    continue
                zf.writestr(candidate, file_bytes)
    except Exception:
        if os.path.exists(temp_zip_path):
            os.unlink(temp_zip_path)
        raise

    zip_filename = f"{safe_title}_submissions.zip"

    return FileResponse(
        path=temp_zip_path,
        filename=zip_filename,
        media_type="application/zip",
        content_disposition_type="attachment",
        background=BackgroundTask(os.unlink, temp_zip_path),
    )
