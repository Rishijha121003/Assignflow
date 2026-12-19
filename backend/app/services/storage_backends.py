"""
Storage backend abstraction for AssignFlow.

Provides LocalStorageBackend (POSIX filesystem) and S3StorageBackend (S3-compatible object storage)
with a unified interface for the 3-phase staging workflow.
"""

import hashlib
import logging
import os
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import BinaryIO, Iterator, Optional, List, Tuple
from urllib.parse import unquote, urlparse

import boto3
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.submission_version import UploadStagingLease

logger = logging.getLogger("assignflow.storage")


class InvalidStoragePathError(ValueError):
    """Raised when a storage key or path fails canonicalization or containment checks."""


def _validate_storage_key(key: str) -> None:
    """
    Validate storage key syntax before path/key resolution.
    Rejects non-strings, empty/whitespace keys, null bytes, control chars,
    backslashes, trailing slashes, dot/parent traversal segments, and
    URL-encoded traversal/separator sequences.
    """
    if not isinstance(key, str) or not key or not key.strip():
        raise InvalidStoragePathError("Invalid storage path.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in key):
        raise InvalidStoragePathError("Invalid storage path.")
    if "\\" in key or key.endswith("/"):
        raise InvalidStoragePathError("Invalid storage path.")

    lower_key = key.lower()
    if any(token in lower_key for token in ("%2e", "%2f", "%5c", "%00")):
        raise InvalidStoragePathError("Invalid storage path.")

    decoded = unquote(unquote(key))
    if "\\" in decoded or "\x00" in decoded:
        raise InvalidStoragePathError("Invalid storage path.")

    for candidate in (key, decoded):
        parts = candidate.split("/")
        if ".." in parts or "." in parts:
            raise InvalidStoragePathError("Invalid storage path.")


CONTENT_TYPE_BY_EXT = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword",
    ".txt": "text/plain",
    ".zip": "application/zip",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".csv": "text/csv",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


def guess_content_type(filename_or_key: str) -> str:
    """Resolve MIME Content-Type from file extension."""
    suffix = Path(filename_or_key).suffix.lower()
    return CONTENT_TYPE_BY_EXT.get(suffix, "application/octet-stream")


class StorageBackend(ABC):
    """Abstract storage backend interface."""

    @abstractmethod
    def write_staging(self, key: str, data: bytes, content_type: Optional[str] = None) -> None:
        """Write bytes to a staging object."""
        pass

    @abstractmethod
    def commit_staging(self, staging_key: str, final_key: str, expected_size: Optional[int] = None) -> None:
        """Commit staged object to final location (atomic if possible)."""
        pass

    @abstractmethod
    def read(self, key: str) -> bytes:
        """Read entire object content."""
        pass

    @abstractmethod
    def stream(self, key: str) -> Iterator[bytes]:
        """Stream object content in chunks."""
        pass

    @abstractmethod
    def delete(self, key: str) -> None:
        """Delete an object."""
        pass

    @abstractmethod
    def exists(self, key: str) -> bool:
        """Check if object exists."""
        pass

    @abstractmethod
    def head(self, key: str) -> dict:
        """Get object metadata (size, etag, etc)."""
        pass

    @abstractmethod
    def list_staging_expired(self, prefix: str, older_than: datetime) -> List[Tuple[str, datetime]]:
        """List staging objects older than cutoff. Returns (key, last_modified)."""
        pass

    @abstractmethod
    def generate_presigned_url(self, key: str, expiration: int = 3600) -> str:
        """Generate presigned URL for object access."""
        pass

    @abstractmethod
    def get_content_type(self, key: str) -> str:
        """Get content type for an object."""
        pass


class LocalStorageBackend(StorageBackend):
    """POSIX filesystem storage backend (original behavior)."""

    def __init__(self):
        self.staging_dir = settings.STAGING_UPLOAD_DIR
        self.submissions_dir = settings.SUBMISSIONS_UPLOAD_DIR
        self.assignments_dir = settings.UPLOAD_DIR
        self.resources_dir = settings.RESOURCES_UPLOAD_DIR

    def _allowed_roots(self) -> Tuple[Tuple[Path, Path], ...]:
        """Return (raw, resolved) directory pairs for all configured storage roots."""
        dirs = (
            self.staging_dir,
            self.submissions_dir,
            self.assignments_dir,
            self.resources_dir,
        )
        return tuple((Path(d), Path(d).resolve()) for d in dirs)

    @staticmethod
    def _reject_symlinks_under_root(root: Path, rel_parts: Tuple[str, ...]) -> Path:
        """Walk each relative component under root and reject any symlink."""
        current = root
        for part in rel_parts:
            current = current / part
            if current.is_symlink():
                raise InvalidStoragePathError("Invalid storage path.")
        return current

    def _resolve_path(self, key: str) -> Path:
        """Resolve and validate a storage key or path strictly within configured roots."""
        _validate_storage_key(key)

        if os.path.isabs(key):
            candidate = Path(key)
            for raw_root, resolved_root in self._allowed_roots():
                rel: Optional[Path] = None
                for base in (resolved_root, raw_root):
                    try:
                        rel = candidate.relative_to(base)
                        break
                    except ValueError:
                        continue
                if rel is not None and rel.parts:
                    target = self._reject_symlinks_under_root(resolved_root, rel.parts)
                    resolved = target.resolve()
                    if resolved.is_relative_to(resolved_root) and resolved != resolved_root:
                        return resolved
                    raise InvalidStoragePathError("Invalid storage path.")
            raise InvalidStoragePathError("Invalid storage path.")

        # Relative key: strip leading slashes and resolve inside prefix root
        clean_key = key.lstrip("/")
        if not clean_key:
            raise InvalidStoragePathError("Invalid storage path.")
        base_dir = self._get_dir_for_key(clean_key).resolve()
        if clean_key.startswith(("staging/", "submissions/", "assignments/", "resources/")):
            relative_key = clean_key.split("/", 1)[1]
        else:
            relative_key = clean_key

        rel_parts = tuple(p for p in relative_key.split("/") if p)
        if not rel_parts:
            raise InvalidStoragePathError("Invalid storage path.")

        target = self._reject_symlinks_under_root(base_dir, rel_parts)
        resolved = target.resolve()
        if not resolved.is_relative_to(base_dir) or resolved == base_dir:
            raise InvalidStoragePathError("Invalid storage path.")
        return resolved

    def resolve_path(self, key: str) -> Path:
        """Public validated path resolver for local file serving."""
        return self._resolve_path(key)

    def _get_dir_for_key(self, key: str) -> Path:
        """Determine the base directory for a key based on its prefix."""
        key = key.lstrip("/")
        if key.startswith("staging/"):
            return self.staging_dir
        elif key.startswith("submissions/"):
            return self.submissions_dir
        elif key.startswith("assignments/"):
            return self.assignments_dir
        elif key.startswith("resources/"):
            return self.resources_dir
        # Default to staging for backward compatibility
        return self.staging_dir

    def write_staging(self, key: str, data: bytes, content_type: Optional[str] = None) -> None:
        path = self._resolve_path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)

    def commit_staging(self, staging_key: str, final_key: str, expected_size: Optional[int] = None) -> None:
        staging_path = self._resolve_path(staging_key)
        final_path = self._resolve_path(final_key)
        final_path.parent.mkdir(parents=True, exist_ok=True)
        if staging_path.exists():
            os.replace(str(staging_path), str(final_path))
        elif not final_path.exists():
            raise FileNotFoundError("Staged file and destination object are missing.")
        elif expected_size is not None and final_path.stat().st_size != expected_size:
            raise RuntimeError(
                f"Final object size mismatch: expected {expected_size}, got {final_path.stat().st_size}"
            )

    def read(self, key: str) -> bytes:
        path = self._resolve_path(key)
        with open(path, "rb") as f:
            return f.read()

    def stream(self, key: str) -> Iterator[bytes]:
        path = self._resolve_path(key)
        with open(path, "rb") as f:
            while chunk := f.read(8192):
                yield chunk

    def delete(self, key: str) -> None:
        path = self._resolve_path(key)
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logger.warning("Failed to delete local storage file.")

    def exists(self, key: str) -> bool:
        return self._resolve_path(key).exists()

    def head(self, key: str) -> dict:
        path = self._resolve_path(key)
        stat = path.stat()
        return {
            "size": stat.st_size,
            "last_modified": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
            "etag": f'"{hashlib.md5(path.read_bytes()).hexdigest()}"' if path.exists() else None,
        }

    def list_staging_expired(self, prefix: str, older_than: datetime) -> List[Tuple[str, datetime]]:
        """List local staging files older than cutoff."""
        staging_path = self._get_dir_for_key(prefix)
        if not staging_path.exists():
            return []

        expired = []
        for file_path in staging_path.glob("*"):
            if file_path.is_symlink() or not file_path.is_file():
                continue
            mtime = datetime.fromtimestamp(file_path.stat().st_mtime, tz=timezone.utc)
            if mtime < older_than:
                expired.append((str(file_path), mtime))
        return expired

    def generate_presigned_url(self, key: str, expiration: int = 3600) -> str:
        """Local backend doesn't support presigned URLs."""
        raise NotImplementedError("Presigned URLs not supported for local storage")

    def get_content_type(self, key: str) -> str:
        """Guess content type from file extension."""
        return guess_content_type(key)


class S3StorageBackend(StorageBackend):
    """S3-compatible object storage backend (Neon Object Storage, AWS S3, etc.)."""

    def __init__(self):
        if not settings.S3_ENDPOINT_URL or not settings.S3_ACCESS_KEY_ID or not settings.S3_SECRET_ACCESS_KEY:
            raise ValueError("S3 credentials not configured. Set S3_ENDPOINT_URL, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY")

        self.bucket = settings.S3_BUCKET
        self.staging_prefix = settings.S3_STAGING_PREFIX.rstrip("/") + "/"
        self.submissions_prefix = settings.S3_SUBMISSIONS_PREFIX.rstrip("/") + "/"
        self.assignments_prefix = settings.S3_ASSIGNMENTS_PREFIX.rstrip("/") + "/"
        self.resources_prefix = settings.S3_RESOURCES_PREFIX.rstrip("/") + "/"

        self.s3 = boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT_URL,
            aws_access_key_id=settings.S3_ACCESS_KEY_ID,
            aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY,
            region_name=settings.S3_REGION,
            config=BotoConfig(
                retries={"max_attempts": 3, "mode": "standard"},
                connect_timeout=10,
                read_timeout=30,
            ),
        )

    def _normalize_key(self, key: str) -> str:
        """Validate key syntax, strip leading slashes, and ensure staging/ prefix when unprefixed."""
        _validate_storage_key(key)
        key = key.lstrip("/")
        if not key:
            raise InvalidStoragePathError("Invalid storage path.")
        # If the key doesn't have a prefix, assume it's a staging key and add the staging prefix
        if not key.startswith(self.staging_prefix) and not key.startswith(self.submissions_prefix) and not key.startswith(self.assignments_prefix) and not key.startswith(self.resources_prefix):
            return self.staging_prefix + key
        return key

    def _get_prefix_for_key(self, key: str) -> str:
        """Determine the prefix category for a key."""
        key = self._normalize_key(key)
        if key.startswith(self.staging_prefix):
            return "staging"
        elif key.startswith(self.submissions_prefix):
            return "submissions"
        elif key.startswith(self.assignments_prefix):
            return "assignments"
        elif key.startswith(self.resources_prefix):
            return "resources"
        return "unknown"

    def write_staging(self, key: str, data: bytes, content_type: Optional[str] = None) -> None:
        key = self._normalize_key(key)
        resolved_content_type = content_type or guess_content_type(key)

        self.s3.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=resolved_content_type,
            Metadata={"staged_at": datetime.now(timezone.utc).isoformat()},
        )

    def commit_staging(self, staging_key: str, final_key: str, expected_size: Optional[int] = None) -> None:
        """
        Commit staged object to final location.

        Since S3 has no atomic cross-key rename, we:
        1. If staging_key exists: copy to final_key with updated ContentType and preserved staging metadata, verify size, then delete staging_key.
        2. If staging_key is missing (e.g. crash after step 1/delete before DB COMMITTED):
           verify final_key already exists with expected size and staging metadata.
        """
        staging_key = self._normalize_key(staging_key)
        final_key = self._normalize_key(final_key)

        if not staging_key.startswith(self.staging_prefix):
            raise ValueError(f"Staging key must start with {self.staging_prefix}")

        staging_metadata: dict = {}
        staging_content_type: Optional[str] = None
        try:
            staging_head = self.s3.head_object(Bucket=self.bucket, Key=staging_key)
            staging_metadata = dict(staging_head.get("Metadata", {}) or {})
            staging_content_type = staging_head.get("ContentType")
        except ClientError as e:
            code = e.response.get("Error", {}).get("Code")
            status_code = e.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if code in ("404", "NoSuchKey", "NotFound") or status_code == 404:
                # Retry path: only treat as completed if final_key positively verifies
                try:
                    final_head = self.s3.head_object(Bucket=self.bucket, Key=final_key)
                except ClientError as final_err:
                    final_code = final_err.response.get("Error", {}).get("Code")
                    final_status = final_err.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
                    if final_code in ("404", "NoSuchKey", "NotFound") or final_status == 404:
                        raise FileNotFoundError(
                            f"Staged object missing at {staging_key} and destination {final_key}"
                        ) from final_err
                    raise

                actual_size = final_head.get("ContentLength", 0)
                metadata = final_head.get("Metadata", {}) or {}
                if expected_size is not None and actual_size != expected_size:
                    raise RuntimeError(
                        f"Final object size mismatch at {final_key}: expected {expected_size}, got {actual_size}"
                    )
                if "staged_at" not in metadata:
                    raise RuntimeError(
                        f"Final object at {final_key} lacks staging metadata; refusing unverified retry completion"
                    )
                return
            raise

        guessed_final_ct = guess_content_type(final_key)
        resolved_content_type = (
            guessed_final_ct
            if guessed_final_ct != "application/octet-stream"
            else (staging_content_type or "application/octet-stream")
        )
        copy_metadata = dict(staging_metadata)
        copy_metadata.setdefault("staged_at", datetime.now(timezone.utc).isoformat())

        # Copy object to final location with accurate ContentType and preserved staging metadata
        copy_source = {"Bucket": self.bucket, "Key": staging_key}
        self.s3.copy_object(
            Bucket=self.bucket,
            CopySource=copy_source,
            Key=final_key,
            MetadataDirective="REPLACE",
            ContentType=resolved_content_type,
            Metadata=copy_metadata,
        )

        # Verify the copy
        try:
            final_head = self.s3.head_object(Bucket=self.bucket, Key=final_key)
            if expected_size is not None and final_head.get("ContentLength", 0) != expected_size:
                raise RuntimeError(
                    f"Committed object size mismatch at {final_key}: expected {expected_size}, got {final_head.get('ContentLength', 0)}"
                )
        except Exception as e:
            # Clean up the failed copy
            try:
                self.s3.delete_object(Bucket=self.bucket, Key=final_key)
            except ClientError:
                pass
            raise RuntimeError(f"Failed to verify committed object at {final_key}: {e}")

        # Delete staging object (idempotent)
        try:
            self.s3.delete_object(Bucket=self.bucket, Key=staging_key)
        except ClientError as e:
            logger.warning("Failed to delete staging object %s after commit: %s", staging_key, e)
            # Don't raise - the object is committed, staging cleanup will handle it

    def read(self, key: str) -> bytes:
        key = self._normalize_key(key)
        response = self.s3.get_object(Bucket=self.bucket, Key=key)
        return response["Body"].read()

    def stream(self, key: str) -> Iterator[bytes]:
        key = self._normalize_key(key)
        response = self.s3.get_object(Bucket=self.bucket, Key=key)
        body = response["Body"]
        try:
            for chunk in body.iter_chunks(chunk_size=8192):
                yield chunk
        finally:
            body.close()

    def delete(self, key: str) -> None:
        key = self._normalize_key(key)
        try:
            self.s3.delete_object(Bucket=self.bucket, Key=key)
        except ClientError as e:
            logger.warning("Failed to delete S3 object %s: %s", key, e)

    def exists(self, key: str) -> bool:
        key = self._normalize_key(key)
        try:
            self.s3.head_object(Bucket=self.bucket, Key=key)
            return True
        except ClientError as e:
            code = e.response.get("Error", {}).get("Code")
            status_code = e.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if code in ("404", "NoSuchKey", "NotFound") or status_code == 404:
                return False
            raise

    def head(self, key: str) -> dict:
        key = self._normalize_key(key)
        try:
            response = self.s3.head_object(Bucket=self.bucket, Key=key)
            return {
                "size": response.get("ContentLength", 0),
                "last_modified": response.get("LastModified"),
                "etag": response.get("ETag"),
                "content_type": response.get("ContentType"),
                "metadata": response.get("Metadata", {}),
            }
        except ClientError as e:
            code = e.response.get("Error", {}).get("Code")
            status_code = e.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if code in ("404", "NoSuchKey", "NotFound") or status_code == 404:
                return {"size": 0, "last_modified": None, "etag": None}
            raise

    def list_staging_expired(self, prefix: str, older_than: datetime) -> List[Tuple[str, datetime]]:
        """List S3 staging objects older than cutoff."""
        prefix = self._normalize_key(prefix)
        if not prefix.startswith(self.staging_prefix):
            prefix = self.staging_prefix

        expired = []
        paginator = self.s3.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self.bucket, Prefix=prefix):
            for obj in page.get("Contents", []):
                last_modified = obj["LastModified"]
                if last_modified < older_than:
                    expired.append((obj["Key"], last_modified))
        return expired

    def generate_presigned_url(self, key: str, expiration: int = 3600) -> str:
        """Generate presigned URL for object access."""
        key = self._normalize_key(key)
        return self.s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expiration,
        )

    def get_content_type(self, key: str) -> str:
        key = self._normalize_key(key)
        head = self.head(key)
        return head.get("content_type") or "application/octet-stream"


def get_storage_backend(backend_name: Optional[str] = None) -> StorageBackend:
    """Factory function to get the requested or configured storage backend."""
    selected = backend_name or settings.STORAGE_BACKEND
    if selected == "s3":
        return S3StorageBackend()
    return LocalStorageBackend()


# Backwards-compatible functions for existing callers
def _ensure_staging_dir():
    """Ensure local staging directory exists (for local backend compatibility)."""
    if settings.STORAGE_BACKEND == "local":
        settings.STAGING_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        settings.SUBMISSIONS_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def stage_file(
    db: Session,
    user_id: int,
    assignment_id: int,
    file_bytes: bytes,
    original_filename: str,
    ttl_hours: int = 2,
) -> UploadStagingLease:
    """
    Phase 1 of 3-Phase Recoverable Staging:
    Writes bytes into a temporary spool object and creates a tracking lease in PostgreSQL.
    """
    _ensure_staging_dir()

    storage = get_storage_backend()
    staging_token = uuid.uuid4().hex

    # Generate storage keys
    raw_ext = Path(original_filename).suffix.lower() if original_filename else ""
    safe_ext = raw_ext if (raw_ext.startswith(".") and 2 <= len(raw_ext) <= 10 and raw_ext[1:].isalnum()) else ".pdf"
    final_filename = f"{uuid.uuid4().hex}{safe_ext}"
    resolved_content_type = guess_content_type(final_filename)

    if settings.STORAGE_BACKEND == "s3":
        temp_key = f"{settings.S3_STAGING_PREFIX.rstrip('/')}/{staging_token}.tmp"
        final_key = f"{settings.S3_SUBMISSIONS_PREFIX.rstrip('/')}/{final_filename}"
    else:
        # Local backend uses absolute paths
        temp_path = settings.STAGING_UPLOAD_DIR / f"{staging_token}.tmp"
        final_path = settings.SUBMISSIONS_UPLOAD_DIR / final_filename
        temp_key = str(temp_path)
        final_key = str(final_path)

    file_sha256 = hashlib.sha256(file_bytes).hexdigest()
    file_size = len(file_bytes)

    # Write spool object
    storage.write_staging(temp_key, file_bytes, content_type=resolved_content_type)

    # Verify the write (HEAD check)
    try:
        head = storage.head(temp_key)
        if head.get("size", 0) != file_size:
            raise RuntimeError(f"Staged object size mismatch: expected {file_size}, got {head.get('size')}")
    except Exception as e:
        # Clean up on verification failure
        try:
            storage.delete(temp_key)
        except Exception:
            pass
        raise RuntimeError(f"Staged object verification failed: {e}")

    expires_at = datetime.now(timezone.utc) + timedelta(hours=ttl_hours)

    lease = UploadStagingLease(
        staging_token=staging_token,
        user_id=user_id,
        assignment_id=assignment_id,
        temp_file_path=temp_key,
        final_target_path=final_key,
        file_sha256=file_sha256,
        file_size=file_size,
        status="STAGED",
        storage_backend=settings.STORAGE_BACKEND,
        lease_expires_at=expires_at,
    )
    try:
        db.add(lease)
        db.commit()
        db.refresh(lease)
    except Exception:
        # Lease row was never committed: the staged file would be untracked and
        # never purged by the janitor. Remove it best-effort before re-raising.
        try:
            storage.delete(temp_key)
        except Exception:
            logger.warning("Failed to remove staged object %s after lease failure", temp_key)
        raise
    return lease


def finalize_staged_upload(
    db: Session,
    staging_token: str,
) -> UploadStagingLease:
    """
    Phases 2 & 3 of 3-Phase Recoverable Staging:
    Transitions lease from STAGED -> FINALIZING -> COMMITTED.
    For S3: copies staging object to final key, verifies, then deletes staging object.
    For local: atomic filesystem rename.
    """
    lease = db.query(UploadStagingLease).filter(
        UploadStagingLease.staging_token == staging_token
    ).with_for_update().first()

    if not lease:
        raise ValueError(f"No staging lease found for token: {staging_token}")

    if lease.status == "COMMITTED":
        return lease

    if lease.status not in ("STAGED", "FINALIZING"):
        raise ValueError(f"Cannot finalize lease with invalid status: {lease.status}")

    storage = get_storage_backend(getattr(lease, "storage_backend", None))

    # Mark as FINALIZING in DB
    lease.status = "FINALIZING"
    db.commit()

    # Commit the staged object
    try:
        storage.commit_staging(
            lease.temp_file_path,
            lease.final_target_path,
            expected_size=lease.file_size,
        )
    except Exception as e:
        # On commit failure, leave lease in FINALIZING for manual review
        logger.exception("Failed to commit staged upload for token %s", staging_token)
        raise RuntimeError(f"Failed to commit staged upload: {e}")

    # Mark as COMMITTED
    lease.status = "COMMITTED"
    db.commit()
    db.refresh(lease)
    return lease


def cleanup_expired_staging_leases(
    db: Session,
    grace_hours: int = 1,
) -> int:
    """
    Crash recovery & cleanup janitor.
    Only purges leases where status == 'STAGED' and lease_expires_at is older than grace period.
    STRICT INVARIANT: NEVER touches or deletes leases in 'FINALIZING' or 'COMMITTED' status.
    """
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=grace_hours)

    expired_leases = db.query(UploadStagingLease).filter(
        UploadStagingLease.status == "STAGED",
        UploadStagingLease.lease_expires_at < cutoff,
    ).all()

    cleaned_count = 0
    for lease in expired_leases:
        try:
            # Delete the staged object using the lease's recorded backend
            storage = get_storage_backend(getattr(lease, "storage_backend", None))
            storage.delete(lease.temp_file_path)

            lease.status = "ABORTED"
            cleaned_count += 1
        except Exception as e:
            logger.warning("Failed to clean up staged object for lease %s: %s", lease.staging_token, e)

    if cleaned_count > 0:
        db.commit()

    return cleaned_count