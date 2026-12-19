import hashlib
import io
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import boto3
import pytest
from moto import mock_aws
from PIL import Image
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.correction import SubmissionHistory
from app.models.policy import ClassPolicy
from app.models.submission import Submission
from app.models.submission_version import GradeReleaseEvent, SubmissionVersion, UploadStagingLease
from app.models.user import User
from app.services.storage_backends import (
    S3StorageBackend,
    cleanup_expired_staging_leases,
    finalize_staged_upload,
    stage_file,
)


PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Batch 1 Test) >>\nendobj\n%%EOF"
PDF_BYTES_2 = b"%PDF-1.4\n1 0 obj\n<< /Title (Batch 1 Test V2) >>\nendobj\n%%EOF"


def _make_jpeg_bytes(color=(120, 40, 200)) -> bytes:
    img = Image.new("RGB", (64, 64), color=color)
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def _make_png_bytes(color=(40, 180, 90)) -> bytes:
    img = Image.new("RGB", (32, 32), color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_valid_ooxml_bytes(root_folder: str = "word", inner_file: str = "document.xml") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types></Types>")
        zf.writestr(f"{root_folder}/{inner_file}", "<doc>hello</doc>")
    return buf.getvalue()


def _make_zip_bytes(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in entries.items():
            zf.writestr(name, data)
    return buf.getvalue()


@pytest.fixture
def s3_env(monkeypatch):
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


def _seed_class_assignment(
    db_engine,
    *,
    teacher_id: int,
    student_id: int,
    due_date: datetime | None = None,
    status_val: str = "active",
    allow_late: bool = True,
    grace_period_minutes: int = 0,
    resubmission_policy: str = "approval_only",
    class_policy_kwargs: dict | None = None,
) -> tuple[int, int]:
    due = due_date or (datetime.now(timezone.utc) + timedelta(days=2))
    with Session(db_engine) as session:
        cls = Class(
            name=f"Batch1 Class {uuid.uuid4().hex[:6]}",
            teacher_id=teacher_id,
            join_code=uuid.uuid4().hex[:8].upper(),
        )
        session.add(cls)
        session.flush()

        session.add(ClassEnrollment(class_id=cls.id, student_id=student_id))

        if class_policy_kwargs is not None:
            session.add(ClassPolicy(class_id=cls.id, **class_policy_kwargs))

        asgn = Assignment(
            title=f"Batch1 Assignment {uuid.uuid4().hex[:6]}",
            subject="Computer Science",
            due_date=due,
            status=status_val,
            max_marks=100.0,
            allow_late=allow_late,
            grace_period_minutes=grace_period_minutes,
            resubmission_policy=resubmission_policy,
            class_id=cls.id,
            created_by_id=teacher_id,
        )
        session.add(asgn)
        session.commit()
        return cls.id, asgn.id


class TestS1MultiPhotoPolicyEnforcement:
    """Regression coverage for S1: upload_multi_photo_submission policy & lock parity."""

    def test_multi_photo_rejects_draft_before_compilation(
        self, client, db_engine, teacher_user, student_user, student_headers, monkeypatch
    ):
        _, asgn_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            status_val="draft",
        )

        called = False

        def fail_if_compiled(_files):
            nonlocal called
            called = True
            raise AssertionError("compile_photos_to_pdf should not run for draft assignments")

        monkeypatch.setattr("app.api.submissions.compile_photos_to_pdf", fail_if_compiled)

        resp = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(asgn_id)},
            files=[("photos", ("page1.jpg", _make_jpeg_bytes(), "image/jpeg"))],
            headers=student_headers,
        )
        assert resp.status_code == 400
        assert "draft" in resp.json()["detail"].lower()
        assert called is False

    def test_multi_photo_enforces_late_and_grace_period(
        self, client, db_engine, teacher_user, student_user, student_headers
    ):
        past_due = datetime.now(timezone.utc) - timedelta(hours=2)
        _, late_disallowed_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            due_date=past_due,
            allow_late=False,
            grace_period_minutes=0,
        )

        resp_late = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(late_disallowed_id)},
            files=[("photos", ("p1.jpg", _make_jpeg_bytes(), "image/jpeg"))],
            headers=student_headers,
        )
        assert resp_late.status_code == 400
        assert "late submissions are not accepted" in resp_late.json()["detail"].lower()

        within_grace_due = datetime.now(timezone.utc) - timedelta(minutes=5)
        _, grace_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            due_date=within_grace_due,
            allow_late=False,
            grace_period_minutes=15,
        )

        resp_grace = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(grace_id)},
            files=[("photos", ("p1.jpg", _make_jpeg_bytes(), "image/jpeg"))],
            headers=student_headers,
        )
        assert resp_grace.status_code == 201
        assert resp_grace.json()["is_late"] is False

    def test_multi_photo_resubmission_policies(
        self, client, db_engine, teacher_user, student_user, student_headers
    ):
        _, approval_asgn = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            resubmission_policy="approval_only",
        )

        first = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(approval_asgn)},
            files=[("photos", ("p1.jpg", _make_jpeg_bytes((10, 20, 30)), "image/jpeg"))],
            headers=student_headers,
        )
        assert first.status_code == 201
        sub_id = first.json()["id"]

        # Duplicate without approval -> 400
        dup = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(approval_asgn)},
            files=[("photos", ("p2.jpg", _make_jpeg_bytes((30, 20, 10)), "image/jpeg"))],
            headers=student_headers,
        )
        assert dup.status_code == 400

        # Authorize resubmission -> allowed, archives history, resets resubmission_allowed
        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.id == sub_id).first()
            sub.resubmission_allowed = True
            session.commit()

        second = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(approval_asgn), "notes": "Attempt 2"},
            files=[("photos", ("p2.jpg", _make_jpeg_bytes((50, 60, 70)), "image/jpeg"))],
            headers=student_headers,
        )
        assert second.status_code == 201
        assert second.json()["attempt_number"] == 2

        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.id == sub_id).first()
            assert sub.resubmission_allowed is False
            history_rows = (
                session.query(SubmissionHistory)
                .filter(SubmissionHistory.submission_id == sub_id)
                .all()
            )
            assert len(history_rows) == 1
            assert history_rows[0].attempt_number == 1

        # until_due allows replacement before due date when ungraded, then rejects if graded or past due
        _, until_due_asgn = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            resubmission_policy="until_due",
        )
        u1 = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(until_due_asgn)},
            files=[("photos", ("p1.jpg", _make_jpeg_bytes(), "image/jpeg"))],
            headers=student_headers,
        )
        assert u1.status_code == 201
        u2 = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(until_due_asgn)},
            files=[("photos", ("p2.jpg", _make_jpeg_bytes((90, 90, 90)), "image/jpeg"))],
            headers=student_headers,
        )
        assert u2.status_code == 201
        assert u2.json()["attempt_number"] == 2

        with Session(db_engine) as session:
            sub_ud = (
                session.query(Submission)
                .filter(Submission.assignment_id == until_due_asgn, Submission.student_id == student_user["id"])
                .first()
            )
            sub_ud.status = "graded"
            sub_ud.grade = 85.0
            session.commit()

        u3 = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(until_due_asgn)},
            files=[("photos", ("p3.jpg", _make_jpeg_bytes(), "image/jpeg"))],
            headers=student_headers,
        )
        assert u3.status_code == 400

    def test_multi_photo_unexpected_db_error_cleans_up_staged_file_and_preserves_old_file(
        self, client, db_engine, teacher_user, student_user, student_headers, monkeypatch
    ):
        _, asgn_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            resubmission_policy="until_due",
        )
        r1 = client.post(
            "/api/submissions/upload-photos",
            data={"assignment_id": str(asgn_id)},
            files=[("photos", ("p1.jpg", _make_jpeg_bytes((15, 25, 35)), "image/jpeg"))],
            headers=student_headers,
        )
        assert r1.status_code == 201

        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.assignment_id == asgn_id).first()
            old_path = Path(sub.file_path)
            assert old_path.exists()

        from sqlalchemy.orm import Session as SASession

        orig_commit = SASession.commit
        fail_next = True

        def failing_commit(self):
            nonlocal fail_next
            if fail_next and any(
                isinstance(obj, SubmissionVersion) and obj.version_number == 2
                for obj in self.identity_map.values()
            ):
                fail_next = False
                raise RuntimeError("simulated unexpected db failure")
            return orig_commit(self)

        monkeypatch.setattr(SASession, "commit", failing_commit)
        before_files = set(settings.SUBMISSIONS_UPLOAD_DIR.glob("*.pdf"))

        with pytest.raises(RuntimeError, match="simulated unexpected db failure"):
            client.post(
                "/api/submissions/upload-photos",
                data={"assignment_id": str(asgn_id)},
                files=[("photos", ("p2.jpg", _make_jpeg_bytes((45, 55, 65)), "image/jpeg"))],
                headers=student_headers,
            )

        assert old_path.exists(), "Old submission file must remain intact on failed replacement"
        after_files = set(settings.SUBMISSIONS_UPLOAD_DIR.glob("*.pdf"))
        assert after_files == before_files, "Newly finalized file must be deleted after DB failure"

        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.assignment_id == asgn_id).first()
            assert sub.file_path == str(old_path)
            assert sub.attempt_number == 1


class TestS2V1GradingGateAndReleaseIdempotency:
    """Regression coverage for S2: verification gate in V1 grading and GradeReleaseEvent deduplication."""

    def test_v1_grade_submission_enforces_block_grading_until_verified(
        self, client, db_engine, teacher_user, teacher_headers, student_user, student_headers
    ):
        _, asgn_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            class_policy_kwargs={
                "require_physical_sign": True,
                "block_grading_until_verified": True,
            },
        )

        sub_resp = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("answer.pdf", PDF_BYTES, "application/pdf")},
            headers=student_headers,
        )
        assert sub_resp.status_code == 201
        sub_id = sub_resp.json()["id"]
        assert sub_resp.json()["verification_status"] == "PENDING"

        blocked = client.put(
            f"/api/assignments/{asgn_id}/submissions/{sub_id}/grade",
            json={"grade": 88.0, "feedback": "Early grade"},
            headers=teacher_headers,
        )
        assert blocked.status_code == 400
        assert "verification is strictly required" in blocked.json()["detail"].lower()

        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.id == sub_id).first()
            sub.verification_status = "VERIFIED"
            session.commit()

        allowed = client.put(
            f"/api/assignments/{asgn_id}/submissions/{sub_id}/grade",
            json={"grade": 88.0, "feedback": "Verified grade"},
            headers=teacher_headers,
        )
        assert allowed.status_code == 200
        assert allowed.json()["grade"] == 88.0

        # Repeated release creates only one GradeReleaseEvent
        r1 = client.post(
            f"/api/assignments/{asgn_id}/submissions/{sub_id}/release",
            headers=teacher_headers,
        )
        assert r1.status_code == 200
        r2 = client.post(
            f"/api/assignments/{asgn_id}/submissions/{sub_id}/release",
            headers=teacher_headers,
        )
        assert r2.status_code == 200

        with Session(db_engine) as session:
            events = (
                session.query(GradeReleaseEvent)
                .filter(GradeReleaseEvent.submission_id == sub_id)
                .all()
            )
            assert len(events) == 1


class TestS3UnknownRoleAndCsvSanitization:
    """Regression coverage for S3: fail-closed unknown roles & CSV header sanitization."""

    def test_unknown_role_denied_on_submission_and_workflow_endpoints(
        self, client, db_engine, teacher_user, student_user, student_headers
    ):
        _, asgn_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
        )
        sub_resp = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("work.pdf", PDF_BYTES, "application/pdf")},
            headers=student_headers,
        )
        assert sub_resp.status_code == 201
        sub_id = sub_resp.json()["id"]

        email = f"guest_{uuid.uuid4().hex[:8]}@example.com"
        with Session(db_engine) as session:
            guest = User(
                email=email,
                full_name="Guest Auditor",
                hashed_password=hash_password("Pass123!"),
                role="auditor",
                is_active=True,
            )
            session.add(guest)
            session.commit()
            session.refresh(guest)
            guest_id = guest.id

        try:
            token = create_access_token({"sub": str(guest_id), "email": email, "role": "auditor"})
            guest_headers = {"Authorization": f"Bearer {token}"}

            for url in (
                f"/api/submissions/{sub_id}/history",
                f"/api/submissions/{sub_id}/corrections",
                f"/api/assignments/{asgn_id}/submissions/{sub_id}/download",
                f"/api/assignments/{asgn_id}/submissions/{sub_id}/preview",
            ):
                res = client.get(url, headers=guest_headers)
                assert res.status_code == 403, f"Expected 403 for {url}, got {res.status_code}"
        finally:
            with Session(db_engine) as session:
                session.query(User).filter(User.id == guest_id).delete()
                session.commit()

    def test_csv_report_sanitizes_content_disposition_subject(
        self, client, db_engine, teacher_user, teacher_headers, student_user
    ):
        class_id, _ = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
        )
        dirty_subject = 'CS"; filename="evil.csv\r\nX-Inject: 1/../etc'
        res = client.get(
            f"/api/analytics/classes/{class_id}/reports/detailed.csv",
            params={"subject": dirty_subject},
            headers=teacher_headers,
        )
        assert res.status_code == 200
        cd = res.headers.get("content-disposition", "")
        assert "\r" not in cd and "\n" not in cd
        assert "; filename=" not in cd.replace(f'attachment; filename="', "", 1)
        assert "/" not in cd and ".." not in cd


class TestI1StandardSubmissionStagingAndConcurrency:
    """Regression coverage for I1: 3-phase staging, ClassPolicy precedence, SHA-256, safe cleanup, 409."""

    def test_standard_submission_uses_staging_lease_sha256_and_class_policy(
        self, client, db_engine, teacher_user, student_user, student_headers
    ):
        past_due = datetime.now(timezone.utc) - timedelta(hours=3)
        # Assignment column allow_late=True, but ClassPolicy overrides to allow_late=False
        _, blocked_late_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            due_date=past_due,
            allow_late=True,
            class_policy_kwargs={
                "allow_late": False,
                "grace_period_minutes": 0,
                "resubmission_policy": "approval_only",
            },
        )
        late_res = client.post(
            f"/api/assignments/{blocked_late_id}/submissions",
            files={"file": ("late.pdf", PDF_BYTES, "application/pdf")},
            headers=student_headers,
        )
        assert late_res.status_code == 400
        assert "late submissions are not accepted" in late_res.json()["detail"].lower()

        # Standard successful submission creates COMMITTED lease and persists sha256
        _, normal_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            class_policy_kwargs={
                "allow_late": True,
                "grace_period_minutes": 10,
                "resubmission_policy": "until_due",
            },
        )
        ok_res = client.post(
            f"/api/assignments/{normal_id}/submissions",
            files={"file": ("solution.pdf", PDF_BYTES, "application/pdf")},
            headers=student_headers,
        )
        assert ok_res.status_code == 201
        expected_sha = hashlib.sha256(PDF_BYTES).hexdigest()

        with Session(db_engine) as session:
            lease = (
                session.query(UploadStagingLease)
                .filter(UploadStagingLease.assignment_id == normal_id, UploadStagingLease.user_id == student_user["id"])
                .first()
            )
            assert lease is not None
            assert lease.status == "COMMITTED"
            ver = (
                session.query(SubmissionVersion)
                .filter(SubmissionVersion.id == ok_res.json()["active_version_id"])
                .first()
            )
            assert ver is not None
            assert ver.file_sha256 == expected_sha

    def test_until_due_replacement_preserves_old_file_on_commit_error_and_returns_409(
        self, client, db_engine, teacher_user, student_user, student_headers, monkeypatch
    ):
        _, asgn_id = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
            resubmission_policy="until_due",
        )
        r1 = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("v1.pdf", PDF_BYTES, "application/pdf")},
            headers=student_headers,
        )
        assert r1.status_code == 201

        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.assignment_id == asgn_id).first()
            old_path = Path(sub.file_path)
            assert old_path.exists()

        # Simulate IntegrityError on commit inside submit_assignment_work
        from sqlalchemy.orm import Session as SASession
        orig_commit = SASession.commit
        fail_next = True

        def failing_commit(self):
            nonlocal fail_next
            # Only fail on the submission insert/update commit inside assignments.py (after flush)
            if fail_next and any(
                isinstance(obj, SubmissionVersion) and obj.file_name == "v2.pdf"
                for obj in self.identity_map.values()
            ):
                fail_next = False
                raise IntegrityError("INSERT", {}, Exception("duplicate key"))
            return orig_commit(self)

        monkeypatch.setattr(SASession, "commit", failing_commit)
        before_files = set(settings.SUBMISSIONS_UPLOAD_DIR.glob("*.pdf"))

        r2 = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("v2.pdf", PDF_BYTES_2, "application/pdf")},
            headers=student_headers,
        )
        assert r2.status_code == 409
        assert old_path.exists(), "Old file must NOT be deleted when replacement commit fails"

        with Session(db_engine) as session:
            sub = session.query(Submission).filter(Submission.assignment_id == asgn_id).first()
            assert sub.file_path == str(old_path)
            # Failed staged target from r2 was deleted; directory matches pre-r2 snapshot
            after_files = set(settings.SUBMISSIONS_UPLOAD_DIR.glob("*.pdf"))
            assert after_files == before_files


class TestI2S3ContentTypeAndLeaseBackendConsistency:
    """Regression coverage for I2: dynamic ContentType on S3 and lease-scoped backend resolution."""

    @mock_aws
    def test_s3_preserves_extension_and_content_type_and_staged_metadata(self, s3_env, db_engine):
        s3 = boto3.client("s3", region_name="us-east-1")
        s3.create_bucket(Bucket="test-bucket")

        with Session(db_engine) as session:
            user = User(
                email=f"i2_s3_{uuid.uuid4().hex[:6]}@example.com",
                full_name="S3 ContentType User",
                hashed_password="x",
                role="student",
                is_active=True,
            )
            session.add(user)
            session.flush()
            asgn = Assignment(
                title="S3 ContentType Assignment",
                subject="CS",
                due_date=datetime.now(timezone.utc) + timedelta(days=1),
                status="active",
                created_by_id=user.id,
            )
            session.add(asgn)
            session.commit()

            docx_bytes = _make_valid_ooxml_bytes("word")
            lease = stage_file(
                db=session,
                user_id=user.id,
                assignment_id=asgn.id,
                file_bytes=docx_bytes,
                original_filename="report.docx",
            )
            assert lease.final_target_path.endswith(".docx")

            committed = finalize_staged_upload(db=session, staging_token=lease.staging_token)
            assert committed.status == "COMMITTED"

            head = S3StorageBackend().head(committed.final_target_path)
            assert (
                head["content_type"]
                == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            )
            assert "staged_at" in head["metadata"]

    def test_finalize_and_cleanup_use_lease_storage_backend(self, s3_env, db_engine):
        """A lease recorded with storage_backend='local' finalizes/cleans locally even when settings.STORAGE_BACKEND=='s3'."""
        with Session(db_engine) as session:
            user = User(
                email=f"i2_mix_{uuid.uuid4().hex[:6]}@example.com",
                full_name="Lease Backend User",
                hashed_password="x",
                role="student",
                is_active=True,
            )
            session.add(user)
            session.flush()
            asgn = Assignment(
                title="Lease Mix Assignment",
                subject="CS",
                due_date=datetime.now(timezone.utc) + timedelta(days=1),
                status="active",
                created_by_id=user.id,
            )
            session.add(asgn)
            session.commit()

            # Stage under local backend
            settings.STORAGE_BACKEND = "local"
            lease_finalize = stage_file(
                db=session,
                user_id=user.id,
                assignment_id=asgn.id,
                file_bytes=PDF_BYTES,
                original_filename="local_fin.pdf",
            )
            lease_expire = stage_file(
                db=session,
                user_id=user.id,
                assignment_id=asgn.id,
                file_bytes=PDF_BYTES,
                original_filename="local_exp.pdf",
            )
            lease_expire.lease_expires_at = datetime.now(timezone.utc) - timedelta(hours=3)
            session.commit()

            # Switch global setting to S3 WITHOUT mock_aws; local leases must still use local backend
            settings.STORAGE_BACKEND = "s3"
            committed = finalize_staged_upload(db=session, staging_token=lease_finalize.staging_token)
            assert committed.status == "COMMITTED"
            assert Path(committed.final_target_path).exists()

            cleaned = cleanup_expired_staging_leases(db=session, grace_hours=1)
            assert cleaned >= 1
            assert not Path(lease_expire.temp_file_path).exists()


class TestI3ResourceUploadValidation:
    """Regression coverage for I3: resource upload extension/MIME/signature/ZIP/bounded-read validation."""

    def test_valid_resource_uploads_succeed(
        self, client, db_engine, teacher_user, teacher_headers, student_user
    ):
        class_id, _ = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
        )

        valid_cases = [
            ("notes.txt", b"Lecture notes line 1\n", "text/plain", "Notes"),
            ("grades.csv", b"name,score\nAlice,95\n", "text/csv", "CSV"),
            ("diagram.png", _make_png_bytes(), "image/png", "PNG"),
            ("photo.jpg", _make_jpeg_bytes(), "image/jpeg", "JPG"),
            ("archive.zip", _make_zip_bytes({"readme.txt": b"hi"}), "application/zip", "ZIP"),
            (
                "guide.docx",
                _make_valid_ooxml_bytes("word"),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "DOCX",
            ),
        ]

        for filename, payload, mime, title in valid_cases:
            res = client.post(
                f"/api/classes/{class_id}/resources",
                data={"title": title, "category": "Notes"},
                files={"file": (filename, payload, mime)},
                headers=teacher_headers,
            )
            assert res.status_code == 201, f"Valid resource {filename} failed: {res.text}"

    def test_invalid_or_spoofed_resource_uploads_rejected(
        self, client, db_engine, teacher_user, teacher_headers, student_user, monkeypatch
    ):
        class_id, _ = _seed_class_assignment(
            db_engine,
            teacher_id=teacher_user["id"],
            student_id=student_user["id"],
        )

        bad_cases = [
            ("page.html", b"<html><body>xss</body></html>", "text/html", 400),
            ("icon.svg", b"<svg onload='alert(1)'></svg>", "image/svg+xml", 400),
            ("app.js", b"alert(1);", "application/javascript", 400),
            ("run.sh", b"#!/bin/sh\necho hi\n", "text/x-shellscript", 400),
            ("evil.exe", b"MZ\x90\x00", "application/octet-stream", 400),
            ("spoof.txt", b"hello world", "text/html", 400),
            ("fake.pdf", b"not actually a pdf", "application/pdf", 400),
            ("fake.png", b"not actually a png", "image/png", 400),
            ("disguised.txt", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", "text/plain", 400),
            ("empty.txt", b"", "text/plain", 400),
            (
                "not_docx.docx",
                _make_zip_bytes({"hello.txt": b"missing ooxml"}),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                400,
            ),
            (
                "traversal.zip",
                _make_zip_bytes({"../../evil.txt": b"boom"}),
                "application/zip",
                400,
            ),
        ]

        for filename, payload, mime, expected_status in bad_cases:
            res = client.post(
                f"/api/classes/{class_id}/resources",
                data={"title": "Bad Resource", "category": "General"},
                files={"file": (filename, payload, mime)},
                headers=teacher_headers,
            )
            assert res.status_code == expected_status, (
                f"{filename} ({mime}) expected {expected_status}, got {res.status_code}: {res.text}"
            )

        # Oversized resource triggers 413 cleanly
        monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_MB", 1)
        oversized = b"%PDF-1.4\n" + b"A" * (settings.max_upload_size_bytes + 128)
        too_large = client.post(
            f"/api/classes/{class_id}/resources",
            data={"title": "Huge PDF", "category": "General"},
            files={"file": ("huge.pdf", oversized, "application/pdf")},
            headers=teacher_headers,
        )
        assert too_large.status_code == 413
