import io
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from botocore.exceptions import ClientError, EndpointConnectionError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models.institution import AcademicUnit, AdminUnitScope, Institution
from app.models.user import User


PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Finalization Test) >>\nendobj\n%%EOF"
STUDENT_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Student Work Finalization) >>\nendobj\n%%EOF"


def _create_user(
    db_engine,
    *,
    role: str,
    is_active: bool = True,
    prefix: str = "finv2",
) -> tuple[int, dict[str, str], str]:
    email = f"{prefix}_{role}_{uuid.uuid4().hex[:8]}@example.com"
    with Session(db_engine) as session:
        user = User(
            email=email,
            full_name=f"{prefix.upper()} {role.capitalize()}",
            hashed_password=hash_password("StrongPass123!"),
            role=role,
            is_active=is_active,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        uid = user.id
    token = create_access_token({"sub": str(uid), "email": email, "role": role})
    return uid, {"Authorization": f"Bearer {token}"}, email


def _seed_unit(db_engine) -> int:
    with Session(db_engine) as session:
        inst = Institution(name="Finalization Test University", code="FTU")
        session.add(inst)
        session.flush()
        unit = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="School of Computing",
            code="SOC",
            unit_type="school",
        )
        session.add(unit)
        session.commit()
        session.refresh(unit)
        return unit.id


class TestAnalyticsAndRoleIsolation:
    """Phase 1: Admin/unknown-role bypass closure and CST analytics scoping."""

    def test_admin_blocked_from_student_and_teacher_endpoints_and_analytics_scoped_to_cst(
        self, client, db_engine
    ):
        unit_id = _seed_unit(db_engine)
        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="an_adm")
        t1_id, t1_headers, _ = _create_user(db_engine, role="teacher", prefix="an_t1")
        t2_id, t2_headers, _ = _create_user(db_engine, role="teacher", prefix="an_t2")
        s1_id, s1_headers, _ = _create_user(db_engine, role="student", prefix="an_s1")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=unit_id))
            session.commit()

        sem_res = client.post(
            f"/api/institution/units/{unit_id}/semesters",
            json={
                "name": "Fall 2027",
                "academic_year": "2027-28",
                "start_date": "2027-08-01",
                "end_date": "2027-12-20",
            },
            headers=admin_headers,
        )
        assert sem_res.status_code == 201
        sem_id = sem_res.json()["id"]

        cls_res = client.post(
            f"/api/institution/units/{unit_id}/classes",
            json={"name": "CSE-601", "semester_id": sem_id},
            headers=admin_headers,
        )
        assert cls_res.status_code == 201
        cls_id = cls_res.json()["id"]
        join_code = cls_res.json()["join_code"]

        algo_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Algorithms"},
            headers=admin_headers,
        ).json()["id"]
        sys_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Systems"},
            headers=admin_headers,
        ).json()["id"]

        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{algo_id}/teacher",
                json={"teacher_id": t1_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{sys_id}/teacher",
                json={"teacher_id": t2_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        assert client.post("/api/classes/join", json={"join_code": join_code}, headers=s1_headers).status_code == 200

        due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        a1 = client.post(
            "/api/assignments",
            json={
                "title": "Algo HW1",
                "subject": "Algorithms",
                "subject_id": algo_id,
                "class_id": cls_id,
                "semester_id": sem_id,
                "due_date": due_iso,
                "description": "Trees",
                "unit": 1,
                "max_marks": 100.0,
            },
            headers=t1_headers,
        )
        assert a1.status_code == 201
        asgn1_id = a1.json()["id"]

        a2 = client.post(
            "/api/assignments",
            json={
                "title": "Sys HW1",
                "subject": "Systems",
                "subject_id": sys_id,
                "class_id": cls_id,
                "semester_id": sem_id,
                "due_date": due_iso,
                "description": "Locks",
                "unit": 1,
                "max_marks": 100.0,
            },
            headers=t2_headers,
        )
        assert a2.status_code == 201

        # 1. Admin MUST receive 403 on student/teacher role-scoped endpoints
        for url in (
            f"/api/analytics/classes/{cls_id}/subjects/Algorithms/rankings",
            f"/api/analytics/classes/{cls_id}/subjects/Algorithms/leaderboard",
            f"/api/analytics/classes/{cls_id}/overview",
            f"/api/analytics/student/feedback?class_id={cls_id}",
            "/api/dashboard",
            "/api/semesters",
            f"/api/semesters/{sem_id}",
            f"/api/semesters/{sem_id}/dashboard",
            f"/api/semesters/{sem_id}/subjects/{cls_id}/performance",
            f"/api/classes/{cls_id}",
            f"/api/classes/{cls_id}/subjects",
            f"/api/classes/{cls_id}/resources",
            f"/api/classes/{cls_id}/policy",
            f"/api/assignments/{asgn1_id}/effective-policy",
            "/api/assignments",
            "/api/assignments/structure/units",
            f"/api/assignments/{asgn1_id}",
        ):
            assert client.get(url, headers=admin_headers).status_code == 403, f"Admin leaked access to {url}"

        # Also block Teacher from /analytics/student/feedback
        assert client.get(f"/api/analytics/student/feedback?class_id={cls_id}", headers=t1_headers).status_code == 403

        # 2. Institutional CST teacher accesses own subject analytics & alerts, blocked on peer subject
        assert client.get(f"/api/analytics/classes/{cls_id}/subjects/Algorithms/rankings", headers=t1_headers).status_code == 200
        assert client.get(f"/api/analytics/classes/{cls_id}/subjects/Algorithms/leaderboard", headers=t1_headers).status_code == 200
        assert client.get(f"/api/analytics/classes/{cls_id}/reports/detailed.csv?subject=Algorithms", headers=t1_headers).status_code == 200
        assert client.get(f"/api/analytics/classes/{cls_id}/alerts", headers=t1_headers).status_code == 200

        t1_overview = client.get(f"/api/analytics/classes/{cls_id}/overview", headers=t1_headers)
        assert t1_overview.status_code == 200
        # T1 sees ONLY Algorithms assignment count (1), NOT Systems (T2's subject)
        assert t1_overview.json()["total_assignments"] == 1

        # Cross-subject analytics strictly 403
        assert client.get(f"/api/analytics/classes/{cls_id}/subjects/Systems/rankings", headers=t1_headers).status_code == 403
        assert client.get(f"/api/analytics/classes/{cls_id}/subjects/Systems/leaderboard", headers=t1_headers).status_code == 403
        assert client.get(f"/api/analytics/classes/{cls_id}/reports/detailed.csv?subject=Systems", headers=t1_headers).status_code == 403
        assert client.get(f"/api/analytics/classes/{cls_id}/overview?subject=Systems", headers=t1_headers).status_code == 403

        # CST teacher can view institutional semester in read-only mode (200), but cannot mutate (403)
        assert sem_id in [s["id"] for s in client.get("/api/semesters", headers=t1_headers).json()]
        assert client.get(f"/api/semesters/{sem_id}", headers=t1_headers).status_code == 200
        assert client.put(f"/api/semesters/{sem_id}", json={"name": "Hijack"}, headers=t1_headers).status_code == 403

        # 3. After unassigning T1 from Algorithms, T1 loses all analytics access (403)
        assert (
            client.delete(
                f"/api/institution/classes/{cls_id}/subjects/{algo_id}/teacher",
                headers=admin_headers,
            ).status_code
            == 204
        )
        assert client.get(f"/api/analytics/classes/{cls_id}/subjects/Algorithms/rankings", headers=t1_headers).status_code == 403
        assert client.get(f"/api/analytics/classes/{cls_id}/overview", headers=t1_headers).status_code == 403
        assert client.get(f"/api/analytics/classes/{cls_id}/alerts", headers=t1_headers).status_code == 403


class TestAuthCookieConfigAndHealthSecurity:
    """Phase 4: Cookie Secure override, production teacher self-registration gate, JWT/health checks."""

    def test_cookie_secure_override_and_teacher_registration_gate(self, client, db_engine, monkeypatch):
        _, _, teacher_email = _create_user(db_engine, role="teacher", prefix="ck_t")

        # Explicit COOKIE_SECURE=True applies Secure flag even in dev mode
        monkeypatch.setattr(settings, "COOKIE_SECURE", True)
        login_res = client.post("/api/auth/login", json={"email": teacher_email, "password": "StrongPass123!"})
        assert login_res.status_code == 200
        set_cookie_login = login_res.headers.get("set-cookie", "").lower()
        assert "httponly" in set_cookie_login
        assert "samesite=lax" in set_cookie_login
        assert "secure" in set_cookie_login

        logout_res = client.post("/api/auth/logout")
        assert logout_res.status_code == 200
        set_cookie_logout = logout_res.headers.get("set-cookie", "").lower()
        assert "secure" in set_cookie_logout
        client.cookies.clear()

        # Public Teacher registration is unconditionally rejected (422), even if env override is set
        monkeypatch.setattr(settings, "ENVIRONMENT", "production")
        monkeypatch.setattr(settings, "ALLOW_TEACHER_SELF_REGISTRATION", None)
        blocked = client.post(
            "/api/auth/register",
            json={
                "email": f"blocked_t_{uuid.uuid4().hex[:6]}@example.com",
                "full_name": "Blocked Teacher",
                "password": "StrongPassword123!",
                "role": "teacher",
            },
        )
        assert blocked.status_code == 422

        # Student registration still allowed (201) & Admin registration still rejected (422)
        stu_ok = client.post(
            "/api/auth/register",
            json={
                "email": f"ok_s_{uuid.uuid4().hex[:6]}@example.com",
                "full_name": "Allowed Student",
                "password": "StrongPassword123!",
                "role": "student",
            },
        )
        assert stu_ok.status_code == 201
        client.cookies.clear()

        adm_bad = client.post(
            "/api/auth/register",
            json={
                "email": f"bad_a_{uuid.uuid4().hex[:6]}@example.com",
                "full_name": "Bad Admin",
                "password": "StrongPassword123!",
                "role": "admin",
            },
        )
        assert adm_bad.status_code == 422

        # Even ALLOW_TEACHER_SELF_REGISTRATION=True cannot bypass backend student-only restriction
        monkeypatch.setattr(settings, "ALLOW_TEACHER_SELF_REGISTRATION", True)
        still_blocked = client.post(
            "/api/auth/register",
            json={
                "email": f"blocked_override_t_{uuid.uuid4().hex[:6]}@example.com",
                "full_name": "Still Blocked Teacher",
                "password": "StrongPassword123!",
                "role": "teacher",
            },
        )
        assert still_blocked.status_code == 422
        assert client.get("/api/auth/config").json()["teacher_self_registration_enabled"] is False
        client.cookies.clear()

    def test_expired_and_tampered_jwt_and_sanitized_health_error(self, client, db_engine):
        uid, _, email = _create_user(db_engine, role="student", prefix="jwt_s")
        expired = create_access_token(
            {"sub": str(uid), "email": email, "role": "student"},
            expires_delta=timedelta(minutes=-5),
        )
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}tampered"}).status_code == 401

        with patch("app.db.session.engine.connect", side_effect=RuntimeError("postgresql://secret:pw@neon.internal/db")):
            health_res = client.get("/api/health")
        assert health_res.status_code == 503
        body = health_res.json()
        assert body["status"] == "degraded"
        assert body["database"]["connected"] is False
        assert "secret" not in body["database"]["message"]
        assert body["database"]["message"] == "Database connection unavailable"


class TestStorageOutageAndExceptionSanitization:
    """Phase 3 & 4: Storage outage 503 handling, resource MIME type, DOCX error sanitization."""

    def test_storage_outage_returns_503_and_resource_serves_pdf_mime(self, client, db_engine):
        unit_id = _seed_unit(db_engine)
        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="sto_adm")
        t_id, t_headers, _ = _create_user(db_engine, role="teacher", prefix="sto_t")
        s_id, s_headers, _ = _create_user(db_engine, role="student", prefix="sto_s")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=unit_id))
            session.commit()

        cls_res = client.post(
            f"/api/institution/units/{unit_id}/classes",
            json={"name": "CSE-STO"},
            headers=admin_headers,
        )
        cls_id = cls_res.json()["id"]
        sub_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Storage Security"},
            headers=admin_headers,
        ).json()["id"]
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{sub_id}/teacher",
                json={"teacher_id": t_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        assert client.post("/api/classes/join", json={"join_code": cls_res.json()["join_code"]}, headers=s_headers).status_code == 200

        # Upload PDF resource & check accurate Content-Type
        res_up = client.post(
            f"/api/classes/{cls_id}/resources",
            data={"title": "Lecture PDF", "category": "Notes", "subject_id": str(sub_id)},
            files={"file": ("notes.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=t_headers,
        )
        assert res_up.status_code == 201
        res_id = res_up.json()["id"]
        dl_ok = client.get(f"/api/resources/{res_id}/download", headers=s_headers)
        assert dl_ok.status_code == 200
        assert dl_ok.headers["content-type"].startswith("application/pdf")

        # Simulate storage backend outage on download -> 503 without internal leakage
        with patch(
            "app.services.storage_backends.LocalStorageBackend.exists",
            side_effect=OSError("disk /mnt/secret-volume I/O error"),
        ):
            outage_local = client.get(f"/api/resources/{res_id}/download", headers=s_headers)
        assert outage_local.status_code == 503
        assert "secret-volume" not in outage_local.json()["detail"]

        # Simulate S3 EndpointConnectionError / ClientError outage
        with patch(
            "app.services.storage_backends.LocalStorageBackend.exists",
            side_effect=EndpointConnectionError(endpoint_url="https://internal-s3.example.net"),
        ):
            outage_s3 = client.get(f"/api/resources/{res_id}/download", headers=s_headers)
        assert outage_s3.status_code == 503
        assert "internal-s3" not in outage_s3.json()["detail"]

        # Verify corrupted DOCX preview hides internal mammoth exception details
        due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        asgn_res = client.post(
            "/api/assignments",
            json={
                "title": "DOCX Preview Test",
                "subject": "Storage Security",
                "subject_id": sub_id,
                "class_id": cls_id,
                "due_date": due_iso,
                "description": "Upload docx",
                "unit": 1,
            },
            headers=t_headers,
        )
        asgn_id = asgn_res.json()["id"]
        # PK header spoofing with corrupted zip body triggers mammoth failure on preview
        sub_up = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={
                "file": (
                    "broken.docx",
                    io.BytesIO(b"PK\x03\x04corrupted-not-a-valid-zip"),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
            headers=s_headers,
        )
        assert sub_up.status_code == 201
        submission_id = sub_up.json()["id"]
        with patch("app.api.assignments.mammoth.convert_to_html", side_effect=ValueError("internal mammoth trace")):
            prev = client.get(f"/api/assignments/{asgn_id}/submissions/{submission_id}/preview", headers=t_headers)
        assert prev.status_code == 422
        assert "internal mammoth trace" not in prev.json()["detail"]


class TestNotificationRoutingOnReassignmentAndRelease:
    """Phase 5: Authoritative teacher routing for submission/reevaluation & V2 grade_released parity."""

    def test_notifications_follow_reassignment_skip_unassigned_and_fire_on_v2_release(
        self, client, db_engine
    ):
        unit_id = _seed_unit(db_engine)
        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="nt_adm")
        ta_id, ta_headers, _ = _create_user(db_engine, role="teacher", prefix="nt_ta")
        tb_id, tb_headers, _ = _create_user(db_engine, role="teacher", prefix="nt_tb")
        stu_id, stu_headers, _ = _create_user(db_engine, role="student", prefix="nt_stu")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=unit_id))
            session.commit()

        cls_res = client.post(
            f"/api/institution/units/{unit_id}/classes",
            json={"name": "CSE-NOTIF"},
            headers=admin_headers,
        )
        cls_id = cls_res.json()["id"]
        subj_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Distributed Systems"},
            headers=admin_headers,
        ).json()["id"]
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{subj_id}/teacher",
                json={"teacher_id": ta_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        assert client.post("/api/classes/join", json={"join_code": cls_res.json()["join_code"]}, headers=stu_headers).status_code == 200

        due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        asgn1_id = client.post(
            "/api/assignments",
            json={
                "title": "Raft Consensus",
                "subject": "Distributed Systems",
                "subject_id": subj_id,
                "class_id": cls_id,
                "due_date": due_iso,
                "description": "Implement Raft",
                "unit": 1,
            },
            headers=ta_headers,
        ).json()["id"]

        # Create second assignment for unassigned submission test later
        asgn2_id = client.post(
            "/api/assignments",
            json={
                "title": "Paxos Notes",
                "subject": "Distributed Systems",
                "subject_id": subj_id,
                "class_id": cls_id,
                "due_date": due_iso,
                "description": "Explain Paxos",
                "unit": 2,
            },
            headers=ta_headers,
        ).json()["id"]

        # Reassign Teacher A -> Teacher B BEFORE student submits on Raft Consensus
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{subj_id}/teacher",
                json={"teacher_id": tb_id},
                headers=admin_headers,
            ).status_code
            == 200
        )

        sub1_res = client.post(
            f"/api/assignments/{asgn1_id}/submissions",
            files={"file": ("raft.pdf", io.BytesIO(STUDENT_PDF_BYTES), "application/pdf")},
            headers=stu_headers,
        )
        assert sub1_res.status_code == 201
        sub1_id = sub1_res.json()["id"]

        # Teacher B received the submission notification; obsolete Teacher A (original creator) received NONE
        tb_notifs = client.get("/api/notifications", headers=tb_headers).json()
        ta_notifs = client.get("/api/notifications", headers=ta_headers).json()
        assert any(n["type"] == "submission_received" and "Raft Consensus" in n["message"] for n in tb_notifs)
        assert ta_notifs == []

        # Teacher B grades & releases immediately via V2 -> student receives grade_released notification
        assert (
            client.post(
                f"/api/submissions/{sub1_id}/grade-v2",
                json={"score": 93.0, "max_marks": 100.0, "feedback": "Strong Raft impl", "is_draft": False},
                headers=tb_headers,
            ).status_code
            == 200
        )
        stu_notifs = client.get("/api/notifications", headers=stu_headers).json()
        assert any(n["type"] == "grade_released" and "Raft Consensus" in n["message"] for n in stu_notifs)

        # Student requests reevaluation -> goes ONLY to Teacher B, NOT obsolete Teacher A
        assert (
            client.post(
                f"/api/submissions/{sub1_id}/request-reevaluation",
                json={"reason": "Bonus section check please"},
                headers=stu_headers,
            ).status_code
            == 200
        )
        tb_notifs_2 = client.get("/api/notifications", headers=tb_headers).json()
        assert any(n["type"] == "reevaluation_requested" for n in tb_notifs_2)
        assert client.get("/api/notifications", headers=ta_headers).json() == []

        # Mark Teacher B's existing notifications read to verify unassigned phase cleanly
        assert client.put("/api/notifications/read-all", headers=tb_headers).status_code == 200
        tb_count_before_unassign = len(client.get("/api/notifications", headers=tb_headers).json())

        # Unassign subject -> student submits asgn2 -> NEITHER Teacher A nor Teacher B gets notified
        assert (
            client.delete(
                f"/api/institution/classes/{cls_id}/subjects/{subj_id}/teacher",
                headers=admin_headers,
            ).status_code
            == 204
        )
        sub2_res = client.post(
            f"/api/assignments/{asgn2_id}/submissions",
            files={"file": ("paxos.pdf", io.BytesIO(STUDENT_PDF_BYTES), "application/pdf")},
            headers=stu_headers,
        )
        assert sub2_res.status_code == 201
        assert client.get("/api/notifications", headers=ta_headers).json() == []
        assert len(client.get("/api/notifications", headers=tb_headers).json()) == tb_count_before_unassign
