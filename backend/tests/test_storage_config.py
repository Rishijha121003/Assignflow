from unittest.mock import MagicMock

import pytest

from app.core.config import BASE_DIR, Settings
from app.core.config import settings as app_settings
from app.services.storage_service import stage_file


def test_storage_dir_redirects_all_four_upload_directories(tmp_path):
    storage_root = (tmp_path / "persistent_storage").resolve()
    cfg = Settings(
        _env_file=None,
        DATABASE_URL="sqlite:///:memory:",
        STORAGE_DIR=storage_root,
    )

    assert cfg.UPLOAD_DIR == storage_root / "assignments"
    assert cfg.SUBMISSIONS_UPLOAD_DIR == storage_root / "submissions"
    assert cfg.STAGING_UPLOAD_DIR == storage_root / "staging"
    assert cfg.RESOURCES_UPLOAD_DIR == storage_root / "resources"


def test_storage_dir_preserves_explicit_directory_overrides(tmp_path):
    storage_root = (tmp_path / "persistent_storage").resolve()
    custom_staging = (tmp_path / "custom_staging").resolve()
    custom_resources = (tmp_path / "custom_resources").resolve()

    cfg = Settings(
        _env_file=None,
        DATABASE_URL="sqlite:///:memory:",
        STORAGE_DIR=storage_root,
        STAGING_UPLOAD_DIR=custom_staging,
        RESOURCES_UPLOAD_DIR=custom_resources,
    )

    assert cfg.UPLOAD_DIR == storage_root / "assignments"
    assert cfg.SUBMISSIONS_UPLOAD_DIR == storage_root / "submissions"
    assert cfg.STAGING_UPLOAD_DIR == custom_staging
    assert cfg.RESOURCES_UPLOAD_DIR == custom_resources


def test_default_upload_directories_without_storage_dir():
    cfg = Settings(
        _env_file=None,
        DATABASE_URL="sqlite:///:memory:",
        STORAGE_DIR=None,
    )

    uploads_base = (BASE_DIR / "backend" / "app" / "uploads").resolve()
    assert cfg.UPLOAD_DIR == uploads_base / "assignments"
    assert cfg.SUBMISSIONS_UPLOAD_DIR == uploads_base / "submissions"
    assert cfg.STAGING_UPLOAD_DIR == uploads_base / "staging"
    assert cfg.RESOURCES_UPLOAD_DIR == uploads_base / "resources"


def test_stage_file_rollback_removes_temp_file_and_preserves_original_error(tmp_path, monkeypatch):
    staging_dir = tmp_path / "staging"
    submissions_dir = tmp_path / "submissions"
    monkeypatch.setattr(app_settings, "STAGING_UPLOAD_DIR", staging_dir)
    monkeypatch.setattr(app_settings, "SUBMISSIONS_UPLOAD_DIR", submissions_dir)

    mock_db = MagicMock()
    mock_db.commit.side_effect = RuntimeError("Simulated DB commit failure")

    with pytest.raises(RuntimeError, match="Simulated DB commit failure"):
        stage_file(
            db=mock_db,
            user_id=1,
            assignment_id=1,
            file_bytes=b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
            original_filename="submission.pdf",
        )

    assert list(staging_dir.glob("*.tmp")) == []

