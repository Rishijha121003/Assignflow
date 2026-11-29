import hashlib
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
import uuid
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.submission_version import UploadStagingLease

logger = logging.getLogger("assignflow.storage")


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
    Writes bytes into a temporary spool file and creates a tracking lease in PostgreSQL.
    """
    settings.STAGING_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    settings.SUBMISSIONS_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    staging_token = uuid.uuid4().hex
    temp_path = settings.STAGING_UPLOAD_DIR / f"{staging_token}.tmp"
    final_filename = f"{uuid.uuid4().hex}.pdf"
    final_path = settings.SUBMISSIONS_UPLOAD_DIR / final_filename

    file_sha256 = hashlib.sha256(file_bytes).hexdigest()
    file_size = len(file_bytes)

    # Write spool file to disk
    with open(temp_path, "wb") as f:
        f.write(file_bytes)

    expires_at = datetime.now(timezone.utc) + timedelta(hours=ttl_hours)

    lease = UploadStagingLease(
        staging_token=staging_token,
        user_id=user_id,
        assignment_id=assignment_id,
        temp_file_path=str(temp_path),
        final_target_path=str(final_path),
        file_sha256=file_sha256,
        file_size=file_size,
        status="STAGED",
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
            temp_path.unlink(missing_ok=True)
        except OSError:
            logger.warning("Failed to remove staged file %s after lease failure", temp_path)
        raise
    return lease


def finalize_staged_upload(
    db: Session,
    staging_token: str,
) -> UploadStagingLease:
    """
    Phases 2 & 3 of 3-Phase Recoverable Staging:
    Transitions lease from STAGED -> FINALIZING -> COMMITTED with atomic filesystem rename.
    Guarantees no orphaned permanent files or partial states.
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

    # Mark as FINALIZING in DB
    lease.status = "FINALIZING"
    db.commit()

    # Atomic move on filesystem
    temp_p = Path(lease.temp_file_path)
    final_p = Path(lease.final_target_path)

    if temp_p.exists():
        os.replace(str(temp_p), str(final_p))
    elif not final_p.exists():
        raise FileNotFoundError(f"Staged file missing at {temp_p} and destination {final_p}")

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
            temp_p = Path(lease.temp_file_path)
            if temp_p.exists():
                temp_p.unlink()
            lease.status = "ABORTED"
            cleaned_count += 1
        except Exception as e:
            logger.warning("Failed to clean up staged file for lease %s: %s", lease.staging_token, e)

    if cleaned_count > 0:
        db.commit()

    return cleaned_count

