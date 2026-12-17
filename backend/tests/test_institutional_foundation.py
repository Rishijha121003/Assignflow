import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import (
    require_admin_class_scope,
    require_admin_semester_scope,
    require_admin_unit_scope,
    require_assignment_teacher,
    require_class_subject_teacher,
    require_student_enrolled_in_class,
)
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


PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (M0 Test) >>\nendobj\n%%EOF"


def _make_user(db_engine, *, role: str, is_active: bool = True, label: str = "m0") -> tuple[int, dict[str, str]]:
    email = f"{label}_{role}_{uuid.uuid4().hex[:8]}@example.com"
    with Session(db_engine) as session:
        user = User(
            email=email,
            full_name=f"{label.upper()} {role.capitalize()}",
            hashed_password=hash_password("Pass1234!"),
            role=role,
            is_active=is_active,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        uid = user.id
    token = create_access_token({"sub": str(uid), "email": email, "role": role})
    return uid, {"Authorization": f"Bearer {token}"}


def _seed_institution_with_units(db_engine) -> dict[str, int]:
    with Session(db_engine) as session:
        inst = Institution(name="AssignFlow Institute of Technology", code="AFIT")
        session.add(inst)
        session.flush()

        unit_cs = AcademicUnit(
            institution_id=inst.id,
            name="Department of Computer Science",
            code="CSE",
            unit_type="department",
        )
        unit_ee = AcademicUnit(
            institution_id=inst.id,
            name="School of Electrical Engineering",
            code="SOEE",
            unit_type="school",
        )
        session.add_all([unit_cs, unit_ee])
        session.commit()
        session.refresh(unit_cs)
        session.refresh(unit_ee)
        return {
            "institution_id": inst.id,
            "unit_cs_id": unit_cs.id,
            "unit_ee_id": unit_ee.id,
        }


class TestInstitutionalModelsAndConstraints:
    """Verify institutional database models, singleton/scope constraints, and CST integrity."""

    def test_single_institution_constraint_enforced(self, db_engine):
        with Session(db_engine) as session:
            inst1 = Institution(name="Primary University", code="PU")
            session.add(inst1)
            session.commit()

            inst2 = Institution(name="Duplicate University", code="DU")
            session.add(inst2)
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

            inst_flag = Institution(name="Flag False", code="FF", is_singleton=False)
            session.add(inst_flag)
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

    def test_academic_units_and_admin_scopes_constraints(self, db_engine):
        seeded = _seed_institution_with_units(db_engine)
        admin1_id, _ = _make_user(db_engine, role="admin", label="adm1")
        admin2_id, _ = _make_user(db_engine, role="admin", label="adm2")

        with Session(db_engine) as session:
            # Invalid unit_type rejected
            bad_unit = AcademicUnit(
                institution_id=seeded["institution_id"],
                name="Invalid Unit",
                code="INV",
                unit_type="faculty",
            )
            session.add(bad_unit)
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

            # Duplicate (institution_id, name) rejected
            dup_unit = AcademicUnit(
                institution_id=seeded["institution_id"],
                name="Department of Computer Science",
                code="CSE2",
                unit_type="department",
            )
            session.add(dup_unit)
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

            # Multiple admins across different units
            s1 = AdminUnitScope(admin_user_id=admin1_id, academic_unit_id=seeded["unit_cs_id"])
            s2 = AdminUnitScope(admin_user_id=admin2_id, academic_unit_id=seeded["unit_ee_id"])
            session.add_all([s1, s2])
            session.commit()

            # Duplicate (admin_user_id, academic_unit_id) rejected
            dup_scope = AdminUnitScope(admin_user_id=admin1_id, academic_unit_id=seeded["unit_cs_id"])
            session.add(dup_scope)
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

    def test_class_subject_teacher_uniqueness_and_cross_class_fk_and_legacy_coexistence(self, db_engine):
        seeded = _seed_institution_with_units(db_engine)
        t1_id, _ = _make_user(db_engine, role="teacher", label="cst_t1")
        t2_id, _ = _make_user(db_engine, role="teacher", label="cst_t2")

        with Session(db_engine) as session:
            sem = Semester(
                name="Fall 2026",
                academic_year="2026-2027",
                start_date=date(2026, 8, 1),
                end_date=date(2026, 12, 15),
                status="active",
                teacher_id=None,
                academic_unit_id=seeded["unit_cs_id"],
            )
            session.add(sem)
            session.flush()

            cls_a = Class(
                name="CS-A",
                join_code=uuid.uuid4().hex[:7].upper(),
                teacher_id=None,
                semester_id=sem.id,
                academic_unit_id=seeded["unit_cs_id"],
            )
            cls_b = Class(
                name="CS-B",
                join_code=uuid.uuid4().hex[:7].upper(),
                teacher_id=None,
                semester_id=sem.id,
                academic_unit_id=seeded["unit_cs_id"],
            )
            # Legacy 1.0 class (no academic_unit_id, legacy teacher_id set)
            legacy_cls = Class(
                name="Legacy V1 Class",
                join_code=uuid.uuid4().hex[:7].upper(),
                teacher_id=t1_id,
                academic_unit_id=None,
            )
            session.add_all([cls_a, cls_b, legacy_cls])
            session.flush()

            sub_a1 = Subject(name="Algorithms", class_id=cls_a.id)
            sub_a2 = Subject(name="Databases", class_id=cls_a.id)
            sub_b1 = Subject(name="Algorithms", class_id=cls_b.id)
            session.add_all([sub_a1, sub_a2, sub_b1])
            session.flush()

            # Same teacher teaches multiple subjects in same class and across classes
            session.add_all(
                [
                    ClassSubjectTeacher(class_id=cls_a.id, subject_id=sub_a1.id, teacher_id=t1_id),
                    ClassSubjectTeacher(class_id=cls_a.id, subject_id=sub_a2.id, teacher_id=t1_id),
                    ClassSubjectTeacher(class_id=cls_b.id, subject_id=sub_b1.id, teacher_id=t1_id),
                ]
            )
            session.commit()

            # Second teacher for same (class_a, sub_a1) violates UNIQUE(class_id, subject_id)
            session.add(ClassSubjectTeacher(class_id=cls_a.id, subject_id=sub_a1.id, teacher_id=t2_id))
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()

            # Composite FK rejects assigning (cls_a, sub_b1) where sub_b1 belongs to cls_b
            session.add(ClassSubjectTeacher(class_id=cls_a.id, subject_id=sub_b1.id, teacher_id=t2_id))
            with pytest.raises(IntegrityError):
                session.commit()
            session.rollback()


class TestInstitutionalAuthorizationAndAPIs:
    """Verify Admin unit scoping, Teacher CST ownership & reassignment, Student enrollment, and role denial."""

    def test_public_registration_rejects_admin_role(self, client):
        resp = client.post(
            "/api/auth/register",
            json={
                "email": f"evil_admin_{uuid.uuid4().hex[:6]}@example.com",
                "full_name": "Evil Admin",
                "password": "Password123!",
                "role": "admin",
            },
        )
        assert resp.status_code == 422

    def test_admin_unit_scope_boundaries_and_teacher_assignment_workflow(self, client, db_engine):
        seeded = _seed_institution_with_units(db_engine)
        cs_id = seeded["unit_cs_id"]
        ee_id = seeded["unit_ee_id"]

        admin_cs_id, admin_cs_headers = _make_user(db_engine, role="admin", label="adm_cs")
        admin_ee_id, admin_ee_headers = _make_user(db_engine, role="admin", label="adm_ee")
        unscoped_admin_id, unscoped_admin_headers = _make_user(db_engine, role="admin", label="adm_none")
        t1_id, t1_headers = _make_user(db_engine, role="teacher", label="inst_t1")
        t2_id, t2_headers = _make_user(db_engine, role="teacher", label="inst_t2")
        inactive_t_id, _ = _make_user(db_engine, role="teacher", is_active=False, label="inst_inact")
        student_id, student_headers = _make_user(db_engine, role="student", label="inst_stu")
        guest_id, guest_headers = _make_user(db_engine, role="observer", label="inst_guest")

        with Session(db_engine) as session:
            session.add_all(
                [
                    AdminUnitScope(admin_user_id=admin_cs_id, academic_unit_id=cs_id),
                    AdminUnitScope(admin_user_id=admin_ee_id, academic_unit_id=ee_id),
                ]
            )
            legacy_cls = Class(
                name="Unscoped Legacy Class",
                join_code=uuid.uuid4().hex[:7].upper(),
                teacher_id=t1_id,
                academic_unit_id=None,
            )
            session.add(legacy_cls)
            session.commit()
            legacy_cls_id = legacy_cls.id

        # Overview returns only Admin's scoped units
        ov_cs = client.get("/api/institution", headers=admin_cs_headers)
        assert ov_cs.status_code == 200
        assert [u["id"] for u in ov_cs.json()["academic_units"]] == [cs_id]

        # Unscoped Admin sees no units and cannot mutate any unit or class
        assert client.get("/api/institution/units", headers=unscoped_admin_headers).json() == []
        assert (
            client.post(
                f"/api/institution/units/{cs_id}/classes",
                json={"name": "Blocked Class"},
                headers=unscoped_admin_headers,
            ).status_code
            == 403
        )

        # Admin CS creates semester + class + subjects in CS unit
        sem_res = client.post(
            f"/api/institution/units/{cs_id}/semesters",
            json={
                "name": "Sem 1",
                "academic_year": "2026-2027",
                "start_date": "2026-08-01",
                "end_date": "2026-12-20",
            },
            headers=admin_cs_headers,
        )
        assert sem_res.status_code == 201
        sem_id = sem_res.json()["id"]
        assert sem_res.json()["academic_unit_id"] == cs_id
        assert sem_res.json()["teacher_id"] is None

        cls_res = client.post(
            f"/api/institution/units/{cs_id}/classes",
            json={"name": "BTech CSE A", "semester_id": sem_id},
            headers=admin_cs_headers,
        )
        assert cls_res.status_code == 201
        cls1_id = cls_res.json()["id"]
        assert cls_res.json()["academic_unit_id"] == cs_id

        # Admin EE gets 403 on CS unit, CS class, and unscoped legacy class
        assert (
            client.get(f"/api/institution/units/{cs_id}/classes", headers=admin_ee_headers).status_code == 403
        )
        assert (
            client.post(
                f"/api/institution/classes/{cls1_id}/subjects",
                json={"name": "Cross Unit Subject"},
                headers=admin_ee_headers,
            ).status_code
            == 403
        )
        assert (
            client.get(f"/api/institution/classes/{legacy_cls_id}/subjects", headers=admin_cs_headers).status_code
            == 403
        )

        # Create Math and Physics in cls1
        sub_math_res = client.post(
            f"/api/institution/classes/{cls1_id}/subjects",
            json={"name": "Mathematics"},
            headers=admin_cs_headers,
        )
        sub_phys_res = client.post(
            f"/api/institution/classes/{cls1_id}/subjects",
            json={"name": "Physics"},
            headers=admin_cs_headers,
        )
        assert sub_math_res.status_code == 201
        assert sub_phys_res.status_code == 201
        math_id = sub_math_res.json()["id"]
        phys_id = sub_phys_res.json()["id"]

        # Assigning non-teacher or inactive teacher is rejected (400)
        for bad_target_id in (student_id, admin_cs_id, inactive_t_id):
            bad_assign = client.put(
                f"/api/institution/classes/{cls1_id}/subjects/{math_id}/teacher",
                json={"teacher_id": bad_target_id},
                headers=admin_cs_headers,
            )
            assert bad_assign.status_code == 400

        # Admin CS assigns t1 -> Math, t2 -> Physics
        assign_m = client.put(
            f"/api/institution/classes/{cls1_id}/subjects/{math_id}/teacher",
            json={"teacher_id": t1_id},
            headers=admin_cs_headers,
        )
        assign_p = client.put(
            f"/api/institution/classes/{cls1_id}/subjects/{phys_id}/teacher",
            json={"teacher_id": t2_id},
            headers=admin_cs_headers,
        )
        assert assign_m.status_code == 200
        assert assign_m.json()["teacher_id"] == t1_id
        assert assign_p.status_code == 200
        assert assign_p.json()["teacher_id"] == t2_id

        # Admin EE cannot assign teachers in CS class
        assert (
            client.put(
                f"/api/institution/classes/{cls1_id}/subjects/{math_id}/teacher",
                json={"teacher_id": t2_id},
                headers=admin_ee_headers,
            ).status_code
            == 403
        )

        # Student & guest receive 403 on institutional management and teacher endpoints
        for h in (student_headers, guest_headers):
            assert client.get("/api/institution/units", headers=h).status_code == 403
            assert client.get("/api/institution/teaching-assignments", headers=h).status_code == 403
            assert client.get(f"/api/institution/classes/{cls1_id}/teacher-assignments", headers=h).status_code == 403
        assert client.get("/api/institution", headers=guest_headers).status_code == 403

        # Teacher T1 sees only Math in teaching-assignments and in cls1/teacher-assignments
        t1_mine = client.get("/api/institution/teaching-assignments", headers=t1_headers)
        assert t1_mine.status_code == 200
        assert [row["subject_id"] for row in t1_mine.json()] == [math_id]

        t1_cls = client.get(f"/api/institution/classes/{cls1_id}/teacher-assignments", headers=t1_headers)
        assert t1_cls.status_code == 200
        assert [row["subject_id"] for row in t1_cls.json()] == [math_id]

        # Seed assignments + submissions for Math (created by t1) and Physics (created by t2)
        with Session(db_engine) as session:
            session.add(ClassEnrollment(class_id=cls1_id, student_id=student_id))
            due = datetime.now(timezone.utc) + timedelta(days=3)
            asgn_math = Assignment(
                title="Math HW 1",
                subject="Mathematics",
                subject_id=math_id,
                class_id=cls1_id,
                semester_id=sem_id,
                due_date=due,
                status="active",
                max_marks=100.0,
                created_by_id=t1_id,
            )
            asgn_phys = Assignment(
                title="Physics Lab 1",
                subject="Physics",
                subject_id=phys_id,
                class_id=cls1_id,
                semester_id=sem_id,
                due_date=due,
                status="active",
                max_marks=100.0,
                created_by_id=t2_id,
            )
            session.add_all([asgn_math, asgn_phys])
            session.flush()

            sub_math = Submission(
                assignment_id=asgn_math.id,
                student_id=student_id,
                file_path="submissions/m0_math.pdf",
                file_name="m0_math.pdf",
                file_size=len(PDF_BYTES),
                storage_backend="local",
                status="submitted",
                submission_status="SUBMITTED",
                verification_status="NOT_REQUIRED",
                grading_status="UNGRADED",
            )
            session.add(sub_math)
            session.flush()
            ver = SubmissionVersion(
                submission_id=sub_math.id,
                version_number=1,
                file_path="submissions/m0_math.pdf",
                file_name="m0_math.pdf",
                file_size=len(PDF_BYTES),
                storage_backend="local",
            )
            session.add(ver)
            session.flush()
            sub_math.active_version_id = ver.id
            session.commit()

            asgn_math_id = asgn_math.id
            asgn_phys_id = asgn_phys.id
            sub_math_id = sub_math.id

        # T1 can access Math assignment/grading; gets 403 on Physics assignment
        assert (
            client.put(
                f"/api/assignments/{asgn_math_id}/submissions/{sub_math_id}/grade",
                json={"grade": 91.0, "feedback": "Good"},
                headers=t1_headers,
            ).status_code
            == 200
        )
        assert client.get(f"/api/assignments/{asgn_phys_id}/submissions", headers=t1_headers).status_code == 403

        # Reassign Math from t1 -> t2: t2 immediately gains access and t1 immediately loses access (403)
        reassign = client.put(
            f"/api/institution/classes/{cls1_id}/subjects/{math_id}/teacher",
            json={"teacher_id": t2_id},
            headers=admin_cs_headers,
        )
        assert reassign.status_code == 200
        assert reassign.json()["teacher_id"] == t2_id

        # T1 is now denied everywhere on Math (even though T1 originally created asgn_math)
        assert (
            client.put(
                f"/api/assignments/{asgn_math_id}/submissions/{sub_math_id}/grade",
                json={"grade": 50.0},
                headers=t1_headers,
            ).status_code
            == 403
        )
        assert client.get(f"/api/submissions/{sub_math_id}/history", headers=t1_headers).status_code == 403
        assert (
            client.get(f"/api/institution/classes/{cls1_id}/teacher-assignments", headers=t1_headers).status_code
            == 403
        )

        # T2 now owns Math (both V1 grading and V2 require_assignment_teacher)
        assert (
            client.put(
                f"/api/assignments/{asgn_math_id}/submissions/{sub_math_id}/grade",
                json={"grade": 95.0, "feedback": "Reassigned grader"},
                headers=t2_headers,
            ).status_code
            == 200
        )
        assert client.get(f"/api/submissions/{sub_math_id}/versions", headers=t2_headers).status_code == 200
        assert client.get(f"/api/submissions/{sub_math_id}/history", headers=t2_headers).status_code == 200

        # Direct helper verification for Student enrollment & CST/Admin helpers
        with Session(db_engine) as session:
            t1_obj = session.query(User).filter(User.id == t1_id).first()
            t2_obj = session.query(User).filter(User.id == t2_id).first()
            adm_ee_obj = session.query(User).filter(User.id == admin_ee_id).first()
            adm_cs_obj = session.query(User).filter(User.id == admin_cs_id).first()
            stu_obj = session.query(User).filter(User.id == student_id).first()
            asgn_m_obj = session.query(Assignment).filter(Assignment.id == asgn_math_id).first()
            sem_obj = session.query(Semester).filter(Semester.id == sem_id).first()
            cls1_obj = session.query(Class).filter(Class.id == cls1_id).first()

            require_assignment_teacher(session, asgn_m_obj, t2_obj)
            require_class_subject_teacher(session, cls1_id, math_id, t2_obj)
            with pytest.raises(HTTPException) as exc1:
                require_assignment_teacher(session, asgn_m_obj, t1_obj)
            assert exc1.value.status_code == 403

            with pytest.raises(HTTPException) as exc2:
                require_class_subject_teacher(session, cls1_id, math_id, t1_obj)
            assert exc2.value.status_code == 403

            require_admin_unit_scope(session, cs_id, adm_cs_obj)
            require_admin_semester_scope(session, sem_obj, adm_cs_obj)
            require_admin_class_scope(session, cls1_obj, adm_cs_obj)
            with pytest.raises(HTTPException) as exc3:
                require_admin_semester_scope(session, sem_obj, adm_ee_obj)
            assert exc3.value.status_code == 403

            enr = require_student_enrolled_in_class(session, cls1_id, stu_obj)
            assert enr.class_id == cls1_id
            with pytest.raises(HTTPException) as exc4:
                require_student_enrolled_in_class(session, legacy_cls_id, stu_obj)
            assert exc4.value.status_code == 403
