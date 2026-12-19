import io
import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from app.cli import provision_admin as provision_admin_cli
from app.core.security import create_access_token, hash_password
from app.models.classroom import Subject
from app.models.institution import (
    AcademicUnit,
    AdminUnitScope,
    ClassSubjectTeacher,
    Institution,
)
from app.models.user import User
from app.services.bootstrap_service import (
    InstitutionNotBootstrappedError,
    bootstrap_institution_and_admin,
    grant_admin_unit_scope,
    provision_admin_account,
)


PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Milestone 2 Test) >>\nendobj\n%%EOF"
STUDENT_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Student Answer M2) >>\nendobj\n%%EOF"
RESOURCE_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Resource Sheet M2) >>\nendobj\n%%EOF"


def _create_user(
    db_engine,
    *,
    role: str,
    is_active: bool = True,
    prefix: str = "m2",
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


def _seed_hierarchy(db_engine) -> dict[str, int]:
    with Session(db_engine) as session:
        inst = Institution(name="Apex Institute of Technology", code="AIT")
        session.add(inst)
        session.flush()

        school_a = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="School of Engineering",
            code="SOE",
            unit_type="school",
        )
        school_b = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="School of Sciences",
            code="SOS",
            unit_type="school",
        )
        session.add_all([school_a, school_b])
        session.flush()

        dept_a1 = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school_a.id,
            name="Computer Science",
            code="CSE",
            unit_type="department",
        )
        dept_a2 = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school_a.id,
            name="Electronics",
            code="ECE",
            unit_type="department",
        )
        dept_b1 = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school_b.id,
            name="Mathematics",
            code="MTH",
            unit_type="department",
        )
        session.add_all([dept_a1, dept_a2, dept_b1])
        session.commit()

        return {
            "institution_id": inst.id,
            "school_a_id": school_a.id,
            "school_b_id": school_b.id,
            "dept_a1_id": dept_a1.id,
            "dept_a2_id": dept_a2.id,
            "dept_b1_id": dept_b1.id,
        }


class TestAdminTeacherStatusScopeAndMultiUnit:
    """Outstanding Issue 1: Teacher activation/deactivation unit scope & multi-unit protection."""

    def test_cross_unit_and_multi_unit_teacher_deactivation_rules(self, client, db_engine):
        h = _seed_hierarchy(db_engine)
        school_a_id = h["school_a_id"]
        dept_a1_id = h["dept_a1_id"]
        dept_a2_id = h["dept_a2_id"]
        dept_b1_id = h["dept_b1_id"]

        sch_admin_id, sch_admin_headers, _ = _create_user(db_engine, role="admin", prefix="st_sch")
        adm_a1_id, adm_a1_headers, _ = _create_user(db_engine, role="admin", prefix="st_a1")
        adm_b1_id, adm_b1_headers, _ = _create_user(db_engine, role="admin", prefix="st_b1")

        t_only_a_id, t_only_a_headers, _ = _create_user(db_engine, role="teacher", prefix="st_ta")
        t_shared_id, t_shared_headers, t_shared_email = _create_user(db_engine, role="teacher", prefix="st_tshared")

        with Session(db_engine) as session:
            session.add_all(
                [
                    AdminUnitScope(admin_user_id=sch_admin_id, academic_unit_id=school_a_id),
                    AdminUnitScope(admin_user_id=adm_a1_id, academic_unit_id=dept_a1_id),
                    AdminUnitScope(admin_user_id=adm_b1_id, academic_unit_id=dept_b1_id),
                ]
            )
            session.commit()

        # Create classes + subjects in Dept A1, Dept A2, and Dept B1
        cls_a1_id = client.post(
            f"/api/institution/units/{dept_a1_id}/classes",
            json={"name": "CSE-A"},
            headers=adm_a1_headers,
        ).json()["id"]
        cls_a2_id = client.post(
            f"/api/institution/units/{dept_a2_id}/classes",
            json={"name": "ECE-A"},
            headers=sch_admin_headers,
        ).json()["id"]
        cls_b1_id = client.post(
            f"/api/institution/units/{dept_b1_id}/classes",
            json={"name": "MTH-B"},
            headers=adm_b1_headers,
        ).json()["id"]

        sub_a1_only = client.post(
            f"/api/institution/classes/{cls_a1_id}/subjects",
            json={"name": "Compilers"},
            headers=adm_a1_headers,
        ).json()["id"]
        sub_a1_shared = client.post(
            f"/api/institution/classes/{cls_a1_id}/subjects",
            json={"name": "Linear Algebra CS"},
            headers=adm_a1_headers,
        ).json()["id"]
        sub_a2_shared = client.post(
            f"/api/institution/classes/{cls_a2_id}/subjects",
            json={"name": "Signals"},
            headers=sch_admin_headers,
        ).json()["id"]
        sub_b1_shared = client.post(
            f"/api/institution/classes/{cls_b1_id}/subjects",
            json={"name": "Discrete Structures"},
            headers=adm_b1_headers,
        ).json()["id"]

        # t_only_a teaches only in Dept A1
        assert (
            client.put(
                f"/api/institution/classes/{cls_a1_id}/subjects/{sub_a1_only}/teacher",
                json={"teacher_id": t_only_a_id},
                headers=adm_a1_headers,
            ).status_code
            == 200
        )

        # t_shared teaches in Dept A1, Dept A2, and Dept B1
        assert (
            client.put(
                f"/api/institution/classes/{cls_a1_id}/subjects/{sub_a1_shared}/teacher",
                json={"teacher_id": t_shared_id},
                headers=adm_a1_headers,
            ).status_code
            == 200
        )
        assert (
            client.put(
                f"/api/institution/classes/{cls_a2_id}/subjects/{sub_a2_shared}/teacher",
                json={"teacher_id": t_shared_id},
                headers=sch_admin_headers,
            ).status_code
            == 200
        )
        assert (
            client.put(
                f"/api/institution/classes/{cls_b1_id}/subjects/{sub_b1_shared}/teacher",
                json={"teacher_id": t_shared_id},
                headers=adm_b1_headers,
            ).status_code
            == 200
        )

        # 1. Dept B1 Admin cannot deactivate or reactivate t_only_a (assigned exclusively outside scope -> 403)
        res_403_off = client.patch(
            f"/api/institution/units/{dept_b1_id}/teachers/{t_only_a_id}/status",
            json={"is_active": False},
            headers=adm_b1_headers,
        )
        assert res_403_off.status_code == 403
        res_403_on = client.patch(
            f"/api/institution/units/{dept_b1_id}/teachers/{t_only_a_id}/status",
            json={"is_active": True},
            headers=adm_b1_headers,
        )
        assert res_403_on.status_code == 403
        assert client.get("/api/institution/teaching-assignments", headers=t_only_a_headers).status_code == 200

        # 2. Shared teacher (Dept A1 + Dept A2 + Dept B1): Dept A1 Admin gets 409 Conflict on deactivation
        res_409 = client.patch(
            f"/api/institution/units/{dept_a1_id}/teachers/{t_shared_id}/status",
            json={"is_active": False},
            headers=adm_a1_headers,
        )
        assert res_409.status_code == 409
        assert client.get("/api/institution/teaching-assignments", headers=t_shared_headers).status_code == 200

        # Even School A Admin cannot deactivate while t_shared still teaches in Dept B1 (outside School A)
        res_sch_409 = client.patch(
            f"/api/institution/units/{dept_a1_id}/teachers/{t_shared_id}/status",
            json={"is_active": False},
            headers=sch_admin_headers,
        )
        assert res_sch_409.status_code == 409

        # 3. Once Dept B1 unassigns t_shared, School A Admin (covering both Dept A1 and Dept A2) can deactivate (200)
        assert (
            client.delete(
                f"/api/institution/classes/{cls_b1_id}/subjects/{sub_b1_shared}/teacher",
                headers=adm_b1_headers,
            ).status_code
            == 204
        )
        res_sch_ok = client.patch(
            f"/api/institution/units/{dept_a1_id}/teachers/{t_shared_id}/status",
            json={"is_active": False},
            headers=sch_admin_headers,
        )
        assert res_sch_ok.status_code == 200
        assert res_sch_ok.json()["is_active"] is False
        assert client.get("/api/institution/teaching-assignments", headers=t_shared_headers).status_code == 401

        # Reactivate via School A Admin
        assert (
            client.patch(
                f"/api/institution/units/{dept_a1_id}/teachers/{t_shared_id}/status",
                json={"is_active": True},
                headers=sch_admin_headers,
            ).status_code
            == 200
        )
        # Pre-suspension JWT remains permanently revoked (token_version bumped on suspension)
        assert client.get("/api/institution/teaching-assignments", headers=t_shared_headers).status_code == 401
        t_shared_relogin = client.post(
            "/api/auth/login",
            json={"email": t_shared_email, "password": "StrongPass123!"},
        )
        assert t_shared_relogin.status_code == 200
        t_shared_new_headers = {"Authorization": f"Bearer {t_shared_relogin.json()['access_token']}"}
        assert client.get("/api/institution/teaching-assignments", headers=t_shared_new_headers).status_code == 200


class TestControlledAdditionalAdminProvisioning:
    """Outstanding Issue 2: Controlled Admin provisioning with explicit unit scopes; no public registration."""

    def test_provision_additional_admins_via_service_and_cli(self, client, db_engine, monkeypatch):
        with Session(db_engine) as session:
            session.query(AdminUnitScope).delete()
            session.query(User).filter(User.role == "admin").delete()
            session.commit()

            # Refuses before institution exists
            with pytest.raises(InstitutionNotBootstrappedError):
                provision_admin_account(
                    session,
                    email="early.admin@ait.edu",
                    full_name="Early Admin",
                    password="StrongPassword123!",
                    academic_unit_ids=[1],
                )

            boot = bootstrap_institution_and_admin(
                session,
                institution_name="Apex Institute",
                institution_code="AIT",
                root_unit_name="School of Computing",
                root_unit_code="SOC",
                root_unit_type="school",
                admin_email=f"dean.soc_{uuid.uuid4().hex[:6]}@ait.edu",
                admin_full_name="Dean Computing",
                admin_password="DeanPassword123!",
            )
            school_a_id = boot.root_unit.id
            boot_admin_id = boot.admin_user.id

            dept_a = AcademicUnit(
                institution_id=boot.institution.id,
                parent_unit_id=school_a_id,
                name="Department A",
                code="DEPA",
                unit_type="department",
            )
            dept_b = AcademicUnit(
                institution_id=boot.institution.id,
                parent_unit_id=school_a_id,
                name="Department B",
                code="DEPB",
                unit_type="department",
            )
            session.add_all([dept_a, dept_b])
            session.commit()
            dept_a_id = dept_a.id
            dept_b_id = dept_b.id

            # Input validation failures
            with pytest.raises(ValueError):
                provision_admin_account(
                    session,
                    email="nou@ait.edu",
                    full_name="No Units",
                    password="StrongPassword123!",
                    academic_unit_ids=[],
                )
            with pytest.raises(ValueError):
                provision_admin_account(
                    session,
                    email="badu@ait.edu",
                    full_name="Bad Unit",
                    password="StrongPassword123!",
                    academic_unit_ids=[999999],
                )

            # Provision Dept A Admin via service
            adm_a_email = f"admin.a_{uuid.uuid4().hex[:6]}@ait.edu"
            res_a = provision_admin_account(
                session,
                email=adm_a_email,
                full_name="Dept A Admin",
                password="AdminAPassword123!",
                academic_unit_ids=[dept_a_id],
            )
            assert res_a.admin_user.role == "admin"
            assert [s.academic_unit_id for s in res_a.admin_scopes] == [dept_a_id]

            # Grant scope idempotently
            s1 = grant_admin_unit_scope(session, admin_email=adm_a_email, academic_unit_id=dept_a_id)
            s2 = grant_admin_unit_scope(session, admin_email=adm_a_email, academic_unit_id=dept_a_id)
            assert s1.id == s2.id

        # Provision Dept B Admin via operator CLI
        adm_b_email = f"admin.b_{uuid.uuid4().hex[:6]}@ait.edu"
        monkeypatch.setenv("ASSIGNFLOW_PROVISION_ADMIN_PASSWORD", "AdminBPassword123!")
        exit_code = provision_admin_cli.main(
            [
                "--email",
                adm_b_email,
                "--name",
                "Dept B Admin",
                "--unit-id",
                str(dept_b_id),
            ]
        )
        assert exit_code == 0

        # Login both provisioned Admins and verify strict unit-scope isolation
        login_a = client.post("/api/auth/login", json={"email": adm_a_email, "password": "AdminAPassword123!"})
        login_b = client.post("/api/auth/login", json={"email": adm_b_email, "password": "AdminBPassword123!"})
        assert login_a.status_code == 200
        assert login_b.status_code == 200
        headers_a = {"Authorization": f"Bearer {login_a.json()['access_token']}"}
        headers_b = {"Authorization": f"Bearer {login_b.json()['access_token']}"}

        # Dept A Admin manages Dept A, blocked from Dept B & root School A
        assert client.post(f"/api/institution/units/{dept_a_id}/classes", json={"name": "A-1"}, headers=headers_a).status_code == 201
        assert client.post(f"/api/institution/units/{dept_b_id}/classes", json={"name": "B-fail"}, headers=headers_a).status_code == 403
        assert client.patch(f"/api/institution/units/{school_a_id}", json={"name": "Hack"}, headers=headers_a).status_code == 403

        # Dept B Admin manages Dept B, blocked from Dept A
        assert client.post(f"/api/institution/units/{dept_b_id}/classes", json={"name": "B-1"}, headers=headers_b).status_code == 201
        assert client.post(f"/api/institution/units/{dept_a_id}/classes", json={"name": "A-fail"}, headers=headers_b).status_code == 403

        # Public Admin registration remains strictly forbidden (422)
        assert (
            client.post(
                "/api/auth/register",
                json={
                    "email": f"pub_{uuid.uuid4().hex[:6]}@ait.edu",
                    "full_name": "Public Hacker",
                    "password": "Password123!",
                    "role": "admin",
                },
            ).status_code
            == 422
        )

        # Verify original bootstrap admin still intact
        assert boot_admin_id > 0


class TestTeacherAcademicWorkflowEndToEnd:
    """Milestone 2: Full teacher academic workflow under ClassSubjectTeacher ownership."""

    def test_teacher_workflow_assignments_resources_grading_and_reassignment(self, client, db_engine):
        h = _seed_hierarchy(db_engine)
        dept_id = h["dept_a1_id"]

        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="wf_adm")
        t1_id, t1_headers, _ = _create_user(db_engine, role="teacher", prefix="wf_t1")
        t2_id, t2_headers, _ = _create_user(db_engine, role="teacher", prefix="wf_t2")
        t3_id, t3_headers, _ = _create_user(db_engine, role="teacher", prefix="wf_t3")
        s1_id, s1_headers, _ = _create_user(db_engine, role="student", prefix="wf_s1")
        s2_id, s2_headers, _ = _create_user(db_engine, role="student", prefix="wf_s2")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=dept_id))
            session.commit()

        # 1. Admin creates institutional Semester (teacher_id=None), Class (teacher_id=None), Subjects
        sem_res = client.post(
            f"/api/institution/units/{dept_id}/semesters",
            json={
                "name": "Fall 2026",
                "academic_year": "2026-27",
                "start_date": "2026-08-01",
                "end_date": "2026-12-20",
            },
            headers=admin_headers,
        )
        assert sem_res.status_code == 201
        sem_id = sem_res.json()["id"]
        assert sem_res.json()["teacher_id"] is None

        cls_res = client.post(
            f"/api/institution/units/{dept_id}/classes",
            json={"name": "CSE-401", "semester_id": sem_id},
            headers=admin_headers,
        )
        assert cls_res.status_code == 201
        cls_id = cls_res.json()["id"]
        join_code = cls_res.json()["join_code"]
        assert cls_res.json()["teacher_id"] is None

        algo_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Algorithms"},
            headers=admin_headers,
        ).json()["id"]
        net_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Networks"},
            headers=admin_headers,
        ).json()["id"]
        elec_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Elective"},
            headers=admin_headers,
        ).json()["id"]

        # Assign Algorithms -> T1, Networks -> T2; Elective stays unassigned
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
                f"/api/institution/classes/{cls_id}/subjects/{net_id}/teacher",
                json={"teacher_id": t2_id},
                headers=admin_headers,
            ).status_code
            == 200
        )

        # Student S1 enrolls in CSE-401 (S2 stays unenrolled)
        assert client.post("/api/classes/join", json={"join_code": join_code}, headers=s1_headers).status_code == 200

        # 2. Class & Subject visibility for teachers
        t1_classes = client.get("/api/classes", headers=t1_headers)
        assert t1_classes.status_code == 200
        assert [c["id"] for c in t1_classes.json()] == [cls_id]
        assert client.get(f"/api/classes/{cls_id}", headers=t1_headers).status_code == 200
        assert [s["name"] for s in client.get(f"/api/classes/{cls_id}/subjects", headers=t1_headers).json()] == ["Algorithms"]
        assert [s["name"] for s in client.get(f"/api/classes/{cls_id}/subjects", headers=t2_headers).json()] == ["Networks"]
        assert client.get(f"/api/classes/{cls_id}/subjects", headers=t3_headers).status_code == 403

        # 3. Teacher creates assignments ONLY under assigned (Class, Subject)
        due_iso = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()

        # T1 creates JSON assignment in Algorithms (unit=1) within institutional semester -> 201
        asgn1_res = client.post(
            "/api/assignments",
            json={
                "title": "Asymptotic Analysis",
                "subject": "Algorithms",
                "subject_id": algo_id,
                "class_id": cls_id,
                "semester_id": sem_id,
                "due_date": due_iso,
                "description": "Solve recurrence relations.",
                "unit": 1,
                "max_marks": 50.0,
            },
            headers=t1_headers,
        )
        assert asgn1_res.status_code == 201, asgn1_res.text
        asgn1_id = asgn1_res.json()["id"]
        assert asgn1_res.json()["subject_id"] == algo_id
        assert asgn1_res.json()["semester_id"] == sem_id

        # T1 creates multipart assignment with Question PDF in Algorithms (unit=2) -> 201
        asgn2_res = client.post(
            "/api/assignments",
            data={
                "title": "Graph Algorithms Lab",
                "subject": "Algorithms",
                "subject_id": str(algo_id),
                "class_id": str(cls_id),
                "semester_id": str(sem_id),
                "due_date": due_iso,
                "description": "Implement Dijkstra and Bellman-Ford.",
                "unit": "2",
                "max_marks": "100",
                "status": "active",
            },
            files={"file": ("algo_questions.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=t1_headers,
        )
        assert asgn2_res.status_code == 201, asgn2_res.text
        asgn2_id = asgn2_res.json()["id"]

        # T2 creates assignment in Networks (unit=1) -> 201 (for isolation verification)
        t2_asgn_res = client.post(
            "/api/assignments",
            json={
                "title": "TCP Congestion Control",
                "subject": "Networks",
                "subject_id": net_id,
                "class_id": cls_id,
                "semester_id": sem_id,
                "due_date": due_iso,
                "description": "Analyze AIMD.",
                "unit": 1,
                "max_marks": 100.0,
            },
            headers=t2_headers,
        )
        assert t2_asgn_res.status_code == 201
        t2_asgn_id = t2_asgn_res.json()["id"]

        # Unauthorized assignment creation blocked (T1 -> Networks: 403, T1 -> Elective: 403, T3 -> Algorithms: 403)
        assert (
            client.post(
                "/api/assignments",
                json={
                    "title": "Hack Networks",
                    "subject": "Networks",
                    "subject_id": net_id,
                    "class_id": cls_id,
                    "due_date": due_iso,
                    "description": "Should fail",
                    "unit": 2,
                },
                headers=t1_headers,
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/assignments",
                json={
                    "title": "Hack Elective",
                    "subject": "Elective",
                    "subject_id": elec_id,
                    "class_id": cls_id,
                    "due_date": due_iso,
                    "description": "Should fail",
                    "unit": 1,
                },
                headers=t1_headers,
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/assignments",
                data={
                    "title": "T3 Unauthorized PDF",
                    "subject": "Algorithms",
                    "subject_id": str(algo_id),
                    "class_id": str(cls_id),
                    "due_date": due_iso,
                    "description": "Nope",
                    "unit": "3",
                },
                files={"file": ("hack.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
                headers=t3_headers,
            ).status_code
            == 403
        )

        # Institutional class MUST reject unknown subject names without auto-creating Subject rows
        inv_res = client.post(
            "/api/assignments",
            json={
                "title": "Invented",
                "subject": "Blockchain Magic",
                "class_id": cls_id,
                "due_date": due_iso,
                "description": "Should reject",
                "unit": 1,
            },
            headers=t1_headers,
        )
        assert inv_res.status_code == 422
        with Session(db_engine) as session:
            assert (
                session.query(Subject)
                .filter(Subject.class_id == cls_id, Subject.name == "Blockchain Magic")
                .first()
                is None
            )

        # T1 cannot move existing assignment to Networks (403) or detach class_id (403)
        assert (
            client.put(
                f"/api/assignments/{asgn1_id}",
                json={"subject": "Networks", "subject_id": net_id},
                headers=t1_headers,
            ).status_code
            == 403
        )
        assert (
            client.put(
                f"/api/assignments/{asgn1_id}",
                json={"class_id": None},
                headers=t1_headers,
            ).status_code
            == 403
        )

        # 4. Teacher Dashboard shows strictly assigned (Class, Subject) pairs & own assignment counts
        t1_dash = client.get("/api/dashboard", headers=t1_headers)
        assert t1_dash.status_code == 200
        t1_dash_json = t1_dash.json()
        assert len(t1_dash_json["assigned_class_subjects"]) == 1
        pair = t1_dash_json["assigned_class_subjects"][0]
        assert pair["class_id"] == cls_id
        assert pair["subject_id"] == algo_id
        assert pair["subject_name"] == "Algorithms"
        assert pair["assignment_count"] == 2
        assert t1_dash_json["metrics"]["total_assignments"] == 2
        assert t1_dash_json["my_classes"][0]["assignment_count"] == 2

        # 5. Teacher attaches & manages course resources scoped to assigned (Class, Subject)
        res_file = client.post(
            f"/api/classes/{cls_id}/resources",
            data={
                "title": "Algorithm Lecture Slides",
                "category": "Notes",
                "subject_id": str(algo_id),
            },
            files={"file": ("slides.pdf", io.BytesIO(RESOURCE_PDF_BYTES), "application/pdf")},
            headers=t1_headers,
        )
        assert res_file.status_code == 201, res_file.text
        algo_res_id = res_file.json()["id"]

        res_link = client.post(
            f"/api/classes/{cls_id}/resources",
            json={
                "title": "Algo Reference",
                "subject_id": algo_id,
                "external_url": "https://example.com/algo",
            },
            headers=t1_headers,
        )
        assert res_link.status_code == 201

        # Institutional resource without subject_id -> 422; under T2's Networks -> 403
        assert (
            client.post(
                f"/api/classes/{cls_id}/resources",
                json={"title": "Missing Subject", "external_url": "https://example.com/x"},
                headers=t1_headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/api/classes/{cls_id}/resources",
                json={"title": "Cross Subject", "subject_id": net_id, "external_url": "https://example.com/x"},
                headers=t1_headers,
            ).status_code
            == 403
        )

        # T2 attaches a Networks resource; teachers only see their own subject resources
        t2_res = client.post(
            f"/api/classes/{cls_id}/resources",
            json={"title": "RFC 5681", "subject_id": net_id, "external_url": "https://example.com/rfc"},
            headers=t2_headers,
        )
        assert t2_res.status_code == 201
        net_res_id = t2_res.json()["id"]

        t1_res_list = client.get(f"/api/classes/{cls_id}/resources", headers=t1_headers).json()
        assert {r["id"] for r in t1_res_list} == {algo_res_id, res_link.json()["id"]}
        assert client.get(f"/api/classes/{cls_id}/resources?subject_id={net_id}", headers=t1_headers).status_code == 403
        assert client.get(f"/api/resources/{algo_res_id}/download", headers=t2_headers).status_code == 403
        assert client.delete(f"/api/resources/{algo_res_id}", headers=t2_headers).status_code == 403

        # Student enrollment enforcement on Question PDF + Resources
        q_dl_s1 = client.get(f"/api/assignments/{asgn2_id}/download", headers=s1_headers)
        assert q_dl_s1.status_code == 200
        assert q_dl_s1.content == PDF_BYTES
        assert client.get(f"/api/assignments/{asgn2_id}/download", headers=s2_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}/download", headers=t2_headers).status_code == 403

        r_dl_s1 = client.get(f"/api/resources/{algo_res_id}/download", headers=s1_headers)
        assert r_dl_s1.status_code == 200
        assert r_dl_s1.content == RESOURCE_PDF_BYTES
        assert client.get(f"/api/resources/{algo_res_id}/download", headers=s2_headers).status_code == 403

        # 6. Student submits answer PDF; Teacher evaluates, releases grades & finalizes subject
        sub_s1 = client.post(
            f"/api/assignments/{asgn2_id}/submissions",
            files={"file": ("answer.pdf", io.BytesIO(STUDENT_PDF_BYTES), "application/pdf")},
            headers=s1_headers,
        )
        assert sub_s1.status_code == 201, sub_s1.text
        sub_id = sub_s1.json()["id"]

        # Unenrolled student S2 cannot submit (403)
        assert (
            client.post(
                f"/api/assignments/{asgn2_id}/submissions",
                files={"file": ("hack.pdf", io.BytesIO(STUDENT_PDF_BYTES), "application/pdf")},
                headers=s2_headers,
            ).status_code
            == 403
        )

        # T1 views submissions & grades; T2 (Networks teacher in same class) gets 403
        assert [s["id"] for s in client.get(f"/api/assignments/{asgn2_id}/submissions", headers=t1_headers).json()] == [sub_id]
        assert client.get(f"/api/assignments/{asgn2_id}/submissions", headers=t2_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}/submissions/{sub_id}/download", headers=t2_headers).status_code == 403

        grade_res = client.put(
            f"/api/assignments/{asgn2_id}/submissions/{sub_id}/grade",
            json={"grade": 91.5, "feedback": "Solid proof and clean code."},
            headers=t1_headers,
        )
        assert grade_res.status_code == 200

        assert (
            client.put(
                f"/api/assignments/{asgn2_id}/submissions/{sub_id}/grade",
                json={"grade": 10.0, "feedback": "Unauthorized"},
                headers=t2_headers,
            ).status_code
            == 403
        )

        rel_res = client.post(
            f"/api/assignments/{asgn2_id}/submissions/{sub_id}/release",
            headers=t1_headers,
        )
        assert rel_res.status_code == 200
        assert rel_res.json()["status"] == "released"

        # Finalize Algorithms -> succeeds for T1, 403 for T2
        assert (
            client.post(
                f"/api/classes/{cls_id}/subjects/Algorithms/finalize",
                json={"required_units": [2]},
                headers=t2_headers,
            ).status_code
            == 403
        )
        fin_res = client.post(
            f"/api/classes/{cls_id}/subjects/Algorithms/finalize",
            json={"required_units": [2]},
            headers=t1_headers,
        )
        assert fin_res.status_code == 200
        assert fin_res.json()[0]["total_score"] == 91.5

        # Student sees released grade and finalized result
        s1_sub = client.get(f"/api/submissions/{sub_id}", headers=s1_headers)
        assert s1_sub.status_code == 200
        assert s1_sub.json()["grade"] == 91.5
        assert client.get(f"/api/classes/{cls_id}/subjects/Algorithms/finalized", headers=s1_headers).status_code == 200

        # 7. Admin reassigns Algorithms from T1 -> T3: immediate revocation for T1, full transfer to T3
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{algo_id}/teacher",
                json={"teacher_id": t3_id},
                headers=admin_headers,
            ).status_code
            == 200
        )

        # T1 immediately revoked across all academic endpoints (even though created_by_id == T1 / uploaded_by_id == T1)
        assert client.get("/api/assignments", headers=t1_headers).json() == []
        assert client.get(f"/api/assignments?semester_id={sem_id}", headers=t1_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}", headers=t1_headers).status_code == 403
        assert client.put(f"/api/assignments/{asgn2_id}", json={"title": "Stale Edit"}, headers=t1_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}/download", headers=t1_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}/submissions", headers=t1_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}/submissions/{sub_id}/download", headers=t1_headers).status_code == 403
        assert client.put(
            f"/api/assignments/{asgn2_id}/submissions/{sub_id}/grade",
            json={"grade": 50.0},
            headers=t1_headers,
        ).status_code == 403
        assert client.post(
            f"/api/submissions/{sub_id}/grade-v2",
            json={"score": 50.0, "max_marks": 100.0},
            headers=t1_headers,
        ).status_code == 403
        assert client.get(f"/api/classes/{cls_id}/resources", headers=t1_headers).status_code == 403
        assert client.get(f"/api/resources/{algo_res_id}/download", headers=t1_headers).status_code == 403
        assert client.delete(f"/api/resources/{algo_res_id}", headers=t1_headers).status_code == 403
        assert client.get(f"/api/classes/{cls_id}/subjects/Algorithms/finalized", headers=t1_headers).status_code == 403

        t1_dash_after = client.get("/api/dashboard", headers=t1_headers).json()
        assert t1_dash_after["assigned_class_subjects"] == []
        assert t1_dash_after["metrics"]["total_assignments"] == 0

        # T3 immediately gains full ownership of Algorithms assignments, submissions, grading, and resources
        assert {a["id"] for a in client.get("/api/assignments", headers=t3_headers).json()} == {asgn1_id, asgn2_id}
        assert [a["id"] for a in client.get(f"/api/assignments?semester_id={sem_id}", headers=t3_headers).json()]
        t3_dash = client.get("/api/dashboard", headers=t3_headers).json()
        assert len(t3_dash["assigned_class_subjects"]) == 1
        assert t3_dash["assigned_class_subjects"][0]["subject_id"] == algo_id
        assert client.get(f"/api/assignments/{asgn2_id}/download", headers=t3_headers).status_code == 200
        assert [s["id"] for s in client.get(f"/api/assignments/{asgn2_id}/submissions", headers=t3_headers).json()] == [sub_id]
        assert client.post(
            f"/api/submissions/{sub_id}/grade-v2",
            json={"score": 95.0, "max_marks": 100.0, "feedback": "Verified by new owner", "is_draft": False},
            headers=t3_headers,
        ).status_code == 200
        assert client.get(f"/api/resources/{algo_res_id}/download", headers=t3_headers).status_code == 200
        assert client.get(f"/api/classes/{cls_id}/subjects/Algorithms/finalized", headers=t3_headers).status_code == 200

        # T3 cannot access Networks (T2's assignment/resource)
        assert client.get(f"/api/assignments/{t2_asgn_id}", headers=t3_headers).status_code == 403
        assert client.get(f"/api/classes/{cls_id}/resources?subject_id={net_id}", headers=t3_headers).status_code == 403
        assert net_res_id not in {
            r["id"] for r in client.get(f"/api/classes/{cls_id}/resources", headers=t3_headers).json()
        }

        # 8. Legacy V1 class-mutation / bypass endpoints remain strictly forbidden for institutional teachers
        assert client.put(f"/api/classes/{cls_id}", json={"name": "Hijack"}, headers=t2_headers).status_code == 403
        assert client.delete(f"/api/classes/{cls_id}", headers=t2_headers).status_code == 403
        assert client.post(f"/api/classes/{cls_id}/subjects", json={"name": "Rogue Sub"}, headers=t2_headers).status_code == 403
        assert client.put(f"/api/classes/{cls_id}/policy", json={"require_physical_sign": False}, headers=t2_headers).status_code == 403
        # Assigned CST teacher (t2 -> Networks) gets subject-scoped gradebook & quick-sign, while unassigned (t1) gets 403
        t2_csv = client.get(f"/api/classes/{cls_id}/gradebook/export", headers=t2_headers)
        assert t2_csv.status_code == 200
        assert "TCP Congestion Control" in t2_csv.text
        assert "Graph Algorithms Lab" not in t2_csv.text
        assert client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=t2_headers).status_code == 200
        assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=t1_headers).status_code == 403
        assert client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=t1_headers).status_code == 403

        # 9. Admin unassigns T3 -> Algorithms: NEITHER T1 (created_by_id) NOR T3 retains access (fail-closed)
        assert (
            client.delete(
                f"/api/institution/classes/{cls_id}/subjects/{algo_id}/teacher",
                headers=admin_headers,
            ).status_code
            == 204
        )
        assert client.get(f"/api/assignments/{asgn2_id}", headers=t1_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}", headers=t3_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn2_id}/submissions", headers=t3_headers).status_code == 403
        assert client.get(f"/api/classes/{cls_id}/resources", headers=t3_headers).status_code == 403
        assert client.get("/api/assignments", headers=t3_headers).json() == []


class TestMilestone2FinalEndToEndVerification:
    """Final targeted end-to-end verification of Sections A, B, and C."""

    def test_a_institutional_student_workflow_and_peer_isolation(self, client, db_engine):
        h = _seed_hierarchy(db_engine)
        dept_id = h["dept_a1_id"]

        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="fin_a_adm")
        t_a_id, t_a_headers, _ = _create_user(db_engine, role="teacher", prefix="fin_a_ta")
        s1_id, s1_headers, _ = _create_user(db_engine, role="student", prefix="fin_a_s1")
        s2_id, s2_headers, _ = _create_user(db_engine, role="student", prefix="fin_a_s2")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=dept_id))
            session.commit()

        sem_res = client.post(
            f"/api/institution/units/{dept_id}/semesters",
            json={
                "name": "Spring 2027",
                "academic_year": "2026-27",
                "start_date": "2027-01-10",
                "end_date": "2027-05-15",
            },
            headers=admin_headers,
        )
        assert sem_res.status_code == 201
        sem_id = sem_res.json()["id"]

        cls_res = client.post(
            f"/api/institution/units/{dept_id}/classes",
            json={"name": "CSE-501", "semester_id": sem_id},
            headers=admin_headers,
        )
        assert cls_res.status_code == 201
        cls_id = cls_res.json()["id"]
        join_code = cls_res.json()["join_code"]

        os_sub_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Operating Systems"},
            headers=admin_headers,
        ).json()["id"]

        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{os_sub_id}/teacher",
                json={"teacher_id": t_a_id},
                headers=admin_headers,
            ).status_code
            == 200
        )

        # Enroll Student 1 and peer Student 2 in the same institutional class
        assert client.post("/api/classes/join", json={"join_code": join_code}, headers=s1_headers).status_code == 200
        assert client.post("/api/classes/join", json={"join_code": join_code}, headers=s2_headers).status_code == 200

        due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

        # Assigned Teacher A creates active assignment with Question PDF (unit=1) + draft assignment (unit=2)
        asgn_res = client.post(
            "/api/assignments",
            data={
                "title": "Virtual Memory Lab",
                "subject": "Operating Systems",
                "subject_id": str(os_sub_id),
                "class_id": str(cls_id),
                "semester_id": str(sem_id),
                "due_date": due_iso,
                "description": "Implement page replacement.",
                "unit": "1",
                "max_marks": "100",
                "status": "active",
            },
            files={"file": ("os_lab.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=t_a_headers,
        )
        assert asgn_res.status_code == 201, asgn_res.text
        asgn_id = asgn_res.json()["id"]

        draft_res = client.post(
            "/api/assignments",
            json={
                "title": "Draft Kernel Lab",
                "subject": "Operating Systems",
                "subject_id": os_sub_id,
                "class_id": cls_id,
                "semester_id": sem_id,
                "due_date": due_iso,
                "description": "Not published yet.",
                "unit": 2,
                "max_marks": 100.0,
                "status": "draft",
            },
            headers=t_a_headers,
        )
        assert draft_res.status_code == 201
        draft_id = draft_res.json()["id"]

        # A.1 Student lists & views active assignment (draft hidden; dashboard handles teacher_id=None cleanly)
        s1_list = client.get("/api/assignments", headers=s1_headers)
        assert s1_list.status_code == 200
        assert [a["id"] for a in s1_list.json()] == [asgn_id]
        assert draft_id not in [a["id"] for a in s1_list.json()]

        assert client.get(f"/api/assignments/{asgn_id}", headers=s1_headers).status_code == 200
        assert client.get(f"/api/assignments/{draft_id}", headers=s1_headers).status_code == 403
        q_dl = client.get(f"/api/assignments/{asgn_id}/download", headers=s1_headers)
        assert q_dl.status_code == 200
        assert q_dl.content == PDF_BYTES

        s1_dash = client.get("/api/dashboard", headers=s1_headers)
        assert s1_dash.status_code == 200
        assert s1_dash.json()["metrics"]["total_assignments"] == 1
        assert [c["id"] for c in s1_dash.json()["my_classes"]] == [cls_id]

        # A.2 Student 1 submits required file
        sub_res = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("vm_solution.pdf", io.BytesIO(STUDENT_PDF_BYTES), "application/pdf")},
            headers=s1_headers,
        )
        assert sub_res.status_code == 201, sub_res.text
        sub_id = sub_res.json()["id"]

        versions_s1 = client.get(f"/api/submissions/{sub_id}/versions", headers=s1_headers)
        assert versions_s1.status_code == 200
        assert len(versions_s1.json()) == 1
        ver_id = versions_s1.json()[0]["id"]

        assert sub_id in [s["id"] for s in client.get("/api/submissions", headers=s1_headers).json()]
        s1_sub_dl = client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=s1_headers)
        assert s1_sub_dl.status_code == 200
        assert s1_sub_dl.content == STUDENT_PDF_BYTES

        # C: Enrolled peer Student 2 in SAME class cannot access Student 1's submission or versions
        assert client.get("/api/submissions", headers=s2_headers).json() == []
        assert client.get(f"/api/submissions/{sub_id}", headers=s2_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=s2_headers).status_code == 403
        assert client.get(f"/api/submissions/{sub_id}/versions", headers=s2_headers).status_code == 403
        assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=s2_headers).status_code == 403

        # A.3 Assigned Teacher A views submission, versions, and files
        assert [s["id"] for s in client.get(f"/api/assignments/{asgn_id}/submissions", headers=t_a_headers).json()] == [sub_id]
        assert sub_id in [s["id"] for s in client.get("/api/submissions", headers=t_a_headers).json()]
        assert client.get(f"/api/submissions/{sub_id}", headers=t_a_headers).status_code == 200
        assert client.get(f"/api/submissions/{sub_id}/versions", headers=t_a_headers).status_code == 200
        t_dl = client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=t_a_headers)
        assert t_dl.status_code == 200 and t_dl.content == STUDENT_PDF_BYTES
        t_v_dl = client.get(f"/api/submissions/versions/{ver_id}/download", headers=t_a_headers)
        assert t_v_dl.status_code == 200 and t_v_dl.content == STUDENT_PDF_BYTES

        # A.4 Assigned Teacher A evaluates (draft grade stays hidden from Student 1 until released)
        eval_res = client.put(
            f"/api/assignments/{asgn_id}/submissions/{sub_id}/grade",
            json={"grade": 87.5, "feedback": "Well structured."},
            headers=t_a_headers,
        )
        assert eval_res.status_code == 200
        pre_rel = client.get(f"/api/submissions/{sub_id}", headers=s1_headers)
        assert pre_rel.status_code == 200
        assert pre_rel.json()["status"] == "submitted"
        assert pre_rel.json()["grade"] is None

        # A.5 & A.6 Teacher releases result & Student 1 views released result
        rel_res = client.post(
            f"/api/assignments/{asgn_id}/submissions/{sub_id}/release",
            headers=t_a_headers,
        )
        assert rel_res.status_code == 200
        assert rel_res.json()["status"] == "released"

        post_rel = client.get(f"/api/submissions/{sub_id}", headers=s1_headers)
        assert post_rel.status_code == 200
        assert post_rel.json()["status"] == "released"
        assert post_rel.json()["grade"] == 87.5
        assert post_rel.json()["feedback"] == "Well structured."

        s1_dash_after = client.get("/api/dashboard", headers=s1_headers)
        assert s1_dash_after.status_code == 200
        assert s1_dash_after.json()["metrics"]["released"] == 1

    def test_b_reassignment_security_and_student_record_continuity(self, client, db_engine):
        h = _seed_hierarchy(db_engine)
        dept_id = h["dept_a1_id"]

        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="fin_b_adm")
        t_a_id, t_a_headers, _ = _create_user(db_engine, role="teacher", prefix="fin_b_ta")
        t_b_id, t_b_headers, _ = _create_user(db_engine, role="teacher", prefix="fin_b_tb")
        s1_id, s1_headers, _ = _create_user(db_engine, role="student", prefix="fin_b_s1")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=dept_id))
            session.commit()

        cls_res = client.post(
            f"/api/institution/units/{dept_id}/classes",
            json={"name": "CSE-502"},
            headers=admin_headers,
        )
        assert cls_res.status_code == 201
        cls_id = cls_res.json()["id"]
        join_code = cls_res.json()["join_code"]

        db_sub_id = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Databases"},
            headers=admin_headers,
        ).json()["id"]

        # B.1 Assign Teacher A
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{db_sub_id}/teacher",
                json={"teacher_id": t_a_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        assert client.post("/api/classes/join", json={"join_code": join_code}, headers=s1_headers).status_code == 200

        # B.2 Teacher A creates assignment + resource; Student 1 submits; Teacher A grades & releases
        due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        asgn_res = client.post(
            "/api/assignments",
            data={
                "title": "B-Tree Indexing",
                "subject": "Databases",
                "subject_id": str(db_sub_id),
                "class_id": str(cls_id),
                "due_date": due_iso,
                "description": "Design B+ tree index.",
                "unit": "1",
                "max_marks": "100",
                "status": "active",
            },
            files={"file": ("db_q.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=t_a_headers,
        )
        assert asgn_res.status_code == 201
        asgn_id = asgn_res.json()["id"]

        res_create = client.post(
            f"/api/classes/{cls_id}/resources",
            data={
                "title": "Indexing Notes",
                "category": "Notes",
                "subject_id": str(db_sub_id),
            },
            files={"file": ("db_notes.pdf", io.BytesIO(RESOURCE_PDF_BYTES), "application/pdf")},
            headers=t_a_headers,
        )
        assert res_create.status_code == 201
        res_id = res_create.json()["id"]

        sub_res = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("btree.pdf", io.BytesIO(STUDENT_PDF_BYTES), "application/pdf")},
            headers=s1_headers,
        )
        assert sub_res.status_code == 201
        sub_id = sub_res.json()["id"]
        ver_id = client.get(f"/api/submissions/{sub_id}/versions", headers=s1_headers).json()[0]["id"]

        assert (
            client.put(
                f"/api/assignments/{asgn_id}/submissions/{sub_id}/grade",
                json={"grade": 82.0, "feedback": "Good effort"},
                headers=t_a_headers,
            ).status_code
            == 200
        )
        assert client.post(f"/api/assignments/{asgn_id}/submissions/{sub_id}/release", headers=t_a_headers).status_code == 200

        # B.3 Reassign subject from Teacher A -> Teacher B
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{db_sub_id}/teacher",
                json={"teacher_id": t_b_id},
                headers=admin_headers,
            ).status_code
            == 200
        )

        # B.4 Verify Teacher A loses access across all management, submission, download, grading, release & resource paths
        assert client.get("/api/assignments", headers=t_a_headers).json() == []
        assert client.get(f"/api/assignments/{asgn_id}", headers=t_a_headers).status_code == 403
        assert client.put(f"/api/assignments/{asgn_id}", json={"title": "Stale Edit"}, headers=t_a_headers).status_code == 403
        assert client.delete(f"/api/assignments/{asgn_id}", headers=t_a_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn_id}/download", headers=t_a_headers).status_code == 403
        assert (
            client.post(
                "/api/assignments",
                json={
                    "title": "Stale New",
                    "subject": "Databases",
                    "subject_id": db_sub_id,
                    "class_id": cls_id,
                    "due_date": due_iso,
                    "description": "Denied",
                    "unit": 2,
                },
                headers=t_a_headers,
            ).status_code
            == 403
        )

        assert client.get(f"/api/assignments/{asgn_id}/submissions", headers=t_a_headers).status_code == 403
        assert client.get("/api/submissions", headers=t_a_headers).json() == []
        assert client.get(f"/api/submissions/{sub_id}", headers=t_a_headers).status_code == 403
        assert client.get(f"/api/submissions/{sub_id}/versions", headers=t_a_headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=t_a_headers).status_code == 403
        assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=t_a_headers).status_code == 403

        assert (
            client.put(
                f"/api/assignments/{asgn_id}/submissions/{sub_id}/grade",
                json={"grade": 40.0},
                headers=t_a_headers,
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/submissions/{sub_id}/grade-v2",
                json={"score": 40.0, "max_marks": 100.0},
                headers=t_a_headers,
            ).status_code
            == 403
        )
        assert client.post(f"/api/assignments/{asgn_id}/submissions/{sub_id}/release", headers=t_a_headers).status_code == 403
        assert client.post(f"/api/assignments/{asgn_id}/release-grades", headers=t_a_headers).status_code == 403
        assert client.post(f"/api/assignments/{asgn_id}/release-grades-v2", headers=t_a_headers).status_code == 403
        assert (
            client.post(
                f"/api/classes/{cls_id}/subjects/Databases/finalize",
                json={"required_units": [1]},
                headers=t_a_headers,
            ).status_code
            == 403
        )

        assert client.get(f"/api/classes/{cls_id}/resources", headers=t_a_headers).status_code == 403
        assert (
            client.post(
                f"/api/classes/{cls_id}/resources",
                json={"title": "Blocked", "subject_id": db_sub_id, "external_url": "https://example.com/nope"},
                headers=t_a_headers,
            ).status_code
            == 403
        )
        assert client.get(f"/api/resources/{res_id}/download", headers=t_a_headers).status_code == 403
        assert client.delete(f"/api/resources/{res_id}", headers=t_a_headers).status_code == 403

        # B.5 Verify Teacher B receives full ownership access
        assert [a["id"] for a in client.get("/api/assignments", headers=t_b_headers).json()] == [asgn_id]
        assert client.get(f"/api/assignments/{asgn_id}", headers=t_b_headers).status_code == 200
        assert client.put(f"/api/assignments/{asgn_id}", json={"title": "B+ Tree Indexing (Updated)"}, headers=t_b_headers).status_code == 200
        tb_q_dl = client.get(f"/api/assignments/{asgn_id}/download", headers=t_b_headers)
        assert tb_q_dl.status_code == 200 and tb_q_dl.content == PDF_BYTES

        assert [s["id"] for s in client.get(f"/api/assignments/{asgn_id}/submissions", headers=t_b_headers).json()] == [sub_id]
        assert client.get(f"/api/submissions/{sub_id}", headers=t_b_headers).status_code == 200
        assert client.get(f"/api/submissions/{sub_id}/versions", headers=t_b_headers).status_code == 200
        tb_sub_dl = client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=t_b_headers)
        assert tb_sub_dl.status_code == 200 and tb_sub_dl.content == STUDENT_PDF_BYTES
        tb_ver_dl = client.get(f"/api/submissions/versions/{ver_id}/download", headers=t_b_headers)
        assert tb_ver_dl.status_code == 200 and tb_ver_dl.content == STUDENT_PDF_BYTES

        assert (
            client.post(
                f"/api/submissions/{sub_id}/grade-v2",
                json={"score": 90.0, "max_marks": 100.0, "feedback": "Reviewed by Teacher B", "is_draft": True},
                headers=t_b_headers,
            ).status_code
            == 200
        )
        assert client.post(f"/api/assignments/{asgn_id}/release-grades-v2", headers=t_b_headers).status_code == 200
        assert (
            client.post(
                f"/api/classes/{cls_id}/subjects/Databases/finalize",
                json={"required_units": [1]},
                headers=t_b_headers,
            ).status_code
            == 200
        )

        assert [r["id"] for r in client.get(f"/api/classes/{cls_id}/resources", headers=t_b_headers).json()] == [res_id]
        tb_res_dl = client.get(f"/api/resources/{res_id}/download", headers=t_b_headers)
        assert tb_res_dl.status_code == 200 and tb_res_dl.content == RESOURCE_PDF_BYTES
        assert (
            client.post(
                f"/api/classes/{cls_id}/resources",
                json={"title": "B+ Tree Cheat Sheet", "subject_id": db_sub_id, "external_url": "https://example.com/btree"},
                headers=t_b_headers,
            ).status_code
            == 201
        )

        # B.6 Verify Student 1 retains full access to own academic records after reassignment
        assert asgn_id in [a["id"] for a in client.get("/api/assignments", headers=s1_headers).json()]
        assert client.get(f"/api/assignments/{asgn_id}", headers=s1_headers).status_code == 200
        s1_q_dl = client.get(f"/api/assignments/{asgn_id}/download", headers=s1_headers)
        assert s1_q_dl.status_code == 200 and s1_q_dl.content == PDF_BYTES
        s1_sub_view = client.get(f"/api/submissions/{sub_id}", headers=s1_headers)
        assert s1_sub_view.status_code == 200
        assert s1_sub_view.json()["status"] == "released"
        assert s1_sub_view.json()["grade"] == 90.0
        s1_sub_dl = client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=s1_headers)
        assert s1_sub_dl.status_code == 200 and s1_sub_dl.content == STUDENT_PDF_BYTES
        s1_ver_dl = client.get(f"/api/submissions/versions/{ver_id}/download", headers=s1_headers)
        assert s1_ver_dl.status_code == 200 and s1_ver_dl.content == STUDENT_PDF_BYTES
        s1_res_dl = client.get(f"/api/resources/{res_id}/download", headers=s1_headers)
        assert s1_res_dl.status_code == 200 and s1_res_dl.content == RESOURCE_PDF_BYTES
        assert client.get(f"/api/classes/{cls_id}/subjects/Databases/finalized", headers=s1_headers).status_code == 200

        # C: Unassigned institutional subject fails closed for creator (Teacher A) & former owner (Teacher B),
        # while Student 1 still retains access to their own submission & finalized results.
        assert (
            client.delete(
                f"/api/institution/classes/{cls_id}/subjects/{db_sub_id}/teacher",
                headers=admin_headers,
            ).status_code
            == 204
        )
        for blocked_headers in (t_a_headers, t_b_headers):
            assert client.get(f"/api/assignments/{asgn_id}", headers=blocked_headers).status_code == 403
            assert client.get(f"/api/submissions/{sub_id}", headers=blocked_headers).status_code == 403
            assert client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=blocked_headers).status_code == 403
            assert client.get(f"/api/resources/{res_id}/download", headers=blocked_headers).status_code == 403

        assert client.get(f"/api/submissions/{sub_id}", headers=s1_headers).status_code == 200
        assert client.get(f"/api/assignments/{asgn_id}/submissions/{sub_id}/download", headers=s1_headers).status_code == 200
        assert client.get(f"/api/classes/{cls_id}/subjects/Databases/finalized", headers=s1_headers).status_code == 200
