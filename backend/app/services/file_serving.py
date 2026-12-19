"""
File serving utilities for AssignFlow.

Provides unified file serving for both local and S3 storage backends.
"""

import logging
from pathlib import Path
from typing import Optional

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.assignment import Assignment
from app.models.resource import ClassResource
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.services.storage_backends import InvalidStoragePathError, LocalStorageBackend, get_storage_backend

logger = logging.getLogger("assignflow.file_serving")


def _resolve_backend_name(storage_key: str, storage_backend: Optional[str] = None) -> str:
    """Resolve storage backend per record, falling back to local for legacy absolute paths."""
    if storage_backend in ("local", "s3"):
        return storage_backend
    if Path(storage_key).is_absolute():
        return "local"
    return settings.STORAGE_BACKEND


def serve_file(
    storage_key: str,
    filename: str,
    content_type: Optional[str] = None,
    content_disposition: str = "inline",
    storage_backend: Optional[str] = None,
) -> Response:
    """
    Serve a file from the configured or record-specific storage backend.

    Args:
        storage_key: Storage key/path (local absolute path or S3 object key)
        filename: Original filename for Content-Disposition
        content_type: MIME type (guessed from storage if not provided)
        content_disposition: "inline" for preview, "attachment" for download
        storage_backend: Optional per-record backend ("local" or "s3")

    Returns:
        StreamingResponse for S3, FileResponse for local
    """
    effective_backend = _resolve_backend_name(storage_key, storage_backend)
    storage = get_storage_backend(effective_backend)

    try:
        file_exists = storage.exists(storage_key)
    except InvalidStoragePathError:
        logger.warning("Rejected invalid storage path during file lookup.")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found in storage.",
        )
    except (ClientError, BotoCoreError, OSError):
        logger.exception("Storage backend unavailable during file lookup.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Storage service is temporarily unavailable.",
        )

    if not file_exists:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found in storage.",
        )

    # Get content type from storage if not provided
    if content_type is None:
        try:
            content_type = storage.get_content_type(storage_key)
        except (ClientError, BotoCoreError, OSError):
            logger.exception("Storage backend unavailable during content-type lookup.")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Storage service is temporarily unavailable.",
            )

    # Set Content-Disposition header
    safe_filename = filename.replace('"', '\\"')
    content_disposition_header = f'{content_disposition}; filename="{safe_filename}"'

    if effective_backend == "s3":
        # Stream from S3
        def iter_chunks():
            try:
                for chunk in storage.stream(storage_key):
                    yield chunk
            except Exception as e:
                logger.error("Error streaming from S3: %s", e)
                raise

        return StreamingResponse(
            iter_chunks(),
            media_type=content_type,
            headers={"Content-Disposition": content_disposition_header},
        )
    else:
        # Local file - resolve strictly through validated LocalStorageBackend
        from fastapi.responses import FileResponse
        try:
            if not isinstance(storage, LocalStorageBackend):
                raise InvalidStoragePathError("Invalid storage backend.")
            file_path = storage.resolve_path(storage_key)
        except InvalidStoragePathError:
            logger.warning("Rejected invalid local storage path during file serve.")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="File not found in storage.",
            )
        return FileResponse(
            path=str(file_path),
            filename=filename,
            media_type=content_type,
            content_disposition_type=content_disposition,
        )


def serve_assignment_pdf(
    assignment: Assignment,
    content_disposition: str = "inline",
) -> Response:
    """Serve an assignment's attached PDF."""
    if not assignment.file_path or not assignment.file_name:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No PDF document is attached to this assignment.",
        )
    return serve_file(
        storage_key=assignment.file_path,
        filename=assignment.file_name,
        content_type="application/pdf",
        content_disposition=content_disposition,
        storage_backend=getattr(assignment, "storage_backend", None),
    )


def serve_submission_file(
    submission: Submission,
    content_disposition: str = "attachment",
) -> Response:
    """Serve a student submission file."""
    return serve_file(
        storage_key=submission.file_path,
        filename=submission.file_name,
        content_disposition=content_disposition,
        storage_backend=getattr(submission, "storage_backend", None),
    )


def serve_submission_version(
    version: SubmissionVersion,
    content_disposition: str = "attachment",
) -> Response:
    """Serve a specific submission version."""
    return serve_file(
        storage_key=version.file_path,
        filename=version.file_name,
        content_disposition=content_disposition,
        storage_backend=getattr(version, "storage_backend", None),
    )


def serve_resource_file(
    resource: ClassResource,
    content_disposition: str = "attachment",
) -> Response:
    """Serve a class resource file."""
    if not resource.file_path or not resource.file_name:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource file not found.",
        )
    return serve_file(
        storage_key=resource.file_path,
        filename=resource.file_name,
        content_type=None,
        content_disposition=content_disposition,
        storage_backend=getattr(resource, "storage_backend", None),
    )


def validate_file_exists(storage_key: str, storage_backend: Optional[str] = None) -> bool:
    """Check if a file exists in storage."""
    effective_backend = _resolve_backend_name(storage_key, storage_backend)
    storage = get_storage_backend(effective_backend)
    return storage.exists(storage_key)


def delete_file(storage_key: str, storage_backend: Optional[str] = None) -> bool:
    """Delete a file from storage. Returns True if deleted, False if not found or invalid."""
    effective_backend = _resolve_backend_name(storage_key, storage_backend)
    storage = get_storage_backend(effective_backend)
    try:
        if storage.exists(storage_key):
            storage.delete(storage_key)
            return True
    except InvalidStoragePathError:
        logger.warning("Rejected invalid storage path during file deletion.")
        return False
    return False