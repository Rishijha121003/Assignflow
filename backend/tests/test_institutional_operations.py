import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment, Subject
from app.models.institution import (
    AcademicUnit,
    AdminUnitScope,
    ClassSubjectTeacher,
    Institution,
)
from app.models.semester import Semester
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.models.user import User
from app.services.bootstrap_service import (
    BootstrapAlreadyCompletedError,
    bootstrap_institution_and_admin,
)


PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (M1 Test) >>\nendobj\n%%EOF"


def _create_user(db_engine, *, role: str, is_active: bool = True, prefix: str = "m1") -> tuple[int, dict[str, str], str]:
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


def _seed_school_hierarchy(db_engine) -> dict[str, int]:
    """Seeds singleton Institution + School A (with Dept A1, Dept A2) + School B (with Dept B1)."""
    with Session(db_engine) as session:
        inst = Institution(name="National Institute of Engineering", code="NIE")
        session.add(inst)
        session.flush()

        school_a = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="School of Computing",
            code="SOC",
            unit_type="school",
        )
        school_b = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="School of Mechanical Sciences",
            code="SOMS",
            unit_type="school",
        )
        session.add_all([school_a, school_b])
        session.flush()

        dept_a1 = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school_a.id,
            name="Department of Computer Science",
            code="CSE",
            unit_type="department",
        )
        dept_a2 = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school_a.id,
            name="Department of Data Science",
            code="DSC",
            unit_type="department",
        )
        dept_b1 = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school_b.id,
            name="Department of Robotics",
            code="ROB",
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


class TestSchoolDepartmentHierarchyAndScope:
    """Verify School -> Department hierarchy, DB constraints, and Admin scope inheritance."""

    def test_school_admin_inherits_child_departments_while_dept_admin_stays_isolated(
        self, client, db_engine
    ):
        hierarchy = _seed_school_hierarchy(db_engine)
        school_admin_id, school_admin_headers, _ = _create_user(db_engine, role="admin", prefix="sch_adm")
        dept_admin_id, dept_admin_headers, _ = _create_user(db_engine, role="admin", prefix="dep_adm")

        with Session(db_engine) as session:
            session.add_all(
                [
                    AdminUnitScope(admin_user_id=school_admin_id, academic_unit_id=hierarchy["school_a_id"]),
                    AdminUnitScope(admin_user_id=dept_admin_id, academic_unit_id=hierarchy["dept_a1_id"]),
                ]
            )
            session.commit()

        # School Admin sees School A + Dept A1 + Dept A2 (NOT School B or Dept B1)
        sch_units_res = client.get("/api/institution/units", headers=school_admin_headers)
        assert sch_units_res.status_code == 200
        sch_unit_ids = {u["id"] for u in sch_units_res.json()}
        assert sch_unit_ids == {
            hierarchy["school_a_id"],
            hierarchy["dept_a1_id"],
            hierarchy["dept_a2_id"],
        }

        # Dept A1 Admin sees ONLY Dept A1 (no parent School A, no sibling Dept A2)
        dep_units_res = client.get("/api/institution/units", headers=dept_admin_headers)
        assert dep_units_res.status_code == 200
        assert [u["id"] for u in dep_units_res.json()] == [hierarchy["dept_a1_id"]]

        # School Admin can create a new child Department under School A and rename Dept A2
        new_dept_res = client.post(
            "/api/institution/units",
            json={
                "name": "Department of Cybersecurity",
                "code": "CYB",
                "unit_type": "department",
                "parent_unit_id": hierarchy["school_a_id"],
            },
            headers=school_admin_headers,
        )
        assert new_dept_res.status_code == 201
        assert new_dept_res.json()["parent_unit_id"] == hierarchy["school_a_id"]
        assert new_dept_res.json()["unit_type"] == "department"

        patch_dept = client.patch(
            f"/api/institution/units/{hierarchy['dept_a2_id']}",
            json={"name": "Department of AI & Data Science", "code": "AIDS"},
            headers=school_admin_headers,
        )
        assert patch_dept.status_code == 200
        assert patch_dept.json()["name"] == "Department of AI & Data Science"

        # Top-level unit creation (parent_unit_id=None) fails closed (403)
        assert (
            client.post(
                "/api/institution/units",
                json={"name": "Rogue School", "unit_type": "school"},
                headers=school_admin_headers,
            ).status_code
            == 403
        )
        # School under School rejected (400)
        assert (
            client.post(
                "/api/institution/units",
                json={
                    "name": "Nested School",
                    "unit_type": "school",
                    "parent_unit_id": hierarchy["school_a_id"],
                },
                headers=school_admin_headers,
            ).status_code
            == 400
        )
        # Dept Admin cannot create a child unit under a department (400) or under School A (403)
        assert (
            client.post(
                "/api/institution/units",
                json={
                    "name": "Sub-Dept",
                    "unit_type": "department",
                    "parent_unit_id": hierarchy["dept_a1_id"],
                },
                headers=dept_admin_headers,
            ).status_code
            == 400
        )
        assert (
            client.post(
                "/api/institution/units",
                json={
                    "name": "Unauthorized Dept",
                    "unit_type": "department",
                    "parent_unit_id": hierarchy["school_a_id"],
                },
                headers=dept_admin_headers,
            ).status_code
            == 403
        )
        # Dept A1 Admin cannot manage School A or sibling Dept A2 (403)
        assert (
            client.patch(
                f"/api/institution/units/{hierarchy['dept_a2_id']}",
                json={"name": "Hijack"},
                headers=dept_admin_headers,
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/institution/units/{hierarchy['school_b_id']}",
                json={"name": "Cross School"},
                headers=school_admin_headers,
            ).status_code
            == 403
        )

    def test_academic_unit_not_self_parent_constraint(self, db_engine):
        hierarchy = _seed_school_hierarchy(db_engine)
        with Session(db_engine) as session:
            with pytest.raises(IntegrityError):
                session.execute(
                    text("UPDATE assignflow.academic_units SET parent_unit_id = id WHERE id = :uid"),
                    {"uid": hierarchy["dept_a1_id"]},
                )
                session.commit()
            session.rollback()


class TestTeacherReassignmentAndV1Isolation:
    """Verify full access revocation across list/dashboard/structure/grading and NULL teacher_id safety."""

    def test_reassignment_revokes_all_v1_and_v2_reads_and_writes(self, client, db_engine):
        hierarchy = _seed_school_hierarchy(db_engine)
        dept_id = hierarchy["dept_a1_id"]
        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="re_adm")
        t1_id, t1_headers, _ = _create_user(db_engine, role="teacher", prefix="re_t1")
        t2_id, t2_headers, _ = _create_user(db_engine, role="teacher", prefix="re_t2")
        t_other_id, t_other_headers, _ = _create_user(db_engine, role="teacher", prefix="re_t3")
        stu_id, stu_headers, _ = _create_user(db_engine, role="student", prefix="re_stu")

        with Session(db_engine) as session:
            session.add(AdminUnitScope(admin_user_id=admin_id, academic_unit_id=dept_id))
            session.commit()

        # Admin creates class (teacher_id=NULL) + subjects Math & Physics, assigns T1 -> Math, T_other -> Physics
        cls_res = client.post(
            f"/api/institution/units/{dept_id}/classes",
            json={"name": "CSE-301"},
            headers=admin_headers,
        )
        assert cls_res.status_code == 201
        cls_id = cls_res.json()["id"]
        join_code = cls_res.json()["join_code"]

        math_res = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Discrete Math"},
            headers=admin_headers,
        )
        phys_res = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Applied Physics"},
            headers=admin_headers,
        )
        math_id = math_res.json()["id"]
        phys_id = phys_res.json()["id"]

        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{math_id}/teacher",
                json={"teacher_id": t1_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{phys_id}/teacher",
                json={"teacher_id": t_other_id},
                headers=admin_headers,
            ).status_code
            == 200
        )

        # Student joins the NULL-teacher institutional class via join code (1.0 workflow compatibility!)
        join_res = client.post("/api/classes/join", json={"join_code": join_code}, headers=stu_headers)
        assert join_res.status_code == 200

        with Session(db_engine) as session:
            due = datetime.now(timezone.utc) + timedelta(days=5)
            asgn_m = Assignment(
                title="Discrete Math HW1",
                subject="Discrete Math",
                subject_id=math_id,
                class_id=cls_id,
                due_date=due,
                status="active",
                max_marks=100.0,
                created_by_id=t1_id,
            )
            asgn_p = Assignment(
                title="Physics HW1",
                subject="Applied Physics",
                subject_id=phys_id,
                class_id=cls_id,
                due_date=due,
                status="active",
                max_marks=100.0,
                created_by_id=t_other_id,
            )
            session.add_all([asgn_m, asgn_p])
            session.flush()

            sub_m = Submission(
                assignment_id=asgn_m.id,
                student_id=stu_id,
                file_path="submissions/m1_re_math.pdf",
                file_name="math.pdf",
                file_size=len(PDF_BYTES),
                storage_backend="local",
                status="submitted",
                submission_status="SUBMITTED",
                verification_status="NOT_REQUIRED",
                grading_status="UNGRADED",
            )
            session.add(sub_m)
            session.flush()
            ver = SubmissionVersion(
                submission_id=sub_m.id,
                version_number=1,
                file_path="submissions/m1_re_math.pdf",
                file_name="math.pdf",
                file_size=len(PDF_BYTES),
                storage_backend="local",
            )
            session.add(ver)
            session.flush()
            sub_m.active_version_id = ver.id
            session.commit()

            asgn_m_id = asgn_m.id
            asgn_p_id = asgn_p.id
            sub_m_id = sub_m.id

        # Before reassignment: T1 sees ONLY Math on assignments, structure, submissions, dashboard
        t1_asgns = client.get("/api/assignments", headers=t1_headers)
        assert [a["id"] for a in t1_asgns.json()] == [asgn_m_id]
        t1_cls_asgns = client.get(f"/api/assignments?class_id={cls_id}", headers=t1_headers)
        assert [a["id"] for a in t1_cls_asgns.json()] == [asgn_m_id]
        t1_subs = client.get("/api/submissions", headers=t1_headers)
        assert [s["id"] for s in t1_subs.json()] == [sub_m_id]
        t1_dash = client.get("/api/dashboard", headers=t1_headers)
        assert t1_dash.status_code == 200
        assert t1_dash.json()["metrics"]["total_assignments"] == 1
        assert t1_dash.json()["submissions_overview"]["total"] == 1

        # Reassign Math from T1 -> T2
        reassign_res = client.put(
            f"/api/institution/classes/{cls_id}/subjects/{math_id}/teacher",
            json={"teacher_id": t2_id},
            headers=admin_headers,
        )
        assert reassign_res.status_code == 200

        # T1 is completely revoked across list/dashboard/structure/grade/versions/history even though created_by_id == t1_id
        assert client.get("/api/assignments", headers=t1_headers).json() == []
        assert client.get(f"/api/assignments?class_id={cls_id}", headers=t1_headers).status_code == 403
        assert client.get("/api/assignments/structure/units", headers=t1_headers).json() == []
        assert client.get("/api/submissions", headers=t1_headers).json() == []
        t1_dash_after = client.get("/api/dashboard", headers=t1_headers)
        assert t1_dash_after.json()["metrics"]["total_assignments"] == 0
        assert t1_dash_after.json()["submissions_overview"]["total"] == 0
        assert (
            client.put(
                f"/api/assignments/{asgn_m_id}/submissions/{sub_m_id}/grade",
                json={"grade": 80.0},
                headers=t1_headers,
            ).status_code
            == 403
        )
        assert client.get(f"/api/submissions/{sub_m_id}/versions", headers=t1_headers).status_code == 403
        assert client.get(f"/api/submissions/{sub_m_id}/history", headers=t1_headers).status_code == 403

        # T2 sees ONLY Math (NOT Physics belonging to t_other) on list/dashboard/structure/submissions
        t2_asgns = client.get("/api/assignments", headers=t2_headers)
        assert [a["id"] for a in t2_asgns.json()] == [asgn_m_id]
        t2_cls_asgns = client.get(f"/api/assignments?class_id={cls_id}", headers=t2_headers)
        assert [a["id"] for a in t2_cls_asgns.json()] == [asgn_m_id]
        t2_subs = client.get("/api/submissions", headers=t2_headers)
        assert [s["id"] for s in t2_subs.json()] == [sub_m_id]
        assert t2_subs.json()[0]["assignment_id"] != asgn_p_id
        t2_dash = client.get("/api/dashboard", headers=t2_headers)
        assert t2_dash.json()["metrics"]["total_assignments"] == 1
        assert t2_dash.json()["submissions_overview"]["total"] == 1

        # Legacy V1 class endpoints fail closed (403) for unrelated teacher when Class.teacher_id IS NULL
        _, unrelated_t_headers, _ = _create_user(db_engine, role="teacher", prefix="re_unrel")
        for url in (
            f"/api/classes/{cls_id}",
            f"/api/classes/{cls_id}/students",
            f"/api/classes/{cls_id}/policy",
            f"/api/classes/{cls_id}/resources",
            f"/api/classes/{cls_id}/gradebook/export",
            f"/api/classes/{cls_id}/quick-sign-grid",
            f"/api/assignments?class_id={cls_id}",
        ):
            assert client.get(url, headers=unrelated_t_headers).status_code == 403, (
                f"Expected 403 on {url} for unrelated teacher when Class.teacher_id is NULL"
            )

        # Unassign T2 -> Math; T2 loses CST assignment
        unassign_res = client.delete(
            f"/api/institution/classes/{cls_id}/subjects/{math_id}/teacher",
            headers=admin_headers,
        )
        assert unassign_res.status_code == 204
        assert client.get("/api/institution/teaching-assignments", headers=t2_headers).json() == []


class TestControlledBootstrapAndMilestone1Operations:
    """Verify initial Admin bootstrap and Milestone 1 teacher, class, subject, and enrollment ops."""

    def test_controlled_initial_admin_bootstrap_and_idempotent_refusal(self, client, db_engine):
        # TestClient session preserves users table across tests; reset admin users before verifying clean bootstrap.
        with Session(db_engine) as session:
            session.query(AdminUnitScope).delete()
            session.query(User).filter(User.role == "admin").delete()
            session.commit()

            result = bootstrap_institution_and_admin(
                session,
                institution_name="Global State University",
                institution_code="GSU",
                root_unit_name="School of Computing",
                root_unit_code="SOC",
                root_unit_type="school",
                admin_email="dean.soc@gsu.edu",
                admin_full_name="Dean Computing",
                admin_password="VeryStrongPassword123!",
            )
            assert result.institution.is_singleton is True
            assert result.root_unit.parent_unit_id is None
            assert result.admin_user.role == "admin"
            root_unit_id = result.root_unit.id

            # Second bootstrap attempt refuses cleanly
            with pytest.raises(BootstrapAlreadyCompletedError):
                bootstrap_institution_and_admin(
                    session,
                    institution_name="Second Inst",
                    institution_code="SI",
                    root_unit_name="Other",
                    root_unit_code="OTH",
                    root_unit_type="school",
                    admin_email="second@gsu.edu",
                    admin_full_name="Second Admin",
                    admin_password="AnotherPassword123!",
                )

        # Bootstrapped Admin logs in via /api/auth/login and immediately operates inside their School
        login_res = client.post(
            "/api/auth/login",
            json={"email": "dean.soc@gsu.edu", "password": "VeryStrongPassword123!"},
        )
        assert login_res.status_code == 200
        assert login_res.json()["user"]["role"] == "admin"
        headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        units_res = client.get("/api/institution/units", headers=headers)
        assert units_res.status_code == 200
        assert [u["id"] for u in units_res.json()] == [root_unit_id]

        # Public registration still prohibits admin role
        assert (
            client.post(
                "/api/auth/register",
                json={
                    "email": "attacker@gsu.edu",
                    "full_name": "Attacker",
                    "password": "Password123!",
                    "role": "admin",
                },
            ).status_code
            == 422
        )

    def test_milestone1_teacher_class_subject_and_student_enrollment_operations(self, client, db_engine):
        hierarchy = _seed_school_hierarchy(db_engine)
        cs_id = hierarchy["dept_a1_id"]
        ee_id = hierarchy["dept_b1_id"]
        admin_id, admin_headers, _ = _create_user(db_engine, role="admin", prefix="m1_cs")
        other_admin_id, other_admin_headers, _ = _create_user(db_engine, role="admin", prefix="m1_ee")
        stu1_id, _, stu1_email = _create_user(db_engine, role="student", prefix="m1_s1")
        stu2_id, _, stu2_email = _create_user(db_engine, role="student", prefix="m1_s2")
        inactive_stu_id, _, _ = _create_user(db_engine, role="student", is_active=False, prefix="m1_sinact")

        with Session(db_engine) as session:
            session.add_all(
                [
                    AdminUnitScope(admin_user_id=admin_id, academic_unit_id=cs_id),
                    AdminUnitScope(admin_user_id=other_admin_id, academic_unit_id=ee_id),
                ]
            )
            session.commit()

        # 1. Admin creates and manages a Teacher account in CS unit
        teacher_email = f"prof.cs_{uuid.uuid4().hex[:6]}@nie.edu"
        create_t = client.post(
            f"/api/institution/units/{cs_id}/teachers",
            json={
                "email": teacher_email,
                "full_name": "Prof. Ada Lovelace",
                "password": "ProfPassword123!",
            },
            headers=admin_headers,
        )
        assert create_t.status_code == 201
        t_id = create_t.json()["id"]
        assert create_t.json()["role"] == "teacher"
        assert create_t.json()["is_active"] is True

        # Duplicate email rejected (409)
        assert (
            client.post(
                f"/api/institution/units/{cs_id}/teachers",
                json={
                    "email": teacher_email,
                    "full_name": "Duplicate",
                    "password": "ProfPassword123!",
                },
                headers=admin_headers,
            ).status_code
            == 409
        )

        # Deactivating teacher rejects future requests with their JWT (401), and reactivation restores it
        t_login = client.post(
            "/api/auth/login",
            json={"email": teacher_email, "password": "ProfPassword123!"},
        )
        assert t_login.status_code == 200
        t_headers = {"Authorization": f"Bearer {t_login.json()['access_token']}"}

        deact = client.patch(
            f"/api/institution/units/{cs_id}/teachers/{t_id}/status",
            json={"is_active": False},
            headers=admin_headers,
        )
        assert deact.status_code == 200
        assert deact.json()["is_active"] is False
        assert client.get("/api/institution/teaching-assignments", headers=t_headers).status_code == 401

        react = client.patch(
            f"/api/institution/units/{cs_id}/teachers/{t_id}/status",
            json={"is_active": True},
            headers=admin_headers,
        )
        assert react.status_code == 200
        # Pre-suspension JWT remains permanently revoked (token_version bumped on suspension)
        assert client.get("/api/institution/teaching-assignments", headers=t_headers).status_code == 401
        t_relogin = client.post(
            "/api/auth/login",
            json={"email": teacher_email, "password": "ProfPassword123!"},
        )
        assert t_relogin.status_code == 200
        t_new_headers = {"Authorization": f"Bearer {t_relogin.json()['access_token']}"}
        assert client.get("/api/institution/teaching-assignments", headers=t_new_headers).status_code == 200

        # Cannot deactivate non-teacher via teacher status endpoint (400), and cross-unit Admin gets 403
        assert (
            client.patch(
                f"/api/institution/units/{cs_id}/teachers/{stu1_id}/status",
                json={"is_active": False},
                headers=admin_headers,
            ).status_code
            == 400
        )
        assert (
            client.patch(
                f"/api/institution/units/{cs_id}/teachers/{t_id}/status",
                json={"is_active": False},
                headers=other_admin_headers,
            ).status_code
            == 403
        )

        # 2. Class & Subject lifecycle: create semester + class -> update class + rotate join code -> subject rename & delete
        sem1 = client.post(
            f"/api/institution/units/{cs_id}/semesters",
            json={
                "name": "Sem 1",
                "academic_year": "2026-2027",
                "start_date": "2026-08-01",
                "end_date": "2026-12-20",
            },
            headers=admin_headers,
        )
        sem_other = client.post(
            f"/api/institution/units/{ee_id}/semesters",
            json={
                "name": "EE Sem 1",
                "academic_year": "2026-2027",
                "start_date": "2026-08-01",
                "end_date": "2026-12-20",
            },
            headers=other_admin_headers,
        )
        assert sem1.status_code == 201 and sem_other.status_code == 201

        cls_res = client.post(
            f"/api/institution/units/{cs_id}/classes",
            json={"name": "CS-2026-A", "semester_id": sem1.json()["id"]},
            headers=admin_headers,
        )
        cls_id = cls_res.json()["id"]
        old_join_code = cls_res.json()["join_code"]

        upd_cls = client.patch(
            f"/api/institution/classes/{cls_id}",
            json={"name": "CS-2026-Alpha", "description": "Honors section", "regenerate_join_code": True},
            headers=admin_headers,
        )
        assert upd_cls.status_code == 200
        assert upd_cls.json()["name"] == "CS-2026-Alpha"
        assert upd_cls.json()["join_code"] != old_join_code

        # Linking class to semester from another academic unit fails (400)
        assert (
            client.patch(
                f"/api/institution/classes/{cls_id}",
                json={"semester_id": sem_other.json()["id"]},
                headers=admin_headers,
            ).status_code
            == 400
        )

        sub1 = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Compilers"},
            headers=admin_headers,
        )
        sub2 = client.post(
            f"/api/institution/classes/{cls_id}/subjects",
            json={"name": "Operating Systems"},
            headers=admin_headers,
        )
        sub1_id = sub1.json()["id"]
        sub2_id = sub2.json()["id"]

        # Assign teacher and verify unit teachers listing shows assigned_subject_count == 1
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/subjects/{sub1_id}/teacher",
                json={"teacher_id": t_id},
                headers=admin_headers,
            ).status_code
            == 200
        )
        teachers_list = client.get(f"/api/institution/units/{cs_id}/teachers", headers=admin_headers).json()
        prof_row = next(r for r in teachers_list if r["id"] == t_id)
        assert prof_row["assigned_subject_count"] == 1

        # Rename subject (and duplicate check 409) & delete subject
        assert (
            client.patch(
                f"/api/institution/classes/{cls_id}/subjects/{sub1_id}",
                json={"name": "Operating Systems"},
                headers=admin_headers,
            ).status_code
            == 409
        )
        renamed = client.patch(
            f"/api/institution/classes/{cls_id}/subjects/{sub1_id}",
            json={"name": "Compiler Design"},
            headers=admin_headers,
        )
        assert renamed.status_code == 200
        assert renamed.json()["name"] == "Compiler Design"
        assert (
            client.delete(
                f"/api/institution/classes/{cls_id}/subjects/{sub2_id}",
                headers=admin_headers,
            ).status_code
            == 204
        )

        # 3. Admin student enrollment management: enroll by id & email, reject non-student / duplicate / cross-unit, remove
        enr1 = client.post(
            f"/api/institution/classes/{cls_id}/students",
            json={"student_id": stu1_id},
            headers=admin_headers,
        )
        enr2 = client.post(
            f"/api/institution/classes/{cls_id}/students",
            json={"email": stu2_email},
            headers=admin_headers,
        )
        assert enr1.status_code == 201 and enr2.status_code == 201

        # Duplicate rejected (409)
        assert (
            client.post(
                f"/api/institution/classes/{cls_id}/students",
                json={"student_id": stu1_id},
                headers=admin_headers,
            ).status_code
            == 409
        )
        # Non-student or inactive student rejected (400); cross-unit Admin rejected (403)
        for bad_payload in ({"student_id": t_id}, {"student_id": inactive_stu_id}):
            assert (
                client.post(
                    f"/api/institution/classes/{cls_id}/students",
                    json=bad_payload,
                    headers=admin_headers,
                ).status_code
                == 400
            )
        assert (
            client.post(
                f"/api/institution/classes/{cls_id}/students",
                json={"student_id": stu1_id},
                headers=other_admin_headers,
            ).status_code
            == 403
        )

        listed = client.get(f"/api/institution/classes/{cls_id}/students", headers=admin_headers)
        assert listed.status_code == 200
        assert {s["id"] for s in listed.json()} == {stu1_id, stu2_id}

        assert (
            client.delete(
                f"/api/institution/classes/{cls_id}/students/{stu1_id}",
                headers=admin_headers,
            ).status_code
            == 204
        )
        listed_after = client.get(f"/api/institution/classes/{cls_id}/students", headers=admin_headers)
        assert [s["id"] for s in listed_after.json()] == [stu2_id]
