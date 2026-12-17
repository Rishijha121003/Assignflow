import io
import logging
import os
import re
from pathlib import Path
from typing import List, Optional
import uuid
import zipfile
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
from app.services.file_serving import delete_file, serve_resource_file
from app.services.storage_backends import get_storage_backend, guess_content_type

logger = logging.getLogger("assignflow.resources")
router = APIRouter(prefix="", tags=["resources"])

ALLOWED_RESOURCE_EXTENSIONS = {
    ".pdf", ".docx", ".doc", ".txt", ".zip", ".pptx", ".xlsx", ".csv", ".png", ".jpg", ".jpeg"
}
ALLOWED_RESOURCE_MIMES = {
    ".pdf": {"application/pdf", "application/x-pdf"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
    },
    ".doc": {"application/msword", "application/vnd.ms-word"},
    ".txt": {"text/plain"},
    ".zip": {"application/zip", "application/x-zip-compressed", "multipart/x-zip"},
    ".pptx": {
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "application/zip",
    },
    ".xlsx": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/zip",
    },
    ".csv": {"text/csv", "application/csv", "text/plain", "application/vnd.ms-excel"},
    ".png": {"image/png"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
}
GENERIC_UPLOAD_MIMES = {"", "application/octet-stream"}
RESOURCE_READ_CHUNK_SIZE = 64 * 1024
MAX_RESOURCE_ZIP_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
MAX_RESOURCE_ZIP_ENTRIES = 5000


async def _validate_and_read_resource_upload(upload_file) -> tuple[str, bytes]:
    """Validate extension, MIME, bounded size, and file/ZIP signatures for resource uploads."""
    original_filename = getattr(upload_file, "filename", None) or ""
    if not original_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Resource filename is missing or invalid.",
        )

    file_ext = Path(original_filename).suffix.lower()
    if file_ext not in ALLOWED_RESOURCE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported resource file type '{file_ext}'.",
        )

    raw_mime = (getattr(upload_file, "content_type", None) or "").split(";")[0].strip().lower()
    allowed_mimes = ALLOWED_RESOURCE_MIMES[file_ext]
    if raw_mime not in allowed_mimes and raw_mime not in GENERIC_UPLOAD_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid MIME type '{raw_mime}' for '{file_ext}' resource upload.",
        )

    chunks: List[bytes] = []
    total_size = 0
    max_bytes = settings.max_upload_size_bytes
    while True:
        chunk = await upload_file.read(min(RESOURCE_READ_CHUNK_SIZE, max_bytes - total_size + 1))
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"Resource file exceeds {settings.MAX_UPLOAD_SIZE_MB}MB limit.",
            )
        chunks.append(chunk)

    raw_bytes = b"".join(chunks)
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded resource file is empty.",
        )

    if file_ext == ".pdf":
        if not raw_bytes.startswith(b"%PDF-"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PDF file signature.")
    elif file_ext == ".png":
        if not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PNG file signature.")
    elif file_ext in (".jpg", ".jpeg"):
        if not raw_bytes.startswith(b"\xff\xd8\xff"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JPEG file signature.")
    elif file_ext == ".doc":
        if not raw_bytes.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid DOC file signature.")
    elif file_ext in (".zip", ".docx", ".pptx", ".xlsx"):
        if not (raw_bytes.startswith(b"PK\x03\x04") or raw_bytes.startswith(b"PK\x05\x06")):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid {file_ext} archive signature.",
            )
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                infos = zf.infolist()
                if len(infos) > MAX_RESOURCE_ZIP_ENTRIES:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archive has too many entries.")
                total_uncompressed = 0
                entry_names = set()
                for info in infos:
                    entry_name = info.filename.replace("\\", "/")
                    if entry_name.startswith("/") or ".." in entry_name.split("/") or (len(entry_name) > 1 and entry_name[1] == ":"):
                        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsafe path detected inside archive.")
                    total_uncompressed += info.file_size
                    if total_uncompressed > MAX_RESOURCE_ZIP_UNCOMPRESSED_BYTES:
                        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Archive uncompressed size exceeds limit.")
                    entry_names.add(entry_name)

                ooxml_root = {".docx": "word/", ".pptx": "ppt/", ".xlsx": "xl/"}.get(file_ext)
                if ooxml_root:
                    if "[Content_Types].xml" not in entry_names or not any(name.startswith(ooxml_root) for name in entry_names):
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Invalid {file_ext} document structure.",
                        )
        except HTTPException:
            raise
        except (zipfile.BadZipFile, RuntimeError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Corrupted or invalid {file_ext} archive.",
            )
    elif file_ext in (".txt", ".csv"):
        if b"\x00" in raw_bytes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Binary content is not allowed in text files.")
        try:
            raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Text resource must be valid UTF-8.")
        trimmed = raw_bytes.lstrip().lower()
        if trimmed.startswith((b"<!doctype html", b"<html", b"<svg", b"<script")) or b"<svg" in trimmed[:512]:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="HTML and SVG markup files are not permitted.")

    clean_display_name = re.sub(r"[^a-zA-Z0-9_.-]", "_", Path(original_filename).name)
    if not clean_display_name.lower().endswith(file_ext):
        clean_display_name += file_ext
    return clean_display_name, raw_bytes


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
            clean_name, raw_bytes = await _validate_and_read_resource_upload(upload_file)
            # Hold the validated bytes; nothing touches storage until all metadata validation passes.
            pending_file = (clean_name, raw_bytes)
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

    storage_backend = None
    if pending_file:
        original_name, raw_bytes = pending_file
        storage = get_storage_backend()
        storage_backend = settings.STORAGE_BACKEND
        safe_ext = Path(original_name).suffix.lower()
        storage_filename = f"{uuid.uuid4().hex}{safe_ext}"
        if storage_backend == "s3":
            key = f"{settings.S3_RESOURCES_PREFIX.rstrip('/')}/{storage_filename}"
        else:
            settings.RESOURCES_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
            key = str(settings.RESOURCES_UPLOAD_DIR / storage_filename)
        try:
            storage.write_staging(key, raw_bytes, content_type=guess_content_type(key))
            head = storage.head(key)
            if head.get("size", 0) != len(raw_bytes):
                raise RuntimeError(f"Resource object size mismatch: expected {len(raw_bytes)}, got {head.get('size')}")
        except HTTPException:
            try:
                storage.delete(key)
            except Exception:
                pass
            raise
        except Exception:
            logger.exception("Failed to store resource file for class %s", class_id)
            try:
                storage.delete(key)
            except Exception:
                pass
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to store resource file.",
            )
        file_path = key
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
        storage_backend=storage_backend,
        external_url=str(external_url).strip() if external_url else None,
        uploaded_by_id=teacher.id,
    )
    db.add(resource)
    try:
        db.commit()
    except Exception:
        db.rollback()
        if file_path:
            try:
                delete_file(file_path, storage_backend=storage_backend)
            except Exception:
                pass
        raise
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

    if resource.file_path:
        try:
            delete_file(resource.file_path, storage_backend=resource.storage_backend)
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

    return serve_resource_file(resource, content_disposition="attachment")

