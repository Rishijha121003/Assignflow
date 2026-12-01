"""
File serving utilities for AssignFlow.

Provides unified file serving for both local and S3 storage backends.
"""

import logging
from pathlib import Path
from typing import Optional

from fastapi import HTTPException, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.assignment import Assignment
from app.models.resource import ClassResource
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.services.storage_backends import get_storage_backend

logger = logging.getLogger("assignflow.file_serving")


def serve_file(
    storage_key: str,
    filename: str,
    content_type: Optional[str] = None,
    content_disposition: str = "inline",
) -> Response:
    """
    Serve a file from the configured storage backend.

    Args:
        storage_key: Storage key/path (local absolute path or S3 object key)
        filename: Original filename for Content-Disposition
        content_type: MIME type (guessed from storage if not provided)
        content_disposition: "inline" for preview, "attachment" for download

    Returns:
        StreamingResponse for S3, FileResponse for local
    """
    storage = get_storage_backend()

    if not storage.exists(storage_key):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File not found in storage.",
        )

    # Get content type from storage if not provided
    if content_type is None:
        content_type = storage.get_content_type(storage_key)

    # Set Content-Disposition header
    safe_filename = filename.replace('"', '\\"')
    content_disposition_header = f'{content_disposition}; filename="{safe_filename}"'

    if settings.STORAGE_BACKEND == "s3":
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
        # Local file - use FileResponse for efficient sendfile
        from fastapi.responses import FileResponse
        file_path = Path(storage_key)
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
        content_type="application/octet-stream",
        content_disposition=content_disposition,
    )


def validate_file_exists(storage_key: str) -> bool:
    """Check if a file exists in storage."""
    storage = get_storage_backend()
    return storage.exists(storage_key)


def delete_file(storage_key: str) -> bool:
    """Delete a file from storage. Returns True if deleted, False if not found."""
    storage = get_storage_backend()
    if storage.exists(storage_key):
        storage.delete(storage_key)
        return True
    return False


from pathlib import Path