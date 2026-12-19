import io
import uuid
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment, Subject
from app.models.institution import AcademicUnit, AdminUnitScope, ClassSubjectTeacher, Institution
from app.models.semester import Semester
from app.models.user import User

PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Phase 3A Test) >>\nendobj\n%%EOF"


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


def _seed_institutional_setup(client, db_engine):
    adm_id, adm_headers = _make_user(db_engine, role="admin", prefix="p3a_adm")
    other_adm_id, other_adm_headers = _make_user(db_engine, role="admin", prefix="p3a_other_adm")
    t1_id, t1_headers = _make_user(db_engine, role="teacher", prefix="p3a_t1")
    t2_id, t2_headers = _make_user(db_engine, role="teacher", prefix="p3a_t2")
    t3_id, t3_headers = _make_user(db_engine, role="teacher", prefix="p3a_t3")
    s1_id, s1_headers = _make_user(db_engine, role="student", prefix="p3a_s1")

    with Session(db_engine) as session:
        inst = Institution(name="Phase 3A University", code="P3AU")
        session.add(inst)
        session.flush()

        dept_cs = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="Computer Science",
            code="CS3A",
            unit_type="department",
        )
        dept_ee = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=None,
            name="Electrical",
            code="EE3A",
            unit_type="department",
        )
        session.add_all([dept_cs, dept_ee])
        session.flush()

        session.add(AdminUnitScope(admin_user_id=adm_id, academic_unit_id=dept_cs.id))
        session.add(AdminUnitScope(admin_user_id=other_adm_id, academic_unit_id=dept_ee.id))
        session.commit()
        dept_cs_id = dept_cs.id

    sem_res = client.post(
        f"/api/institution/units/{dept_cs_id}/semesters",
        json={
            "name": "Fall 2026",
            "academic_year": "2026-27",
            "start_date": "2026-08-01",
            "end_date": "2026-12-20",
        },
        headers=adm_headers,
    )
    assert sem_res.status_code == 201
    sem_id = sem_res.json()["id"]

    cls_res = client.post(
        f"/api/institution/units/{dept_cs_id}/classes",
        json={"name": "CS-401", "semester_id": sem_id},
        headers=adm_headers,
    )
    assert cls_res.status_code == 201
    cls_id = cls_res.json()["id"]
    join_code = cls_res.json()["join_code"]

    algo_id = client.post(
        f"/api/institution/classes/{cls_id}/subjects",
        json={"name": "Algorithms"},
        headers=adm_headers,
    ).json()["id"]
    net_id = client.post(
        f"/api/institution/classes/{cls_id}/subjects",
        json={"name": "Networks"},
        headers=adm_headers,
    ).json()["id"]

    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/subjects/{algo_id}/teacher",
            json={"teacher_id": t1_id},
            headers=adm_headers,
        ).status_code
        == 200
    )
    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/subjects/{net_id}/teacher",
            json={"teacher_id": t2_id},
            headers=adm_headers,
        ).status_code
        == 200
    )
    assert client.post("/api/classes/join", json={"join_code": join_code}, headers=s1_headers).status_code == 200

    due_iso = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    algo_asgn_res = client.post(
        "/api/assignments",
        json={
            "title": "Algo Trees HW",
            "subject": "Algorithms",
            "subject_id": algo_id,
            "class_id": cls_id,
            "semester_id": sem_id,
            "due_date": due_iso,
            "description": "Balanced trees",
            "unit": 1,
            "max_marks": 100.0,
        },
        headers=t1_headers,
    )
    assert algo_asgn_res.status_code == 201
    algo_asgn_id = algo_asgn_res.json()["id"]

    net_asgn_res = client.post(
        "/api/assignments",
        json={
            "title": "Net Sockets Lab",
            "subject": "Networks",
            "subject_id": net_id,
            "class_id": cls_id,
            "semester_id": sem_id,
            "due_date": due_iso,
            "description": "TCP client",
            "unit": 1,
            "max_marks": 100.0,
        },
        headers=t2_headers,
    )
    assert net_asgn_res.status_code == 201
    net_asgn_id = net_asgn_res.json()["id"]

    sub1 = client.post(
        f"/api/assignments/{algo_asgn_id}/submissions",
        files={"file": ("algo_s1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=s1_headers,
    )
    assert sub1.status_code == 201
    sub1_id = sub1.json()["id"]

    sub2 = client.post(
        f"/api/assignments/{net_asgn_id}/submissions",
        files={"file": ("net_s1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
        headers=s1_headers,
    )
    assert sub2.status_code == 201
    sub2_id = sub2.json()["id"]

    assert (
        client.put(
            f"/api/assignments/{algo_asgn_id}/submissions/{sub1_id}/grade",
            json={"grade": 92.0, "feedback": "Great trees"},
            headers=t1_headers,
        ).status_code
        == 200
    )
    assert client.post(f"/api/assignments/{algo_asgn_id}/submissions/{sub1_id}/release", headers=t1_headers).status_code == 200

    assert (
        client.put(
            f"/api/assignments/{net_asgn_id}/submissions/{sub2_id}/grade",
            json={"grade": 78.0, "feedback": "Good sockets"},
            headers=t2_headers,
        ).status_code
        == 200
    )
    assert client.post(f"/api/assignments/{net_asgn_id}/submissions/{sub2_id}/release", headers=t2_headers).status_code == 200

    return {
        "adm_headers": adm_headers,
        "other_adm_headers": other_adm_headers,
        "t1_id": t1_id,
        "t1_headers": t1_headers,
        "t2_id": t2_id,
        "t2_headers": t2_headers,
        "t3_id": t3_id,
        "t3_headers": t3_headers,
        "s1_id": s1_id,
        "s1_headers": s1_headers,
        "sem_id": sem_id,
        "cls_id": cls_id,
        "algo_id": algo_id,
        "net_id": net_id,
        "algo_asgn_id": algo_asgn_id,
        "net_asgn_id": net_asgn_id,
        "sub1_id": sub1_id,
        "sub2_id": sub2_id,
    }


def test_gradebook_csv_cst_isolation_and_unassigned_rejection(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    cls_id = ctx["cls_id"]

    t1_csv = client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["t1_headers"])
    assert t1_csv.status_code == 200
    assert "Algo Trees HW" in t1_csv.text
    assert "92.0" in t1_csv.text
    assert "Net Sockets Lab" not in t1_csv.text
    assert "78.0" not in t1_csv.text

    t2_csv = client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["t2_headers"])
    assert t2_csv.status_code == 200
    assert "Net Sockets Lab" in t2_csv.text
    assert "78.0" in t2_csv.text
    assert "Algo Trees HW" not in t2_csv.text
    assert "92.0" not in t2_csv.text

    assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["t3_headers"]).status_code == 403
    assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["s1_headers"]).status_code == 403


def test_institutional_class_policy_admin_control_and_teacher_read_only(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    cls_id = ctx["cls_id"]

    # Before configuration -> 404 for assigned teacher & scoped admin, 403 for unassigned teacher & out-of-scope admin
    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["t1_headers"]).status_code == 404
    assert client.get(f"/api/institution/classes/{cls_id}/policy", headers=ctx["adm_headers"]).status_code == 404
    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["t3_headers"]).status_code == 403
    assert client.get(f"/api/institution/classes/{cls_id}/policy", headers=ctx["other_adm_headers"]).status_code == 403
    # Role boundary preserved on teacher/student /api/classes/{id}/policy route
    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["adm_headers"]).status_code == 403

    # Scoped Admin configures policy; out-of-scope Admin & Teachers are rejected
    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/policy",
            json={"require_physical_sign": True, "allow_late": False},
            headers=ctx["other_adm_headers"],
        ).status_code
        == 403
    )
    adm_put = client.put(
        f"/api/institution/classes/{cls_id}/policy",
        json={"require_physical_sign": True, "allow_late": False},
        headers=ctx["adm_headers"],
    )
    assert adm_put.status_code == 200
    assert adm_put.json()["require_physical_sign"] is True
    assert adm_put.json()["allow_late"] is False

    # Assigned Teachers read policy (200), unassigned Teacher blocked (403), Teachers cannot modify (403)
    for headers in (ctx["t1_headers"], ctx["t2_headers"]):
        pol_res = client.get(f"/api/classes/{cls_id}/policy", headers=headers)
        assert pol_res.status_code == 200
        assert pol_res.json()["require_physical_sign"] is True
        assert pol_res.json()["allow_late"] is False
        assert (
            client.put(
                f"/api/classes/{cls_id}/policy",
                json={"require_physical_sign": False},
                headers=headers,
            ).status_code
            == 403
        )

    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["t3_headers"]).status_code == 403


def test_quick_sign_grid_cst_subject_level_isolation(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    cls_id = ctx["cls_id"]

    t1_grid = client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=ctx["t1_headers"])
    assert t1_grid.status_code == 200
    assert [row["assignment_id"] for row in t1_grid.json()] == [ctx["algo_asgn_id"]]

    t2_grid = client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=ctx["t2_headers"])
    assert t2_grid.status_code == 200
    assert [row["assignment_id"] for row in t2_grid.json()] == [ctx["net_asgn_id"]]

    # Filtering by another teacher's assignment_id fails closed
    assert (
        client.get(
            f"/api/classes/{cls_id}/quick-sign-grid?assignment_id={ctx['net_asgn_id']}",
            headers=ctx["t1_headers"],
        ).status_code
        == 403
    )
    assert client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=ctx["t3_headers"]).status_code == 403


def test_semester_routes_cst_read_access_isolation_and_reassignment(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    sem_id = ctx["sem_id"]
    cls_id = ctx["cls_id"]

    # T1 & T2 read semester dashboard, classes, subject performance, report & CSV strictly scoped to own CST assignments
    t1_dash = client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t1_headers"])
    assert t1_dash.status_code == 200
    assert t1_dash.json()["statistics"]["assignment_count"] == 1
    assert t1_dash.json()["subjects"][0]["assignments_count"] == 1

    assert [c["id"] for c in client.get(f"/api/semesters/{sem_id}/subjects", headers=ctx["t1_headers"]).json()] == [cls_id]

    t1_perf = client.get(f"/api/semesters/{sem_id}/subjects/{cls_id}/performance", headers=ctx["t1_headers"])
    assert t1_perf.status_code == 200
    assert t1_perf.json()["total_assignments"] == 1
    assert t1_perf.json()["students"][0]["average_score"] == 92.0

    t2_perf = client.get(f"/api/semesters/{sem_id}/subjects/{cls_id}/performance", headers=ctx["t2_headers"])
    assert t2_perf.status_code == 200
    assert t2_perf.json()["total_assignments"] == 1
    assert t2_perf.json()["students"][0]["average_score"] == 78.0

    t1_rep = client.get(f"/api/semesters/{sem_id}/report", headers=ctx["t1_headers"])
    assert t1_rep.status_code == 200
    assert t1_rep.json()["summary"]["total_assignments"] == 1
    assert t1_rep.json()["subject_performances"][0]["class_average"] == 92.0

    t1_csv = client.get(f"/api/semesters/{sem_id}/report/export-csv", headers=ctx["t1_headers"])
    assert t1_csv.status_code == 200
    assert "92.0%" in t1_csv.text

    # Unassigned teacher denied across all semester read routes; all teachers blocked from institutional semester mutations
    for url in (
        f"/api/semesters/{sem_id}/dashboard",
        f"/api/semesters/{sem_id}/subjects",
        f"/api/semesters/{sem_id}/subjects/{cls_id}/performance",
        f"/api/semesters/{sem_id}/report",
        f"/api/semesters/{sem_id}/report/export-csv",
    ):
        assert client.get(url, headers=ctx["t3_headers"]).status_code == 403

    assert client.put(f"/api/semesters/{sem_id}", json={"name": "Hijack"}, headers=ctx["t1_headers"]).status_code == 403
    assert client.post(f"/api/semesters/{sem_id}/archive", headers=ctx["t1_headers"]).status_code == 403
    assert client.post(f"/api/semesters/{sem_id}/finalize", headers=ctx["t1_headers"]).status_code == 403
    assert client.post(f"/api/semesters/{sem_id}/subjects", json={"name": "Rogue"}, headers=ctx["t1_headers"]).status_code == 404

    # Reassign Algorithms T1 -> T3 transfers semester read access and revokes T1 immediately
    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/subjects/{ctx['algo_id']}/teacher",
            json={"teacher_id": ctx["t3_id"]},
            headers=ctx["adm_headers"],
        ).status_code
        == 200
    )
    assert client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/semesters/{sem_id}/subjects/{cls_id}/performance", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/semesters/{sem_id}/report", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t3_headers"]).status_code == 200
    assert client.get(f"/api/semesters/{sem_id}/subjects/{cls_id}/performance", headers=ctx["t3_headers"]).status_code == 200


def test_standalone_assignment_rejected_for_institutional_teachers(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    # Pre-existing legacy standalone DB record remains intact
    with Session(db_engine) as session:
        legacy_standalone = Assignment(
            title="Legacy Preserved Standalone",
            subject="General",
            description="Pre-existing",
            due_date=datetime.now(timezone.utc) + timedelta(days=4),
            status="active",
            class_id=None,
            created_by_id=ctx["t3_id"],
        )
        session.add(legacy_standalone)
        session.commit()
        legacy_id = legacy_standalone.id

    # Both assigned (t1) and unassigned (t3) institutional teachers are rejected from creating new standalone assignments
    for headers in (ctx["t1_headers"], ctx["t3_headers"]):
        json_res = client.post(
            "/api/assignments",
            json={
                "title": "Standalone Attempt JSON",
                "subject": "Algorithms",
                "class_id": None,
                "due_date": due_iso,
                "description": "Should fail",
            },
            headers=headers,
        )
        assert json_res.status_code == 422

        form_res = client.post(
            "/api/assignments",
            data={
                "title": "Standalone Attempt Form",
                "subject": "Algorithms",
                "due_date": due_iso,
                "description": "Should fail",
            },
            files={"file": ("standalone.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=headers,
        )
        assert form_res.status_code == 422

    # Pre-existing record was not modified or deleted
    with Session(db_engine) as session:
        row = session.query(Assignment).filter(Assignment.id == legacy_id).first()
        assert row is not None
        assert row.class_id is None


def test_legacy_class_policy_gradebook_quick_sign_and_semester_compatibility(client, db_engine):
    owner_id, owner_headers = _make_user(db_engine, role="teacher", prefix="leg_own")
    other_id, other_headers = _make_user(db_engine, role="teacher", prefix="leg_oth")
    stu_id, stu_headers = _make_user(db_engine, role="student", prefix="leg_stu")

    with Session(db_engine) as session:
        sem = Semester(
            name="Legacy Spring",
            academic_year="2025-26",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 5, 30),
            status="active",
            teacher_id=owner_id,
        )
        session.add(sem)
        session.flush()

        cls = Class(
            name="LEG-101",
            description="Legacy Class",
            join_code=f"LEG{uuid.uuid4().hex[:5].upper()}",
            teacher_id=owner_id,
            semester_id=sem.id,
        )
        session.add(cls)
        session.flush()

        subj = Subject(name="Legacy Physics", class_id=cls.id)
        session.add(subj)
        session.flush()

        session.add(ClassEnrollment(class_id=cls.id, student_id=stu_id))
        asgn = Assignment(
            title="Legacy HW",
            subject="Legacy Physics",
            subject_id=subj.id,
            description="Problems",
            due_date=datetime.now(timezone.utc) + timedelta(days=5),
            status="active",
            class_id=cls.id,
            semester_id=sem.id,
            created_by_id=owner_id,
            unit=1,
            max_marks=100.0,
        )
        session.add(asgn)
        session.commit()
        sem_id, cls_id, asgn_id = sem.id, cls.id, asgn.id

    # Legacy owner retains full read + write policy, gradebook, quick-sign, and semester endpoints
    put_pol = client.put(
        f"/api/classes/{cls_id}/policy",
        json={"require_physical_sign": False, "allow_late": True},
        headers=owner_headers,
    )
    assert put_pol.status_code == 200
    assert client.get(f"/api/classes/{cls_id}/policy", headers=owner_headers).status_code == 200
    assert "Legacy HW" in client.get(f"/api/classes/{cls_id}/gradebook/export", headers=owner_headers).text
    assert client.get(f"/api/classes/{cls_id}/quick-sign-grid?assignment_id={asgn_id}", headers=owner_headers).status_code == 200
    assert client.get(f"/api/semesters/{sem_id}/dashboard", headers=owner_headers).status_code == 200
    assert client.get(f"/api/semesters/{sem_id}/report", headers=owner_headers).status_code == 200

    # Other teacher and student still blocked from teacher-only operations
    assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=other_headers).status_code == 403
    assert client.put(f"/api/classes/{cls_id}/policy", json={"allow_late": False}, headers=other_headers).status_code == 403
    assert client.get(f"/api/semesters/{sem_id}/dashboard", headers=other_headers).status_code == 403
    assert client.get(f"/api/classes/{cls_id}/policy", headers=stu_headers).status_code == 200


def test_serialize_semester_and_list_subjects_isolation_across_endpoints(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    sem_id = ctx["sem_id"]
    cls_id = ctx["cls_id"]

    # Seed a second class (CS-402) in the SAME semester taught by T2 with a second enrolled student S2
    s2_id, s2_headers = _make_user(db_engine, role="student", prefix="p3a_s2")
    cls2_res = client.post(
        f"/api/institution/units/{client.get('/api/institution/units', headers=ctx['adm_headers']).json()[0]['id']}/classes",
        json={"name": "CS-402", "semester_id": sem_id},
        headers=ctx["adm_headers"],
    )
    assert cls2_res.status_code == 201
    cls2_id = cls2_res.json()["id"]
    os_subj_id = client.post(
        f"/api/institution/classes/{cls2_id}/subjects",
        json={"name": "Operating Systems"},
        headers=ctx["adm_headers"],
    ).json()["id"]
    assert (
        client.put(
            f"/api/institution/classes/{cls2_id}/subjects/{os_subj_id}/teacher",
            json={"teacher_id": ctx["t2_id"]},
            headers=ctx["adm_headers"],
        ).status_code
        == 200
    )
    assert client.post("/api/classes/join", json={"join_code": cls2_res.json()["join_code"]}, headers=s2_headers).status_code == 200

    due_iso = (datetime.now(timezone.utc) + timedelta(days=6)).isoformat()
    os_asgn = client.post(
        "/api/assignments",
        json={
            "title": "OS Scheduling Lab",
            "subject": "Operating Systems",
            "subject_id": os_subj_id,
            "class_id": cls2_id,
            "semester_id": sem_id,
            "due_date": due_iso,
            "description": "CFS lab",
            "unit": 1,
        },
        headers=ctx["t2_headers"],
    )
    assert os_asgn.status_code == 201
    assert (
        client.post(
            f"/api/assignments/{os_asgn.json()['id']}/submissions",
            files={"file": ("os_s2.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=s2_headers,
        ).status_code
        == 201
    )

    # Admin sees full unfiltered totals across CS-401 + CS-402 (2 classes, 2 distinct students, 3 assignments, 3 submissions)
    unit_id = client.get("/api/institution/units", headers=ctx["adm_headers"]).json()[0]["id"]
    adm_sem = client.get(f"/api/institution/units/{unit_id}/semesters", headers=ctx["adm_headers"]).json()[0]
    assert adm_sem["subject_count"] == 2
    assert adm_sem["student_count"] == 2
    assert adm_sem["assignment_count"] == 3
    assert adm_sem["submission_count"] == 3

    # T1 only teaches Algorithms in CS-401: list, detail, dashboard nested, report nested, and subjects endpoint must NEVER reflect T2's Networks or CS-402
    for sem_obj in (
        client.get("/api/semesters", headers=ctx["t1_headers"]).json()[0],
        client.get(f"/api/semesters/{sem_id}", headers=ctx["t1_headers"]).json(),
        client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t1_headers"]).json()["selected_semester"],
        client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t1_headers"]).json()["available_semesters"][0],
        client.get(f"/api/semesters/{sem_id}/report", headers=ctx["t1_headers"]).json()["semester"],
    ):
        assert sem_obj["subject_count"] == 1
        assert sem_obj["student_count"] == 1
        assert sem_obj["assignment_count"] == 1
        assert sem_obj["submission_count"] == 1
        assert sem_obj["completion_rate"] == 100.0

    # list_semester_subjects returns ONLY CS-401 for T1 with assignment_count == 1 (excludes T2's Networks assignment in CS-401)
    t1_subjects = client.get(f"/api/semesters/{sem_id}/subjects", headers=ctx["t1_headers"]).json()
    assert [c["id"] for c in t1_subjects] == [cls_id]
    assert t1_subjects[0]["assignment_count"] == 1

    # T2 teaches Networks in CS-401 and Operating Systems in CS-402 -> sees both classes and exact scoped counts (2 assignments, 2 students, 2 submissions)
    t2_sem = client.get(f"/api/semesters/{sem_id}", headers=ctx["t2_headers"]).json()
    assert t2_sem["subject_count"] == 2
    assert t2_sem["student_count"] == 2
    assert t2_sem["assignment_count"] == 2
    assert t2_sem["submission_count"] == 2


def test_multi_subject_teacher_and_reassignment_revocation_on_all_phase3a_routes(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    cls_id = ctx["cls_id"]
    sem_id = ctx["sem_id"]

    # Add Compilers in CS-401 and assign ALSO to T1 (T1 now holds Algorithms + Compilers; T2 holds Networks)
    comp_id = client.post(
        f"/api/institution/classes/{cls_id}/subjects",
        json={"name": "Compilers"},
        headers=ctx["adm_headers"],
    ).json()["id"]
    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/subjects/{comp_id}/teacher",
            json={"teacher_id": ctx["t1_id"]},
            headers=ctx["adm_headers"],
        ).status_code
        == 200
    )

    due_iso = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    comp_asgn = client.post(
        "/api/assignments",
        json={
            "title": "Lexer Lab",
            "subject": "Compilers",
            "subject_id": comp_id,
            "class_id": cls_id,
            "semester_id": sem_id,
            "due_date": due_iso,
            "description": "DFA lexer",
            "unit": 1,
            "max_marks": 50.0,
        },
        headers=ctx["t1_headers"],
    )
    assert comp_asgn.status_code == 201
    comp_asgn_id = comp_asgn.json()["id"]
    assert (
        client.post(
            f"/api/assignments/{comp_asgn_id}/submissions",
            files={"file": ("comp_s1.pdf", io.BytesIO(PDF_BYTES), "application/pdf")},
            headers=ctx["s1_headers"],
        ).status_code
        == 201
    )

    # Admin configures class policy & an unenrolled student exists
    _, unenrolled_headers = _make_user(db_engine, role="student", prefix="p3a_un")
    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/policy",
            json={"require_physical_sign": True},
            headers=ctx["adm_headers"],
        ).status_code
        == 200
    )

    # Multi-subject T1 sees BOTH Algorithms + Compilers across CSV, Quick Sign, and semester aggregates (excluding T2's Networks)
    t1_csv = client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["t1_headers"])
    assert t1_csv.status_code == 200
    assert "Algo Trees HW" in t1_csv.text
    assert "Lexer Lab" in t1_csv.text
    assert "Net Sockets Lab" not in t1_csv.text

    t1_grid = client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=ctx["t1_headers"])
    assert t1_grid.status_code == 200
    assert {r["assignment_id"] for r in t1_grid.json()} == {ctx["algo_asgn_id"], comp_asgn_id}

    t1_sem = client.get(f"/api/semesters/{sem_id}", headers=ctx["t1_headers"]).json()
    assert t1_sem["assignment_count"] == 2
    assert t1_sem["submission_count"] == 2

    # Unenrolled student denied on class policy; Teacher & Student denied on Admin policy endpoints
    assert client.get(f"/api/classes/{cls_id}/policy", headers=unenrolled_headers).status_code == 403
    for non_adm_headers in (ctx["t1_headers"], ctx["s1_headers"], unenrolled_headers):
        assert client.get(f"/api/institution/classes/{cls_id}/policy", headers=non_adm_headers).status_code == 403
        assert (
            client.put(
                f"/api/institution/classes/{cls_id}/policy",
                json={"allow_late": False},
                headers=non_adm_headers,
            ).status_code
            == 403
        )

    # Unassign Compilers, reassign Algorithms T1 -> T3 => T1 loses gradebook export, Quick Sign, policy read, and semester read
    assert (
        client.delete(
            f"/api/institution/classes/{cls_id}/subjects/{comp_id}/teacher",
            headers=ctx["adm_headers"],
        ).status_code
        == 204
    )
    assert (
        client.put(
            f"/api/institution/classes/{cls_id}/subjects/{ctx['algo_id']}/teacher",
            json={"teacher_id": ctx["t3_id"]},
            headers=ctx["adm_headers"],
        ).status_code
        == 200
    )

    assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/semesters/{sem_id}", headers=ctx["t1_headers"]).status_code == 403
    assert client.get(f"/api/semesters/{sem_id}/dashboard", headers=ctx["t1_headers"]).status_code == 403

    # T3 gains Algorithms on all newly aligned endpoints (excluding unassigned Compilers & T2's Networks)
    t3_csv = client.get(f"/api/classes/{cls_id}/gradebook/export", headers=ctx["t3_headers"])
    assert t3_csv.status_code == 200
    assert "Algo Trees HW" in t3_csv.text
    assert "Lexer Lab" not in t3_csv.text
    assert "Net Sockets Lab" not in t3_csv.text
    assert [r["assignment_id"] for r in client.get(f"/api/classes/{cls_id}/quick-sign-grid", headers=ctx["t3_headers"]).json()] == [ctx["algo_asgn_id"]]
    assert client.get(f"/api/classes/{cls_id}/policy", headers=ctx["t3_headers"]).status_code == 200


def test_zero_cst_institutional_teacher_and_hybrid_detach_blocked(client, db_engine):
    ctx = _seed_institutional_setup(client, db_engine)
    due_iso = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()

    # T3 has ZERO ClassSubjectTeacher rows: blocked from standalone & unowned class/subject combinations
    assert (
        client.post(
            "/api/assignments",
            json={
                "title": "Zero CST Unowned Subject",
                "subject": "Algorithms",
                "subject_id": ctx["algo_id"],
                "class_id": ctx["cls_id"],
                "due_date": due_iso,
                "description": "Denied",
            },
            headers=ctx["t3_headers"],
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/assignments",
            json={
                "title": "Zero CST Invented Class",
                "subject": "Math",
                "class_id": 999999,
                "due_date": due_iso,
                "description": "Not found",
            },
            headers=ctx["t3_headers"],
        ).status_code
        == 404
    )

    # Hybrid case: T1 (institutional teacher) owns an older legacy class + legacy assignment and also has a pre-existing standalone record
    with Session(db_engine) as session:
        leg_cls = Class(
            name="Hybrid Legacy 101",
            join_code=f"HYB{uuid.uuid4().hex[:5].upper()}",
            teacher_id=ctx["t1_id"],
            academic_unit_id=None,
        )
        session.add(leg_cls)
        session.flush()
        leg_subj = Subject(name="Legacy Math", class_id=leg_cls.id)
        session.add(leg_subj)
        session.flush()
        leg_asgn = Assignment(
            title="Legacy Class HW",
            subject="Legacy Math",
            subject_id=leg_subj.id,
            description="Original",
            due_date=datetime.now(timezone.utc) + timedelta(days=4),
            status="active",
            class_id=leg_cls.id,
            created_by_id=ctx["t1_id"],
            unit=1,
        )
        pre_standalone = Assignment(
            title="Old Standalone",
            subject="General",
            description="Still editable",
            due_date=datetime.now(timezone.utc) + timedelta(days=4),
            status="active",
            class_id=None,
            created_by_id=ctx["t1_id"],
        )
        session.add_all([leg_asgn, pre_standalone])
        session.commit()
        leg_cls_id, leg_asgn_id, pre_standalone_id = leg_cls.id, leg_asgn.id, pre_standalone.id

    # Institutional teacher CANNOT detach their legacy class assignment into standalone (JSON or multipart)
    assert (
        client.put(
            f"/api/assignments/{leg_asgn_id}",
            json={"class_id": None},
            headers=ctx["t1_headers"],
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/assignments/{leg_asgn_id}",
            data={"class_id": "null"},
            headers=ctx["t1_headers"],
        ).status_code
        == 422
    )
    with Session(db_engine) as session:
        assert session.query(Assignment).filter(Assignment.id == leg_asgn_id).first().class_id == leg_cls_id

    # Pre-existing legacy standalone assignment remains editable without error
    upd_pre = client.put(
        f"/api/assignments/{pre_standalone_id}",
        json={"title": "Old Standalone Updated", "class_id": None},
        headers=ctx["t1_headers"],
    )
    assert upd_pre.status_code == 200
    assert upd_pre.json()["title"] == "Old Standalone Updated"
    assert upd_pre.json()["class_id"] is None
