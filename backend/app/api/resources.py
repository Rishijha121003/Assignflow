import logging
import os
from pathlib import Path
from typing import List, Optional
import uuid
from urllib.parse import urlsplit

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, require_teacher
from app.core.config import settings
from app.db.session import get_db
from app.models.classroom import Class, ClassEnrollment
from app.models.resource import ClassResource
from app.models.user import User
from app.schemas.resource import (
    ClassResourceCreate,
    ClassResourceResponse,
)

logger = logging.getLogger("assignflow.resources")
router = APIRouter(prefix="", tags=["resources"])


def serialize_resource(r: ClassResource) -> ClassResourceResponse:
    download_url = f"/api/resources/{r.id}/download" if r.file_path else None
    uploader_name = r.uploader.full_name if r.uploader else None
    return ClassResourceResponse(
        id=r.id,
        class_id=r.class_id,
        subject_id=r.subject_id,
        title=r.title,
        description=r.description,
        category=r.category,
        file_name=r.file_name,
        file_size=r.file_size,
        external_url=r.external_url,
        uploaded_by_id=r.uploaded_by_id,
        uploader_name=uploader_name,
        created_at=r.created_at,
        updated_at=r.updated_at,
        download_url=download_url,
    )


@router.get(
    "/classes/{class_id}/resources",
    response_model=List[ClassResourceResponse],
    summary="List course materials in the Resources Hub",
)
def list_class_resources(
    class_id: int,
    subject_id: Optional[int] = None,
    category: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Class with ID {class_id} not found.",
        )

    # Check access: teacher of class or enrolled student
    if current_user.role == "teacher":
        if cls.teacher_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    else:
        is_enrolled = (
            db.query(ClassEnrollment)
            .filter(ClassEnrollment.class_id == class_id, ClassEnrollment.student_id == current_user.id)
            .first()
        )
        if not is_enrolled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not enrolled in this class.")

    query = db.query(ClassResource).filter(ClassResource.class_id == class_id)
    if subject_id:
        query = query.filter(ClassResource.subject_id == subject_id)
    if category:
        query = query.filter(ClassResource.category == category)

    resources = query.order_by(ClassResource.created_at.desc()).all()
    return [serialize_resource(r) for r in resources]


@router.post(
    "/classes/{class_id}/resources",
    response_model=ClassResourceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload or add a course material to Resources Hub (Teacher only)",
)
async def create_class_resource(
    class_id: int,
    request: Request,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    cls = db.query(Class).filter(Class.id == class_id).first()
    if not cls:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Class with ID {class_id} not found.")

    if cls.teacher_id != teacher.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only class teacher can add resources.")

    content_type = request.headers.get("content-type", "")
    pending_file = None
    file_path = None
    file_name = None
    file_size = None

    if content_type.startswith("multipart/form-data"):
        form = await request.form()
        title = form.get("title")
        description = form.get("description")
        category = form.get("category") or "General"
        subject_id_raw = form.get("subject_id")
        try:
            subject_id = int(subject_id_raw) if subject_id_raw else None
        except (TypeError, ValueError):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="subject_id must be an integer.",
            )
        external_url = form.get("external_url")
        upload_file = form.get("file")

        if upload_file and hasattr(upload_file, "filename") and upload_file.filename:
            raw_bytes = await upload_file.read()
            if len(raw_bytes) > settings.max_upload_size_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"Resource file exceeds {settings.MAX_UPLOAD_SIZE_MB}MB limit.",
                )
            # Hold the bytes; nothing touches the disk until validation passes.
            pending_file = (upload_file.filename, raw_bytes)
    else:
        payload = await request.json()
        title = payload.get("title")
        description = payload.get("description")
        category = payload.get("category", "General")
        subject_id = payload.get("subject_id")
        external_url = payload.get("external_url")

    # Allow only http(s) external links (blocks javascript: and other unsafe schemes).
    if external_url:
        external_url_str = str(external_url).strip()
        parsed_url = urlsplit(external_url_str)
        if parsed_url.scheme.lower() not in ("http", "https") or not parsed_url.netloc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="external_url must be a valid http:// or https:// URL.",
            )
        external_url = external_url_str

    if not title or not str(title).strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Title is required.")

    if not pending_file and not external_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either a document file or an external URL is required for a resource.",
        )

    if pending_file:
        original_name, raw_bytes = pending_file
        settings.RESOURCES_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        safe_ext = Path(original_name).suffix.lower()
        storage_filename = f"{uuid.uuid4().hex}{safe_ext}"
        saved_p = settings.RESOURCES_UPLOAD_DIR / storage_filename
        try:
            with open(saved_p, "wb") as f:
                f.write(raw_bytes)
        except Exception:
            try:
                saved_p.unlink(missing_ok=True)
            except OSError:
                pass
            raise
        file_path = str(saved_p)
        file_name = original_name
        file_size = len(raw_bytes)

    resource = ClassResource(
        class_id=class_id,
        subject_id=subject_id,
        title=str(title).strip(),
        description=str(description).strip() if description else None,
        category=str(category).strip(),
        file_path=file_path,
        file_name=file_name,
        file_size=file_size,
        external_url=str(external_url).strip() if external_url else None,
        uploaded_by_id=teacher.id,
    )
    db.add(resource)
    db.commit()
    db.refresh(resource)
    return serialize_resource(resource)


@router.delete(
    "/resources/{resource_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a course resource (Teacher only)",
)
def delete_class_resource(
    resource_id: int,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    resource = db.query(ClassResource).filter(ClassResource.id == resource_id).first()
    if not resource:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resource not found.")

    cls = db.query(Class).filter(Class.id == resource.class_id).first()
    if cls and cls.teacher_id != teacher.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    if resource.file_path and Path(resource.file_path).exists():
        try:
            Path(resource.file_path).unlink()
        except Exception:
            pass

    db.delete(resource)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/resources/{resource_id}/download",
    summary="Download attached resource file",
)
def download_class_resource(
    resource_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resource = db.query(ClassResource).filter(ClassResource.id == resource_id).first()
    if not resource or not resource.file_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resource file not found.")

    cls = db.query(Class).filter(Class.id == resource.class_id).first()
    if not cls:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class not found.")

    if current_user.role == "teacher":
        if cls.teacher_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    else:
        is_enrolled = (
            db.query(ClassEnrollment)
            .filter(ClassEnrollment.class_id == cls.id, ClassEnrollment.student_id == current_user.id)
            .first()
        )
        if not is_enrolled:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not enrolled in this class.")

    file_p = Path(resource.file_path)
    if not file_p.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File missing on server.")

    return FileResponse(
        path=str(file_p),
        filename=resource.file_name or "resource.pdf",
        media_type="application/octet-stream",
        content_disposition_type="attachment",
    )

