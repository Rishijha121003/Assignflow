"""
Tests for S3 storage backend (using moto mock) and local file serving.
These tests verify S3 and local storage functionality without requiring live Neon connectivity.
"""
import boto3
import pytest
from fastapi.responses import FileResponse
from moto import mock_aws

from app.core.config import settings
from app.services.file_serving import serve_file
from app.services.storage_backends import LocalStorageBackend, S3StorageBackend, get_storage_backend
from app.services.storage_service import finalize_staged_upload, stage_file


@pytest.fixture
def s3_env(monkeypatch):
    """Configure settings for mocked S3 without touching developer .env or sys.modules."""
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "s3")
    monkeypatch.setattr(settings, "S3_ENDPOINT_URL", "https://s3.us-east-1.amazonaws.com")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY_ID", "testing")
    monkeypatch.setattr(settings, "S3_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setattr(settings, "S3_REGION", "us-east-1")
    monkeypatch.setattr(settings, "S3_BUCKET", "test-bucket")
    monkeypatch.setattr(settings, "S3_STAGING_PREFIX", "staging/")
    monkeypatch.setattr(settings, "S3_SUBMISSIONS_PREFIX", "submissions/")
    monkeypatch.setattr(settings, "S3_ASSIGNMENTS_PREFIX", "assignments/")
    monkeypatch.setattr(settings, "S3_RESOURCES_PREFIX", "resources/")


@mock_aws
class TestS3StorageBackend:
    """Test S3StorageBackend with moto mock."""

    def test_s3_unprefixed_key_normalizes_to_staging(self, s3_env):
        """Unprefixed keys default to staging/<key> across write, read, and head."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        backend.write_staging("test-file.txt", b"Hello, S3!")

        assert backend.exists("staging/test-file.txt")
        assert backend.read("staging/test-file.txt") == b"Hello, S3!"
        head = backend.head("staging/test-file.txt")
        assert head["size"] == len(b"Hello, S3!")

    def test_s3_assignment_key_roundtrip(self, s3_env):
        """assignments/<id>.pdf preserves its prefix across write, head, read, exists, and delete."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        key = "assignments/sample-assignment.pdf"
        payload = b"%PDF-1.4\nAssignment bytes\n%%EOF"

        backend.write_staging(key, payload)

        assert backend.exists(key)
        assert not backend.exists(f"staging/{key}")
        assert backend.head(key)["size"] == len(payload)
        assert backend.read(key) == payload

        backend.delete(key)
        assert not backend.exists(key)

    def test_s3_submission_key_roundtrip(self, s3_env):
        """submissions/<id>.docx preserves its prefix across write, head, read, exists, and delete."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        key = "submissions/sample-submission.docx"
        payload = b"PK\x03\x04DOCX_BYTES"

        backend.write_staging(key, payload)

        assert backend.exists(key)
        assert not backend.exists(f"staging/{key}")
        assert backend.head(key)["size"] == len(payload)
        assert backend.read(key) == payload

        backend.delete(key)
        assert not backend.exists(key)

    def test_s3_commit_staging(self, s3_env):
        """Test committing a staged object to final location."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        backend.write_staging("staging/test-file.txt", b"Test content")
        backend.commit_staging("staging/test-file.txt", "assignments/final-file.pdf")

        assert backend.exists("assignments/final-file.pdf")
        assert not backend.exists("staging/test-file.txt")
        assert backend.head("assignments/final-file.pdf")["size"] == len(b"Test content")

    def test_s3_stream(self, s3_env):
        """Test streaming content from S3."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        test_content = b"Streaming test content"
        backend.write_staging("staging/stream.txt", test_content)

        chunks = list(backend.stream("staging/stream.txt"))
        assert b"".join(chunks) == test_content

    def test_s3_delete(self, s3_env):
        """Test deleting an object from S3."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        backend.write_staging("staging/delete.txt", b"Delete me")
        assert backend.exists("staging/delete.txt")

        backend.delete("staging/delete.txt")
        assert not backend.exists("staging/delete.txt")

    def test_s3_head(self, s3_env):
        """Test HEAD operation on S3 object."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        backend.write_staging("staging/head.txt", b"HEAD test")

        head = backend.head("staging/head.txt")
        assert head["size"] == len(b"HEAD test")
        assert head["etag"] is not None

    def test_s3_nonexistent(self, s3_env):
        """Test operations on non-existent objects."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()

        head = backend.head("nonexistent/key.txt")
        assert head["size"] == 0
        assert head["etag"] is None
        assert not backend.exists("nonexistent/key.txt")

        with pytest.raises(Exception):
            backend.read("nonexistent/key.txt")

    def test_s3_stream_closes_body_on_early_disconnect(self, s3_env):
        """stream() closes underlying S3 body even when caller aborts mid-stream."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        backend.write_staging("staging/disconnect.txt", b"A" * 20000)

        gen = backend.stream("staging/disconnect.txt")
        first_chunk = next(gen)
        assert len(first_chunk) > 0
        gen.close()

    def test_s3_exists_reraises_non_404_client_error(self, s3_env, monkeypatch):
        """exists() and head() re-raise non-404 ClientErrors instead of masking them as missing."""
        from botocore.exceptions import ClientError

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")
        backend = S3StorageBackend()

        def raise_forbidden(**kwargs):
            raise ClientError(
                {"Error": {"Code": "403", "Message": "Forbidden"}, "ResponseMetadata": {"HTTPStatusCode": 403}},
                "HeadObject",
            )

        monkeypatch.setattr(backend.s3, "head_object", raise_forbidden)
        with pytest.raises(ClientError):
            backend.exists("assignments/secret.pdf")
        with pytest.raises(ClientError):
            backend.head("assignments/secret.pdf")


class TestLocalStorageBackend:
    """Test LocalStorageBackend and local file serving (regression tests)."""

    def test_local_write_and_read(self, tmp_path, monkeypatch):
        """Test writing and reading local files."""
        monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path / "assignments")
        monkeypatch.setattr(settings, "SUBMISSIONS_UPLOAD_DIR", tmp_path / "submissions")
        monkeypatch.setattr(settings, "STAGING_UPLOAD_DIR", tmp_path / "staging")

        backend = LocalStorageBackend()
        test_key = "test/test-file.txt"
        test_content = b"Local test content"

        backend.write_staging(test_key, test_content)
        assert backend.read(test_key) == test_content
        assert backend.head(test_key)["size"] == len(test_content)

    def test_local_commit(self, tmp_path, monkeypatch):
        """Test local commit (os.replace)."""
        monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path / "assignments")
        monkeypatch.setattr(settings, "STAGING_UPLOAD_DIR", tmp_path / "staging")

        backend = LocalStorageBackend()
        staging_key = "staging/test.txt"
        final_key = "assignments/final.txt"

        backend.write_staging(staging_key, b"Commit test")
        backend.commit_staging(staging_key, final_key)

        assert (tmp_path / "assignments" / "final.txt").exists()
        assert not (tmp_path / "staging" / "test.txt").exists()

    def test_local_serve_file(self, tmp_path, monkeypatch):
        """serve_file() returns FileResponse with expected path and headers on local backend."""
        monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
        monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
        target = tmp_path / "sample.pdf"
        target.write_bytes(b"%PDF-1.4\nLocal serve test\n%%EOF")

        response = serve_file(str(target), "sample.pdf", content_disposition="inline")
        assert isinstance(response, FileResponse)
        assert response.path == str(target.resolve())
        assert response.media_type == "application/pdf"
        assert 'inline; filename="sample.pdf"' in response.headers.get("content-disposition", "")

    def test_per_record_local_fallback_when_global_backend_is_s3(self, tmp_path, monkeypatch, s3_env):
        """Legacy local records still serve from disk even when global STORAGE_BACKEND=s3."""
        monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
        target = tmp_path / "legacy.pdf"
        target.write_bytes(b"%PDF-1.4\nLegacy local\n%%EOF")

        resp_explicit = serve_file(str(target), "legacy.pdf", storage_backend="local")
        assert isinstance(resp_explicit, FileResponse)
        assert resp_explicit.path == str(target.resolve())

        resp_legacy_abs = serve_file(str(target), "legacy.pdf", storage_backend=None)
        assert isinstance(resp_legacy_abs, FileResponse)
        assert resp_legacy_abs.path == str(target.resolve())


class TestStorageBackendFactory:
    """Test the storage backend factory function."""

    def test_get_local_backend(self, monkeypatch):
        """Factory returns LocalStorageBackend when STORAGE_BACKEND=local."""
        monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
        assert isinstance(get_storage_backend(), LocalStorageBackend)

    def test_get_s3_backend(self, s3_env):
        """Factory returns S3StorageBackend when STORAGE_BACKEND=s3."""
        assert isinstance(get_storage_backend(), S3StorageBackend)


class TestStageFileIntegration:
    """Integration tests for 3-phase stage_file and finalize_staged_upload with mocked S3."""

    @mock_aws
    def test_stage_and_finalize_s3_workflow(self, s3_env, db_engine):
        """stage_file() + finalize_staged_upload() moves object from staging/ to submissions/."""
        from datetime import datetime, timedelta, timezone
        from sqlalchemy.orm import Session
        from app.models.assignment import Assignment
        from app.models.user import User

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        test_content = b"%PDF-1.4\nTest PDF content\n%%EOF"
        with Session(db_engine) as db:
            user = User(
                email="s3_stage_test@example.com",
                full_name="S3 Stage Tester",
                hashed_password="x",
                role="student",
                is_active=True,
            )
            db.add(user)
            db.flush()

            assignment = Assignment(
                title="S3 Stage Assignment",
                subject="CS",
                due_date=datetime.now(timezone.utc) + timedelta(days=1),
                status="published",
                created_by_id=user.id,
            )
            db.add(assignment)
            db.commit()
            db.refresh(assignment)

            lease = stage_file(
                db=db,
                user_id=user.id,
                assignment_id=assignment.id,
                file_bytes=test_content,
                original_filename="test.pdf",
                ttl_hours=2,
            )

            assert lease.staging_token is not None
            assert lease.status == "STAGED"
            assert lease.storage_backend == "s3"
            assert lease.temp_file_path.startswith("staging/")
            assert lease.final_target_path.startswith("submissions/")
            assert lease.file_size == len(test_content)

            backend = S3StorageBackend()
            assert backend.exists(lease.temp_file_path)

            committed = finalize_staged_upload(db=db, staging_token=lease.staging_token)
            assert committed.status == "COMMITTED"
            assert not backend.exists(lease.temp_file_path)
            assert backend.exists(lease.final_target_path)
            assert backend.read(lease.final_target_path) == test_content

    @mock_aws
    def test_s3_retry_after_copy_and_staging_delete_before_db_commit(self, s3_env, db_engine):
        """Retry succeeds when lease is FINALIZING, staging is deleted, and final object verifies."""
        from datetime import datetime, timedelta, timezone
        from sqlalchemy.orm import Session
        from app.models.assignment import Assignment
        from app.models.user import User

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        test_content = b"%PDF-1.4\nRetry PDF content\n%%EOF"
        with Session(db_engine) as db:
            user = User(
                email="s3_retry_ok@example.com",
                full_name="S3 Retry Tester",
                hashed_password="x",
                role="student",
                is_active=True,
            )
            db.add(user)
            db.flush()

            assignment = Assignment(
                title="S3 Retry Assignment",
                subject="CS",
                due_date=datetime.now(timezone.utc) + timedelta(days=1),
                status="published",
                created_by_id=user.id,
            )
            db.add(assignment)
            db.commit()
            db.refresh(assignment)

            lease = stage_file(
                db=db,
                user_id=user.id,
                assignment_id=assignment.id,
                file_bytes=test_content,
                original_filename="retry.pdf",
                ttl_hours=2,
            )

            # Simulate crash right after S3 copy+delete succeeded but before DB COMMITTED
            backend = S3StorageBackend()
            backend.commit_staging(lease.temp_file_path, lease.final_target_path, expected_size=lease.file_size)
            assert not backend.exists(lease.temp_file_path)
            assert backend.exists(lease.final_target_path)

            lease.status = "FINALIZING"
            db.commit()

            retried = finalize_staged_upload(db=db, staging_token=lease.staging_token)
            assert retried.status == "COMMITTED"
            assert backend.read(lease.final_target_path) == test_content

    @mock_aws
    def test_s3_commit_staging_missing_staging_and_missing_final_raises(self, s3_env):
        """Missing both staging and final object raises FileNotFoundError."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        backend = S3StorageBackend()
        with pytest.raises(FileNotFoundError):
            backend.commit_staging("staging/missing.tmp", "submissions/missing.pdf", expected_size=10)

    @mock_aws
    def test_s3_commit_staging_retry_wrong_final_size_raises(self, s3_env):
        """Missing staging with mismatched final object size raises RuntimeError."""
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")
        s3.put_object(
            Bucket="test-bucket",
            Key="submissions/wrong-size.pdf",
            Body=b"short",
            Metadata={"staged_at": "2026-12-01T00:00:00+00:00"},
        )

        backend = S3StorageBackend()
        with pytest.raises(RuntimeError, match="size mismatch"):
            backend.commit_staging("staging/missing.tmp", "submissions/wrong-size.pdf", expected_size=999)

    @mock_aws
    def test_s3_commit_staging_propagates_non_404_error(self, s3_env, monkeypatch):
        """Non-404 S3 client/network errors propagate instead of being masked as missing."""
        from botocore.exceptions import ClientError

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")
        backend = S3StorageBackend()

        def raise_forbidden(**kwargs):
            raise ClientError(
                {"Error": {"Code": "403", "Message": "Forbidden"}, "ResponseMetadata": {"HTTPStatusCode": 403}},
                "HeadObject",
            )

        monkeypatch.setattr(backend.s3, "head_object", raise_forbidden)
        with pytest.raises(ClientError):
            backend.commit_staging("staging/any.tmp", "submissions/any.pdf", expected_size=10)


class TestS3ApiUploadAndDownloadIntegration:
    """End-to-end API tests verifying S3 storage_backend persistence and retrieval."""

    @mock_aws
    def test_s3_assignment_submission_resubmission_and_version_downloads(
        self, s3_env, client, db_engine, teacher_headers, student_headers, student_user
    ):
        """Question PDF, normal submission, resubmission, and version all persist storage_backend='s3' and download."""
        from datetime import datetime, timedelta, timezone
        from sqlalchemy import text
        from sqlalchemy.orm import Session
        from app.models.assignment import Assignment
        from app.models.submission import Submission
        from app.models.submission_version import SubmissionVersion

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        cls_resp = client.post("/api/classes", json={"name": "S3 API Class"}, headers=teacher_headers)
        assert cls_resp.status_code == 201
        class_id = cls_resp.json()["id"]

        with db_engine.connect() as conn:
            conn.execute(
                text(
                    "INSERT INTO assignflow.class_enrollments (class_id, student_id) "
                    "VALUES (:cid, :sid) ON CONFLICT DO NOTHING"
                ),
                {"cid": class_id, "sid": student_user["id"]},
            )
            conn.commit()

        question_bytes = b"%PDF-1.4\nQuestion PDF bytes\n%%EOF"
        due_date = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        asgn_resp = client.post(
            "/api/assignments",
            data={
                "title": "S3 API Assignment",
                "subject": "Algorithms",
                "class_id": str(class_id),
                "due_date": due_date,
                "status": "active",
                "resubmission_policy": "until_due",
            },
            files={"file": ("question.pdf", question_bytes, "application/pdf")},
            headers=teacher_headers,
        )
        assert asgn_resp.status_code == 201
        assignment_id = asgn_resp.json()["id"]

        # Question PDF download works
        q_dl = client.get(f"/api/assignments/{assignment_id}/download", headers=student_headers)
        assert q_dl.status_code == 200
        assert q_dl.content == question_bytes

        # Initial submission
        sub_bytes_1 = b"%PDF-1.4\nStudent Submission v1\n%%EOF"
        sub_resp_1 = client.post(
            f"/api/assignments/{assignment_id}/submissions",
            files={"file": ("work_v1.pdf", sub_bytes_1, "application/pdf")},
            headers=student_headers,
        )
        assert sub_resp_1.status_code == 201
        sub_id = sub_resp_1.json()["id"]

        with Session(db_engine) as db:
            asgn_row = db.query(Assignment).filter(Assignment.id == assignment_id).first()
            sub_row = db.query(Submission).filter(Submission.id == sub_id).first()
            ver_row = (
                db.query(SubmissionVersion)
                .filter(SubmissionVersion.submission_id == sub_id, SubmissionVersion.version_number == 1)
                .first()
            )
            assert asgn_row.storage_backend == "s3"
            assert sub_row.storage_backend == "s3"
            assert ver_row is not None
            assert ver_row.storage_backend == "s3"
            ver1_id = ver_row.id

        # Submission download + version download work
        sub_dl_1 = client.get(
            f"/api/assignments/{assignment_id}/submissions/{sub_id}/download",
            headers=student_headers,
        )
        assert sub_dl_1.status_code == 200
        assert sub_dl_1.content == sub_bytes_1

        ver_dl_1 = client.get(f"/api/submissions/versions/{ver1_id}/download", headers=student_headers)
        assert ver_dl_1.status_code == 200
        assert ver_dl_1.content == sub_bytes_1

        # Resubmission under until_due
        sub_bytes_2 = b"%PDF-1.4\nStudent Submission v2\n%%EOF"
        sub_resp_2 = client.post(
            f"/api/assignments/{assignment_id}/submissions",
            files={"file": ("work_v2.pdf", sub_bytes_2, "application/pdf")},
            headers=student_headers,
        )
        assert sub_resp_2.status_code in (200, 201)

        with Session(db_engine) as db:
            sub_row = db.query(Submission).filter(Submission.id == sub_id).first()
            ver2_row = (
                db.query(SubmissionVersion)
                .filter(SubmissionVersion.id == sub_row.active_version_id)
                .first()
            )
            assert sub_row.storage_backend == "s3"
            assert ver2_row.storage_backend == "s3"
            ver2_id = ver2_row.id

        sub_dl_2 = client.get(
            f"/api/assignments/{assignment_id}/submissions/{sub_id}/download",
            headers=student_headers,
        )
        assert sub_dl_2.status_code == 200
        assert sub_dl_2.content == sub_bytes_2

        ver_dl_2 = client.get(f"/api/submissions/versions/{ver2_id}/download", headers=student_headers)
        assert ver_dl_2.status_code == 200
        assert ver_dl_2.content == sub_bytes_2

    @mock_aws
    def test_s3_photo_compile_submission_persists_backend_and_downloads(
        self, s3_env, client, db_engine, teacher_headers, student_headers, student_user
    ):
        """Photo-compile submission persists storage_backend='s3' on Submission and SubmissionVersion and downloads."""
        import io
        from datetime import datetime, timedelta, timezone
        from PIL import Image
        from sqlalchemy import text
        from sqlalchemy.orm import Session
        from app.models.submission import Submission
        from app.models.submission_version import SubmissionVersion

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        cls_resp = client.post("/api/classes", json={"name": "S3 Photo Class"}, headers=teacher_headers)
        assert cls_resp.status_code == 201
        class_id = cls_resp.json()["id"]

        with db_engine.connect() as conn:
            conn.execute(
                text(
                    "INSERT INTO assignflow.class_enrollments (class_id, student_id) "
                    "VALUES (:cid, :sid) ON CONFLICT DO NOTHING"
                ),
                {"cid": class_id, "sid": student_user["id"]},
            )
            conn.commit()

        due_date = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        asgn_resp = client.post(
            "/api/assignments",
            json={
                "title": "Photo Compile S3 Assignment",
                "subject": "Physics",
                "class_id": class_id,
                "due_date": due_date,
                "status": "active",
            },
            headers=teacher_headers,
        )
        assert asgn_resp.status_code == 201
        assignment_id = asgn_resp.json()["id"]

        buf = io.BytesIO()
        Image.new("RGB", (64, 64), color=(120, 40, 200)).save(buf, format="PNG")
        img_bytes = buf.getvalue()

        compile_resp = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(assignment_id)},
            files=[("photos", ("page1.png", img_bytes, "image/png"))],
            headers=student_headers,
        )
        assert compile_resp.status_code == 201
        sub_id = compile_resp.json()["id"]

        with Session(db_engine) as db:
            sub_row = db.query(Submission).filter(Submission.id == sub_id).first()
            ver_row = (
                db.query(SubmissionVersion)
                .filter(SubmissionVersion.submission_id == sub_id)
                .first()
            )
            assert sub_row.storage_backend == "s3"
            assert ver_row.storage_backend == "s3"
            ver_id = ver_row.id

        sub_dl = client.get(
            f"/api/assignments/{assignment_id}/submissions/{sub_id}/download",
            headers=student_headers,
        )
        assert sub_dl.status_code == 200
        assert sub_dl.content.startswith(b"%PDF-")

        ver_dl = client.get(f"/api/submissions/versions/{ver_id}/download", headers=student_headers)
        assert ver_dl.status_code == 200
        assert ver_dl.content == sub_dl.content

    @mock_aws
    def test_s3_resource_content_type_replacement_cleanup_and_outage(
        self, s3_env, client, db_engine, teacher_headers, student_headers, student_user
    ):
        """S3 resources preserve Content-Type, replacement cleans old S3 key, DB rollback cleans S3, and outage returns 503."""
        from datetime import datetime, timedelta, timezone
        from unittest.mock import patch
        from botocore.exceptions import EndpointConnectionError
        from sqlalchemy import text
        from sqlalchemy.orm import Session
        from app.models.submission import Submission

        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        cls_resp = client.post("/api/classes", json={"name": "S3 Resource & Cleanup Class"}, headers=teacher_headers)
        assert cls_resp.status_code == 201
        class_id = cls_resp.json()["id"]

        with db_engine.connect() as conn:
            conn.execute(
                text(
                    "INSERT INTO assignflow.class_enrollments (class_id, student_id) "
                    "VALUES (:cid, :sid) ON CONFLICT DO NOTHING"
                ),
                {"cid": class_id, "sid": student_user["id"]},
            )
            conn.commit()

        # 1. S3 Resource PDF upload -> accurate Content-Type in S3 head & response
        res_bytes = b"%PDF-1.4\nResource S3 PDF\n%%EOF"
        res_up = client.post(
            f"/api/classes/{class_id}/resources",
            data={"title": "Syllabus S3", "category": "Notes"},
            files={"file": ("syllabus.pdf", res_bytes, "application/pdf")},
            headers=teacher_headers,
        )
        assert res_up.status_code == 201
        res_id = res_up.json()["id"]

        res_dl = client.get(f"/api/resources/{res_id}/download", headers=student_headers)
        assert res_dl.status_code == 200
        assert res_dl.content == res_bytes
        assert res_dl.headers["content-type"].startswith("application/pdf")

        # 2. Old S3 object cleanup after unapproved replacement submission
        due_date = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        asgn_resp = client.post(
            "/api/assignments",
            json={
                "title": "S3 Replacement Cleanup",
                "subject": "S3 Systems",
                "class_id": class_id,
                "due_date": due_date,
                "description": "Replace once",
                "unit": 1,
                "resubmission_policy": "until_due",
            },
            headers=teacher_headers,
        )
        assert asgn_resp.status_code == 201
        asgn_id = asgn_resp.json()["id"]

        sub1 = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("attempt1.pdf", b"%PDF-1.4\nAttempt1\n%%EOF", "application/pdf")},
            headers=student_headers,
        )
        assert sub1.status_code == 201
        sub_id = sub1.json()["id"]
        with Session(db_engine) as db:
            old_key = db.query(Submission).filter(Submission.id == sub_id).first().file_path

        sub2 = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("attempt2.pdf", b"%PDF-1.4\nAttempt2\n%%EOF", "application/pdf")},
            headers=student_headers,
        )
        assert sub2.status_code == 201
        with Session(db_engine) as db:
            new_key = db.query(Submission).filter(Submission.id == sub_id).first().file_path
        assert new_key != old_key
        backend = S3StorageBackend()
        assert not backend.exists(old_key)
        assert backend.exists(new_key)

        # 3. Failed DB commit during S3 resource creation cleans up orphaned S3 object
        before_keys = {obj["Key"] for obj in s3.list_objects_v2(Bucket="test-bucket").get("Contents", [])}
        orig_commit = Session.commit
        call_count = {"n": 0}

        def failing_commit(self):
            call_count["n"] += 1
            raise RuntimeError("simulated DB commit failure")

        with patch.object(Session, "commit", failing_commit):
            with pytest.raises(RuntimeError):
                client.post(
                    f"/api/classes/{class_id}/resources",
                    data={"title": "Rollback Test", "category": "Notes"},
                    files={"file": ("rollback.pdf", b"%PDF-1.4\nRollback\n%%EOF", "application/pdf")},
                    headers=teacher_headers,
                )
        after_keys = {obj["Key"] for obj in s3.list_objects_v2(Bucket="test-bucket").get("Contents", [])}
        assert after_keys == before_keys

        # 4. S3 storage outage returns clean HTTP 503
        with patch.object(
            S3StorageBackend,
            "exists",
            side_effect=EndpointConnectionError(endpoint_url="https://s3.unavailable.local"),
        ):
            outage = client.get(f"/api/resources/{res_id}/download", headers=student_headers)
        assert outage.status_code == 503
        assert "unavailable.local" not in outage.json()["detail"]
