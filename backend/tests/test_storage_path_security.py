import io
import os
import uuid
import zipfile
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.submission import Submission
from app.services.file_serving import delete_file, serve_file
from app.services.storage_backends import (
    InvalidStoragePathError,
    LocalStorageBackend,
    S3StorageBackend,
)

PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Safe Storage PDF) >>\nendobj\n%%EOF"


@pytest.fixture
def isolated_storage_roots(tmp_path, monkeypatch):
    roots = {
        "staging": tmp_path / "roots" / "staging",
        "submissions": tmp_path / "roots" / "submissions",
        "assignments": tmp_path / "roots" / "assignments",
        "resources": tmp_path / "roots" / "resources",
        "outside": tmp_path / "outside",
    }
    for d in roots.values():
        d.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    monkeypatch.setattr(settings, "STAGING_UPLOAD_DIR", roots["staging"])
    monkeypatch.setattr(settings, "SUBMISSIONS_UPLOAD_DIR", roots["submissions"])
    monkeypatch.setattr(settings, "UPLOAD_DIR", roots["assignments"])
    monkeypatch.setattr(settings, "RESOURCES_UPLOAD_DIR", roots["resources"])
    return roots


@pytest.mark.parametrize(
    "bad_key",
    [
        "assignments/../../../.env",
        "submissions/../../etc/passwd",
        "../outside.txt",
        "staging/sub/../../outside.txt",
        "assignments/%2e%2e/secret.pdf",
        "submissions/%2e%2e%2fsecret.pdf",
        "assignments/%252e%252e/secret.pdf",
        "assignments\\..\\secret.pdf",
        "assignments/foo\\bar.pdf",
        "",
        "   ",
        "\x00",
        "assignments/bad\x00.pdf",
        "assignments/bad\n.pdf",
        ".",
        "./secret.pdf",
        "assignments/.",
        "assignments/",
        "/",
    ],
)
def test_local_backend_rejects_traversal_and_malformed_keys(isolated_storage_roots, bad_key):
    backend = LocalStorageBackend()

    for call in (
        lambda: backend.resolve_path(bad_key),
        lambda: backend.write_staging(bad_key, b"data"),
        lambda: backend.read(bad_key),
        lambda: list(backend.stream(bad_key)),
        lambda: backend.delete(bad_key),
        lambda: backend.exists(bad_key),
        lambda: backend.head(bad_key),
    ):
        with pytest.raises(InvalidStoragePathError) as exc_info:
            call()
        assert str(isolated_storage_roots["assignments"]) not in str(exc_info.value)

    with pytest.raises(InvalidStoragePathError):
        backend.commit_staging("staging/valid.tmp", bad_key)
    with pytest.raises(InvalidStoragePathError):
        backend.commit_staging(bad_key, "assignments/valid.pdf")


def test_local_backend_rejects_external_absolute_paths_and_serve_returns_404(isolated_storage_roots):
    outside_file = isolated_storage_roots["outside"] / "secret.pdf"
    outside_file.write_bytes(b"TOP_SECRET_HOST_DATA")
    backend = LocalStorageBackend()

    for abs_key in (str(outside_file), "/etc/passwd"):
        for call in (
            lambda: backend.resolve_path(abs_key),
            lambda: backend.write_staging(abs_key, b"overwrite"),
            lambda: backend.read(abs_key),
            lambda: list(backend.stream(abs_key)),
            lambda: backend.delete(abs_key),
            lambda: backend.exists(abs_key),
            lambda: backend.head(abs_key),
        ):
            with pytest.raises(InvalidStoragePathError):
                call()

        with pytest.raises(HTTPException) as exc_info:
            serve_file(abs_key, "secret.pdf", storage_backend="local")
        assert exc_info.value.status_code == 404
        assert exc_info.value.detail == "File not found in storage."
        assert delete_file(abs_key, storage_backend="local") is False

    # External file untouched
    assert outside_file.read_bytes() == b"TOP_SECRET_HOST_DATA"


def test_valid_contained_absolute_paths_and_relative_keys_succeed(isolated_storage_roots):
    backend = LocalStorageBackend()

    # 1. All 4 configured roots via legacy absolute paths
    root_map = {
        "assignments": isolated_storage_roots["assignments"],
        "submissions": isolated_storage_roots["submissions"],
        "staging": isolated_storage_roots["staging"],
        "resources": isolated_storage_roots["resources"],
    }
    for name, root in root_map.items():
        abs_file = root / f"{name}_legacy.pdf"
        backend.write_staging(str(abs_file), PDF_BYTES)
        assert backend.exists(str(abs_file)) is True
        assert backend.read(str(abs_file)) == PDF_BYTES
        assert b"".join(backend.stream(str(abs_file))) == PDF_BYTES
        assert backend.head(str(abs_file))["size"] == len(PDF_BYTES)

        resp = serve_file(str(abs_file), f"{name}_legacy.pdf", storage_backend="local")
        assert isinstance(resp, FileResponse)
        assert resp.path == str(abs_file.resolve())

        assert delete_file(str(abs_file), storage_backend="local") is True
        assert backend.exists(str(abs_file)) is False

    # 2. Relative prefixed key + serve_file (fixes CWD bug)
    backend.write_staging("staging/temp_work.tmp", PDF_BYTES)
    backend.commit_staging("staging/temp_work.tmp", "assignments/final_q.pdf", expected_size=len(PDF_BYTES))
    assert (isolated_storage_roots["assignments"] / "final_q.pdf").exists()

    rel_resp = serve_file("assignments/final_q.pdf", "final_q.pdf", storage_backend="local")
    assert isinstance(rel_resp, FileResponse)
    assert rel_resp.path == str((isolated_storage_roots["assignments"] / "final_q.pdf").resolve())


def test_symlinks_rejected_everywhere_and_skipped_in_expired_list(isolated_storage_roots):
    backend = LocalStorageBackend()
    outside_target = isolated_storage_roots["outside"] / "host_secret.txt"
    outside_target.write_text("SECRET_HOST", encoding="utf-8")

    internal_target = isolated_storage_roots["assignments"] / "real_inside.pdf"
    internal_target.write_bytes(PDF_BYTES)

    # 1. Final file symlink -> external
    ext_link = isolated_storage_roots["assignments"] / "ext_link.pdf"
    os.symlink(outside_target, ext_link)

    # 2. Final file symlink -> internal (still must be rejected per symlink policy)
    int_link = isolated_storage_roots["assignments"] / "int_link.pdf"
    os.symlink(internal_target, int_link)

    # 3. Intermediate directory symlink -> external dir
    dir_link = isolated_storage_roots["submissions"] / "linkdir"
    os.symlink(isolated_storage_roots["outside"], dir_link)

    # 4. Intermediate directory symlink -> internal subdir
    real_sub = isolated_storage_roots["submissions"] / "real_sub"
    real_sub.mkdir()
    internal_dir_link = isolated_storage_roots["submissions"] / "internal_linkdir"
    os.symlink(real_sub, internal_dir_link)

    for key in (
        "assignments/ext_link.pdf",
        str(ext_link),
        "assignments/int_link.pdf",
        str(int_link),
        "submissions/linkdir/host_secret.txt",
        "submissions/linkdir/new_write.pdf",
        "submissions/internal_linkdir/nested.pdf",
    ):
        for fn in (
            lambda: backend.resolve_path(key),
            lambda: backend.read(key),
            lambda: backend.exists(key),
            lambda: backend.head(key),
            lambda: backend.delete(key),
            lambda: backend.write_staging(key, b"payload"),
        ):
            with pytest.raises(InvalidStoragePathError):
                fn()

        with pytest.raises(HTTPException) as exc_info:
            serve_file(key, "doc.pdf", storage_backend="local")
        assert exc_info.value.status_code == 404
        assert exc_info.value.detail == "File not found in storage."

    # 5. list_staging_expired skips symlinks
    old_ts = (datetime.now(timezone.utc) - timedelta(hours=5)).timestamp()
    real_staged = isolated_storage_roots["staging"] / "real.tmp"
    real_staged.write_bytes(b"real")
    os.utime(real_staged, (old_ts, old_ts))

    sym_staged = isolated_storage_roots["staging"] / "sym.tmp"
    os.symlink(outside_target, sym_staged)

    expired = backend.list_staging_expired("staging/", datetime.now(timezone.utc) - timedelta(hours=1))
    expired_paths = [p for p, _ in expired]
    assert str(real_staged) in expired_paths
    assert str(sym_staged) not in expired_paths


def test_commit_staging_errors_do_not_expose_host_paths(isolated_storage_roots):
    backend = LocalStorageBackend()
    with pytest.raises(FileNotFoundError) as exc_info:
        backend.commit_staging("staging/missing.tmp", "assignments/missing.pdf")
    assert str(isolated_storage_roots["staging"]) not in str(exc_info.value)
    assert str(isolated_storage_roots["assignments"]) not in str(exc_info.value)

    backend.write_staging("staging/wrong.tmp", b"abc")
    (isolated_storage_roots["assignments"] / "dest.pdf").write_bytes(b"123456")
    # Remove staging so commit enters verification path
    backend.delete("staging/wrong.tmp")
    with pytest.raises(RuntimeError) as size_exc:
        backend.commit_staging("staging/wrong.tmp", "assignments/dest.pdf", expected_size=99)
    assert str(isolated_storage_roots["assignments"]) not in str(size_exc.value)


def test_s3_normalize_key_rejects_traversal_and_malformed_keys(monkeypatch):
    monkeypatch.setattr(settings, "S3_ENDPOINT_URL", "https://s3.example.test")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY_ID", "test-key")
    monkeypatch.setattr(settings, "S3_SECRET_ACCESS_KEY", "test-secret")
    monkeypatch.setattr(settings, "S3_REGION", "us-east-1")
    monkeypatch.setattr(settings, "S3_BUCKET", "test-bucket")

    s3_backend = S3StorageBackend()
    assert s3_backend._normalize_key("assignments/q1.pdf") == "assignments/q1.pdf"
    assert s3_backend._normalize_key("/submissions/s1.pdf") == "submissions/s1.pdf"
    assert s3_backend._normalize_key("abc.tmp") == "staging/abc.tmp"

    for bad_key in (
        "",
        "   ",
        "/",
        "staging/../assignments/x.pdf",
        "assignments/%2e%2e/x.pdf",
        "assignments\\x.pdf",
        "assignments/x\x00.pdf",
        "assignments/",
    ):
        with pytest.raises(InvalidStoragePathError):
            s3_backend._normalize_key(bad_key)


def test_api_preview_and_zip_export_handle_invalid_storage_paths_safely(
    client,
    db_engine,
    teacher_user,
    teacher_headers,
    student_user,
    tmp_path,
):
    outside_secret = tmp_path / "host_secret.docx"
    outside_secret.write_bytes(b"SECRET_HOST_BYTES")

    valid_sub_file = settings.SUBMISSIONS_UPLOAD_DIR / f"valid_{uuid.uuid4().hex[:6]}.pdf"
    valid_sub_file.write_bytes(PDF_BYTES)

    with Session(db_engine) as session:
        cls = Class(
            name=f"PathSec {uuid.uuid4().hex[:6]}",
            join_code=uuid.uuid4().hex[:8].upper(),
            teacher_id=teacher_user["id"],
        )
        session.add(cls)
        session.flush()
        session.add(ClassEnrollment(class_id=cls.id, student_id=student_user["id"]))

        asgn = Assignment(
            title="Path Security Assignment",
            subject="Computer Science",
            due_date=datetime.now(timezone.utc) + timedelta(days=3),
            status="active",
            class_id=cls.id,
            created_by_id=teacher_user["id"],
        )
        session.add(asgn)
        session.flush()

        # Submission with tainted external path (.docx exercises direct storage.read path in preview)
        bad_sub = Submission(
            assignment_id=asgn.id,
            student_id=student_user["id"],
            file_path=str(outside_secret),
            file_name="tainted.docx",
            file_size=123,
            storage_backend="local",
            status="submitted",
        )
        session.add(bad_sub)
        session.commit()
        asgn_id = asgn.id
        bad_sub_id = bad_sub.id

    # Preview returns 404 with generic message (no host paths leaked)
    prev_res = client.get(f"/api/assignments/{asgn_id}/submissions/{bad_sub_id}/preview", headers=teacher_headers)
    assert prev_res.status_code == 404
    assert prev_res.json()["detail"] == "File not found in storage."
    assert str(outside_secret) not in prev_res.text

    # ZIP export succeeds (200) and skips invalid path without including host file bytes
    zip_res = client.get(f"/api/assignments/{asgn_id}/export/zip", headers=teacher_headers)
    assert zip_res.status_code == 200
    with zipfile.ZipFile(io.BytesIO(zip_res.content), "r") as zf:
        assert zf.namelist() == []

    # Swap to PDF path with external location -> serve_submission_file also returns generic 404
    with Session(db_engine) as session:
        sub_obj = session.query(Submission).filter(Submission.id == bad_sub_id).first()
        sub_obj.file_name = "tainted.pdf"
        session.commit()

    pdf_prev_res = client.get(f"/api/assignments/{asgn_id}/submissions/{bad_sub_id}/preview", headers=teacher_headers)
    assert pdf_prev_res.status_code == 404
    assert pdf_prev_res.json()["detail"] == "File not found in storage."
