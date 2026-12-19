import io
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment, Subject
from app.models.institution import AcademicUnit, AdminUnitScope, ClassSubjectTeacher, Institution
from app.models.policy import ClassPolicy
from app.models.semester import Semester
from app.models.user import User

PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Phase 3C Hardening) >>\nendobj\n%%EOF"


def _make_user(db_engine, *, role: str, prefix: str) -> tuple[int, dict[str, str]]:
    email = f"{prefix}_{role}_{uuid.uuid4().hex[:8]}@example.com"
    with Session(db_engine) as session:
        user = User(
            email=email,
            full_name=f"{prefix.upper()} {role.capitalize()}",
            hashed_password=hash_password("StrongPass123!"),
            role=role,
            is_active=True,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        uid = user.id
    token = create_access_token({"sub": str(uid), "email": email, "role": role})
    return uid, {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def institutional_env(client, db_engine):
    """Creates an isolated institutional deployment and removes its Institution rows on teardown."""
    adm_id, adm_headers = _make_user(db_engine, role="admin", prefix="p3c_adm")
    t1_id, t1_headers = _make_user(db_engine, role="teacher", prefix="p3c_t1")
    t2_id, t2_headers = _make_user(db_engine, role="teacher", prefix="p3c_t2")
    s1_id, s1_headers = _make_user(db_engine, role="student", prefix="p3c_s1")

    with Session(db_engine) as session:
        inst = Institution(name=f"Phase3C Univ {uuid.uuid4().hex[:6]}", code=f"P3C{uuid.uuid4().hex[:4].upper()}")
        session.add(inst)
        session.flush()

        dept = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="Dept of CS",
            code=f"CS{uuid.uuid4().hex[:4].upper()}",
            unit_type="department",
        )
        session.add(dept)
        session.flush()
        session.add(AdminUnitScope(admin_user_id=adm_id, academic_unit_id=dept.id))
        session.commit()
        inst_id, dept_id = inst.id, dept.id

    sem_res = client.post(
        f"/api/institution/units/{dept_id}/semesters",
        json={
            "name": "Spring 2027",
            "academic_year": "2026-27",
            "start_date": "2027-01-01",
            "end_date": "2027-05-30",
            "status": "active",
            "program": "B.Tech CSE",
        },
        headers=adm_headers,
    )
    assert sem_res.status_code == 201
    sem_id = sem_res.json()["id"]

    cls_res = client.post(
        f"/api/institution/units/{dept_id}/classes",
        json={"name": f"CS-3C-{uuid.uuid4().hex[:4]}", "semester_id": sem_id},
        headers=adm_headers,
    )
    assert cls_res.status_code == 201
    cls_id = cls_res.json()["id"]

    subj_res = client.post(
        f"/api/institution/classes/{cls_id}/subjects",
        json={"name": "Compilers"},
        headers=adm_headers,
    )
    assert subj_res.status_code == 201
    subj_id = subj_res.json()["id"]

    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/subjects/{subj_id}/teacher",
            json={"teacher_id": t1_id},
            headers=adm_headers,
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/institution/classes/{cls_id}/students",
            json={"student_id": s1_id},
            headers=adm_headers,
        ).status_code
        == 201
    )

    try:
        yield {
            "inst_id": inst_id,
            "dept_id": dept_id,
            "sem_id": sem_id,
            "cls_id": cls_id,
            "subj_id": subj_id,
            "adm_id": adm_id,
            "adm_headers": adm_headers,
            "t1_id": t1_id,
            "t1_headers": t1_headers,
            "t2_id": t2_id,
            "t2_headers": t2_headers,
            "s1_id": s1_id,
            "s1_headers": s1_headers,
        }
    finally:
        with Session(db_engine) as session:
            session.query(AdminUnitScope).filter(AdminUnitScope.academic_unit_id == dept_id).delete()
            session.query(ClassSubjectTeacher).filter(ClassSubjectTeacher.class_id == cls_id).delete()
            session.query(Semester).filter(Semester.academic_unit_id == dept_id).update({"academic_unit_id": None})
            session.query(Class).filter(Class.academic_unit_id == dept_id).update({"academic_unit_id": None})
            session.query(AcademicUnit).filter(AcademicUnit.institution_id == inst_id).delete()
            session.query(Institution).filter(Institution.id == inst_id).delete()
            session.commit()


# ---------------------------------------------------------------------------
# F-01: Assignment Policy Contract Alignment
# ---------------------------------------------------------------------------


def test_f01_institutional_class_policy_governs_create_update_and_student_resubmission(
    client, db_engine, institutional_env
):
    ctx = institutional_env
    cls_id = ctx["cls_id"]
    subj_id = ctx["subj_id"]
    future_due = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    # Admin configures ClassPolicy with approval_only + allow_late=False
    pol_put = client.put(
        f"/api/institution/classes/{cls_id}/policy",
        json={
            "allow_late": False,
            "grace_period_minutes": 15,
            "late_penalty_percent": 10.0,
            "resubmission_policy": "approval_only",
        },
        headers=ctx["adm_headers"],
    )
    assert pol_put.status_code == 200

    # Teacher creates via JSON attempting V1 resubmission_policy="until_due", allow_late=True
    create_json = client.post(
        "/api/assignments",
        json={
            "title": "F01 JSON Lab",
            "subject": "Compilers",
            "subject_id": subj_id,
            "class_id": cls_id,
            "description": "Spec",
            "due_date": future_due,
            "status": "active",
            "unit": 1,
            "allow_late": True,
            "grace_period_minutes": 99,
            "late_penalty_percent": 50.0,
            "resubmission_policy": "until_due",
        },
        headers=ctx["t1_headers"],
    )
    assert create_json.status_code == 201
    a1_body = create_json.json()
    a1_id = a1_body["id"]
    assert a1_body["resubmission_policy"] == "approval_only"
    assert a1_body["allow_late"] is False
    assert a1_body["grace_period_minutes"] == 15
    assert a1_body["late_penalty_percent"] == 10.0

    # Teacher creates via multipart attempting conflicting V1 policy
    create_mp = client.post(
        "/api/assignments",
        data={
            "title": "F01 Multipart Lab",
            "subject": "Compilers",
            "subject_id": str(subj_id),
            "class_id": str(cls_id),
            "due_date": future_due,
            "status": "active",
            "unit": "2",
            "allow_late": "true",
            "resubmission_policy": "until_due",
        },
        files={"file": ("q2.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=ctx["t1_headers"],
    )
    assert create_mp.status_code == 201
    a2_id = create_mp.json()["id"]
    assert create_mp.json()["resubmission_policy"] == "approval_only"
    assert create_mp.json()["allow_late"] is False

    # Teacher updates via JSON and multipart attempting conflicting V1 policy -> remains synced to Admin ClassPolicy
    upd_json = client.put(
        f"/api/assignments/{a1_id}",
        json={"title": "F01 JSON Lab v2", "resubmission_policy": "until_due", "allow_late": True},
        headers=ctx["t1_headers"],
    )
    assert upd_json.status_code == 200
    assert upd_json.json()["resubmission_policy"] == "approval_only"
    assert upd_json.json()["allow_late"] is False

    upd_mp = client.put(
        f"/api/assignments/{a2_id}",
        data={"title": "F01 Multipart Lab v2", "resubmission_policy": "until_due", "allow_late": "true"},
        headers=ctx["t1_headers"],
    )
    assert upd_mp.status_code == 200
    assert upd_mp.json()["resubmission_policy"] == "approval_only"

    # Effective policy matches Admin ClassPolicy
    eff = client.get(f"/api/assignments/{a1_id}/effective-policy", headers=ctx["t1_headers"])
    assert eff.status_code == 200
    assert eff.json()["resubmission_policy"] == "approval_only"
    assert eff.json()["allow_late"] is False
    assert eff.json()["source_resubmission_policy"] == "class_policy"

    # Student submits once (201), duplicate resubmission rejected (400) matching approval_only
    sub1 = client.post(
        f"/api/assignments/{a1_id}/submissions",
        files={"file": ("s1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=ctx["s1_headers"],
    )
    assert sub1.status_code == 201
    sub_dup = client.post(
        f"/api/assignments/{a1_id}/submissions",
        files={"file": ("s2.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=ctx["s1_headers"],
    )
    assert sub_dup.status_code == 400
    assert "duplicate submissions" in sub_dup.json()["detail"].lower()

    # Admin updates ClassPolicy -> resubmission_policy="until_due", allow_late=True -> reflected immediately
    pol_upd = client.put(
        f"/api/institution/classes/{cls_id}/policy",
        json={"allow_late": True, "resubmission_policy": "until_due"},
        headers=ctx["adm_headers"],
    )
    assert pol_upd.status_code == 200

    eff_after = client.get(f"/api/assignments/{a1_id}/effective-policy", headers=ctx["t1_headers"])
    assert eff_after.status_code == 200
    assert eff_after.json()["resubmission_policy"] == "until_due"
    assert eff_after.json()["allow_late"] is True

    sub_retry = client.post(
        f"/api/assignments/{a1_id}/submissions",
        files={"file": ("s2_after.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=ctx["s1_headers"],
    )
    assert sub_retry.status_code == 201


def test_f01_institutional_explicit_overrides_rejected_with_403_and_no_mutation(
    client, db_engine, institutional_env
):
    ctx = institutional_env
    cls_id = ctx["cls_id"]
    subj_id = ctx["subj_id"]
    future_due = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    # Create a baseline assignment
    base = client.post(
        "/api/assignments",
        json={
            "title": "Baseline Inst Lab",
            "subject": "Compilers",
            "subject_id": subj_id,
            "class_id": cls_id,
            "description": "Problems",
            "due_date": future_due,
            "status": "active",
            "unit": 1,
        },
        headers=ctx["t1_headers"],
    )
    assert base.status_code == 201
    asgn_id = base.json()["id"]

    with Session(db_engine) as session:
        count_before = session.query(Assignment).filter(Assignment.class_id == cls_id).count()

    # JSON create with override_* -> 403, nothing created
    r_json_create = client.post(
        "/api/assignments",
        json={
            "title": "Override JSON Attempt",
            "subject": "Compilers",
            "subject_id": subj_id,
            "class_id": cls_id,
            "description": "Spec",
            "due_date": future_due,
            "status": "active",
            "unit": 2,
            "override_resubmission_policy": "until_due",
        },
        headers=ctx["t1_headers"],
    )
    assert r_json_create.status_code == 403

    # Multipart create with override_* -> 403, nothing created
    r_mp_create = client.post(
        "/api/assignments",
        data={
            "title": "Override MP Attempt",
            "subject": "Compilers",
            "subject_id": str(subj_id),
            "class_id": str(cls_id),
            "due_date": future_due,
            "status": "active",
            "unit": "2",
            "override_allow_late": "false",
        },
        files={"file": ("q.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=ctx["t1_headers"],
    )
    assert r_mp_create.status_code == 403

    with Session(db_engine) as session:
        count_after = session.query(Assignment).filter(Assignment.class_id == cls_id).count()
    assert count_after == count_before

    # JSON & multipart update with override_* -> 403, existing override columns stay None
    assert (
        client.put(
            f"/api/assignments/{asgn_id}",
            json={"override_resubmission_policy": "until_due"},
            headers=ctx["t1_headers"],
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/assignments/{asgn_id}",
            data={"override_grace_period_minutes": "45"},
            headers=ctx["t1_headers"],
        ).status_code
        == 403
    )

    with Session(db_engine) as session:
        row = session.query(Assignment).filter(Assignment.id == asgn_id).first()
        assert row.override_resubmission_policy is None
        assert row.override_grace_period_minutes is None


def test_f01_institutional_without_class_policy_uses_system_defaults(client, institutional_env):
    ctx = institutional_env
    cls_id = ctx["cls_id"]
    subj_id = ctx["subj_id"]
    future_due = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    # No ClassPolicy configured yet -> System Defaults (resubmission_policy="approval_only")
    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["t1_headers"]).status_code == 404

    r_create = client.post(
        "/api/assignments",
        json={
            "title": "Default Policy Lab",
            "subject": "Compilers",
            "subject_id": subj_id,
            "class_id": cls_id,
            "description": "Spec",
            "due_date": future_due,
            "status": "active",
            "unit": 1,
            "resubmission_policy": "until_due",
        },
        headers=ctx["t1_headers"],
    )
    assert r_create.status_code == 201
    asgn_id = r_create.json()["id"]
    assert r_create.json()["resubmission_policy"] == "approval_only"

    eff = client.get(f"/api/assignments/{asgn_id}/effective-policy", headers=ctx["t1_headers"])
    assert eff.status_code == 200
    assert eff.json()["resubmission_policy"] == "approval_only"

    assert (
        client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("v1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=ctx["s1_headers"],
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("v2.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=ctx["s1_headers"],
        ).status_code
        == 400
    )


def test_f01_legacy_class_preserves_v1_policy_and_explicit_overrides(client, db_engine):
    t_id, t_headers = _make_user(db_engine, role="teacher", prefix="leg_pol_t")
    s_id, s_headers = _make_user(db_engine, role="student", prefix="leg_pol_s")

    with Session(db_engine) as session:
        cls_v1 = Class(
            name="Legacy V1 Class",
            join_code=f"LV1{uuid.uuid4().hex[:5].upper()}",
            teacher_id=t_id,
            academic_unit_id=None,
        )
        cls_v2 = Class(
            name="Legacy With Policy Class",
            join_code=f"LV2{uuid.uuid4().hex[:5].upper()}",
            teacher_id=t_id,
            academic_unit_id=None,
        )
        session.add_all([cls_v1, cls_v2])
        session.flush()
        session.add_all(
            [
                ClassEnrollment(class_id=cls_v1.id, student_id=s_id),
                ClassEnrollment(class_id=cls_v2.id, student_id=s_id),
                ClassPolicy(class_id=cls_v2.id, resubmission_policy="approval_only", allow_late=False),
            ]
        )
        session.commit()
        cls_v1_id, cls_v2_id = cls_v1.id, cls_v2.id

    future_due = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    # 1. Legacy class without ClassPolicy keeps V1 resubmission_policy="until_due"
    a_v1 = client.post(
        "/api/assignments",
        json={
            "title": "Legacy V1 Lab",
            "subject": "Physics",
            "class_id": cls_v1_id,
            "description": "Spec",
            "due_date": future_due,
            "status": "active",
            "unit": 1,
            "resubmission_policy": "until_due",
        },
        headers=t_headers,
    )
    assert a_v1.status_code == 201
    assert a_v1.json()["resubmission_policy"] == "until_due"
    a_v1_id = a_v1.json()["id"]
    assert (
        client.post(
            f"/api/assignments/{a_v1_id}/submissions",
            files={"file": ("v1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=s_headers,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/assignments/{a_v1_id}/submissions",
            files={"file": ("v2.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=s_headers,
        ).status_code
        == 201
    )

    # 2. Legacy class with ClassPolicy preserves explicit override_resubmission_policy via JSON
    a_v2 = client.post(
        "/api/assignments",
        json={
            "title": "Legacy Override Lab",
            "subject": "Chemistry",
            "class_id": cls_v2_id,
            "description": "Spec",
            "due_date": future_due,
            "status": "active",
            "unit": 1,
            "override_resubmission_policy": "until_due",
        },
        headers=t_headers,
    )
    assert a_v2.status_code == 201
    a_v2_id = a_v2.json()["id"]
    eff = client.get(f"/api/assignments/{a_v2_id}/effective-policy", headers=t_headers)
    assert eff.status_code == 200
    assert eff.json()["resubmission_policy"] == "until_due"
    assert eff.json()["source_resubmission_policy"] == "assignment_override"

    assert (
        client.post(
            f"/api/assignments/{a_v2_id}/submissions",
            files={"file": ("o1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=s_headers,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/assignments/{a_v2_id}/submissions",
            files={"file": ("o2.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=s_headers,
        ).status_code
        == 201
    )


# ---------------------------------------------------------------------------
# F-02: Institutional Teacher Semester Mutation Authorization
# ---------------------------------------------------------------------------


def test_f02_institutional_teacher_blocked_from_semester_mutations(client, db_engine, institutional_env):
    ctx = institutional_env
    sem_id = ctx["sem_id"]
    dept_id = ctx["dept_id"]

    with Session(db_engine) as session:
        before_count = session.query(Semester).count()

    # Assigned CST teacher (t1) and unassigned institutional teacher (t2) cannot POST /api/semesters
    sem_payload = {
        "name": "Rogue Teacher Sem",
        "academic_year": "2027-28",
        "start_date": "2027-08-01",
        "end_date": "2027-12-20",
        "status": "active",
        "program": "B.Tech CSE",
    }
    for headers in (ctx["t1_headers"], ctx["t2_headers"]):
        res = client.post("/api/semesters", json=sem_payload, headers=headers)
        assert res.status_code == 403
        assert "institution administrator" in res.json()["detail"].lower()

    with Session(db_engine) as session:
        assert session.query(Semester).count() == before_count

    # Sibling mutations on institutional semester rejected even if teacher_id were populated on a malformed row
    with Session(db_engine) as session:
        malformed = Semester(
            name="Malformed Inst Sem",
            academic_year="2027-28",
            start_date=datetime(2027, 8, 1).date(),
            end_date=datetime(2027, 12, 20).date(),
            status="active",
            program="B.Tech",
            teacher_id=ctx["t1_id"],
            academic_unit_id=dept_id,
        )
        session.add(malformed)
        session.commit()
        session.refresh(malformed)
        malformed_id = malformed.id

    for target_sem_id in (sem_id, malformed_id):
        assert (
            client.put(f"/api/semesters/{target_sem_id}", json={"name": "Hijack"}, headers=ctx["t1_headers"]).status_code
            == 403
        )
        assert client.post(f"/api/semesters/{target_sem_id}/archive", headers=ctx["t1_headers"]).status_code == 403
        assert client.post(f"/api/semesters/{target_sem_id}/finalize", headers=ctx["t1_headers"]).status_code == 403
        assert client.delete(f"/api/semesters/{target_sem_id}", headers=ctx["t1_headers"]).status_code == 403
        assert (
            client.post(
                f"/api/semesters/{target_sem_id}/subjects",
                json={"name": "Rogue Subj"},
                headers=ctx["t1_headers"],
            ).status_code
            == 404
        )

    # Admin creation through /api/institution/units/{unit_id}/semesters still succeeds
    adm_sem = client.post(
        f"/api/institution/units/{dept_id}/semesters",
        json={
            "name": "Winter 2027",
            "academic_year": "2027-28",
            "start_date": "2027-07-01",
            "end_date": "2027-11-30",
            "status": "active",
            "program": "B.Tech CSE",
        },
        headers=ctx["adm_headers"],
    )
    assert adm_sem.status_code == 201

    # Existing institutional teacher read access remains intact
    list_res = client.get("/api/semesters", headers=ctx["t1_headers"])
    assert list_res.status_code == 200
    assert any(s["id"] == sem_id for s in list_res.json())
    assert client.get(f"/api/semesters/{sem_id}", headers=ctx["t1_headers"]).status_code == 200
    assert client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t1_headers"]).status_code == 200


def test_f02_legacy_teacher_semester_workflow_preserved(client, db_engine):
    # Ensure non-institutional context (no Institution row) preserves full legacy semester CRUD
    with Session(db_engine) as session:
        assert session.query(Institution).first() is None

    _, leg_headers = _make_user(db_engine, role="teacher", prefix="leg_sem_t")
    create_res = client.post(
        "/api/semesters",
        json={
            "name": "Legacy Fall 2026",
            "academic_year": "2026-27",
            "start_date": "2026-08-01",
            "end_date": "2026-12-15",
            "status": "active",
            "program": "B.Tech",
        },
        headers=leg_headers,
    )
    assert create_res.status_code == 201
    sem_id = create_res.json()["id"]
    assert create_res.json()["academic_unit_id"] is None

    assert client.put(f"/api/semesters/{sem_id}", json={"name": "Legacy Fall Revised"}, headers=leg_headers).status_code == 200
    assert client.post(f"/api/semesters/{sem_id}/subjects", json={"name": "Legacy Subj"}, headers=leg_headers).status_code == 201
    assert client.post(f"/api/semesters/{sem_id}/finalize", headers=leg_headers).status_code == 200
    assert client.post(f"/api/semesters/{sem_id}/archive", headers=leg_headers).status_code == 200
    assert client.delete(f"/api/semesters/{sem_id}", headers=leg_headers).status_code == 200
