"""
Storage service for AssignFlow.

This module provides the public API for the 3-phase recoverable staging workflow.
Implementation is delegated to storage_backends.py which provides LocalStorageBackend
and S3StorageBackend implementations.
"""

from app.services.storage_backends import (
    stage_file,
    finalize_staged_upload,
    cleanup_expired_staging_leases,
    get_storage_backend,
    guess_content_type,
    StorageBackend,
    LocalStorageBackend,
    S3StorageBackend,
)

__all__ = [
    "stage_file",
    "finalize_staged_upload",
    "cleanup_expired_staging_leases",
    "get_storage_backend",
    "guess_content_type",
    "StorageBackend",
    "LocalStorageBackend",
    "S3StorageBackend",
]

