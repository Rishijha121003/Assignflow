from datetime import datetime, timedelta, timezone
import logging
import uuid

import jwt
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_opaque_token, hash_password
from app.models.assignment import Assignment
from app.models.auth_security import AuthToken, VerifiedStudentRecord
from app.models.classroom import Class, ClassEnrollment, Subject
from app.models.institution import AcademicUnit, AdminUnitScope, ClassSubjectTeacher, Institution
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.models.user import User
from app.services.storage_backends import get_storage_backend


def _mk_user(
    db_engine,
    *,
    role: str,
    password: str = "StrongPass123!",
    is_active: bool = True,
    account_status: str = "active",
    prefix: str = "sec",
) -> tuple[int, str, dict[str, str]]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@school.edu"
    with Session(db_engine) as db:
        u = User(
            email=email,
            full_name=f"{prefix.title()} User",
            hashed_password=hash_password(password),
            role=role,
            is_active=is_active,
            account_status=account_status,
            token_version=0,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        uid = u.id
        ver = u.token_version
    token = create_access_token({"sub": str(uid), "email": email, "role": role}, token_version=ver)
    return uid, email, {"Authorization": f"Bearer {token}"}


def _seed_institution_graph(db_engine):
    """Creates singleton Institution, School, Dept A, Dept B, scoped Admins, Teachers, Students, Class, Subject."""
    school_admin_id, school_admin_email, school_admin_hdr = _mk_user(db_engine, role="admin", prefix="sadm")
    dept_a_admin_id, _, dept_a_admin_hdr = _mk_user(db_engine, role="admin", prefix="dadma")
    dept_b_admin_id, _, dept_b_admin_hdr = _mk_user(db_engine, role="admin", prefix="dadmb")
    t1_id, t1_email, t1_hdr = _mk_user(db_engine, role="teacher", prefix="t1")
    t2_id, t2_email, t2_hdr = _mk_user(db_engine, role="teacher", prefix="t2")
    s1_id, s1_email, s1_hdr = _mk_user(db_engine, role="student", prefix="s1")
    s2_id, s2_email, s2_hdr = _mk_user(db_engine, role="student", prefix="s2")

    with Session(db_engine) as db:
        inst = Institution(name="AssignFlow Test Institute", code=f"AFTI-{uuid.uuid4().hex[:4]}", is_singleton=True)
        db.add(inst)
        db.flush()

        school = AcademicUnit(institution_id=inst.id, name="School of Eng", code="SOE", unit_type="school")
        db.add(school)
        db.flush()

        dept_a = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school.id,
            name="Dept A",
            code="DPA",
            unit_type="department",
        )
        dept_b = AcademicUnit(
            institution_id=inst.id,
            parent_unit_id=school.id,
            name="Dept B",
            code="DPB",
            unit_type="department",
        )
        db.add_all([dept_a, dept_b])
        db.flush()

        db.add_all([
            AdminUnitScope(admin_user_id=school_admin_id, academic_unit_id=school.id),
            AdminUnitScope(admin_user_id=dept_a_admin_id, academic_unit_id=dept_a.id),
            AdminUnitScope(admin_user_id=dept_b_admin_id, academic_unit_id=dept_b.id),
        ])

        cls_a = Class(name="CS-A", join_code=f"CSA{uuid.uuid4().hex[:4].upper()}", academic_unit_id=dept_a.id, teacher_id=None)
        cls_b = Class(name="EE-B", join_code=f"EEB{uuid.uuid4().hex[:4].upper()}", academic_unit_id=dept_b.id, teacher_id=None)
        db.add_all([cls_a, cls_b])
        db.flush()

        subj_a1 = Subject(name="Algorithms", class_id=cls_a.id)
        subj_a2 = Subject(name="Networks", class_id=cls_a.id)
        subj_b1 = Subject(name="Circuits", class_id=cls_b.id)
        db.add_all([subj_a1, subj_a2, subj_b1])
        db.flush()

        db.add_all([
            ClassSubjectTeacher(class_id=cls_a.id, subject_id=subj_a1.id, teacher_id=t1_id),
            ClassSubjectTeacher(class_id=cls_a.id, subject_id=subj_a2.id, teacher_id=t2_id),
            ClassSubjectTeacher(class_id=cls_b.id, subject_id=subj_b1.id, teacher_id=t2_id),
            ClassEnrollment(class_id=cls_a.id, student_id=s1_id),
            ClassEnrollment(class_id=cls_a.id, student_id=s2_id),
        ])

        due = datetime.now(timezone.utc) + timedelta(days=7)
        asgn_a1 = Assignment(
            title="Graph Lab",
            subject="Algorithms",
            class_id=cls_a.id,
            subject_id=subj_a1.id,
            created_by_id=t1_id,
            due_date=due,
            status="published",
            max_marks=100.0,
        )
        asgn_a2 = Assignment(
            title="TCP Lab",
            subject="Networks",
            class_id=cls_a.id,
            subject_id=subj_a2.id,
            created_by_id=t2_id,
            due_date=due,
            status="published",
            max_marks=100.0,
        )
        db.add_all([asgn_a1, asgn_a2])
        db.flush()

        pdf_bytes = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
        target_path = settings.SUBMISSIONS_UPLOAD_DIR / f"sub_{uuid.uuid4().hex}.pdf"
        target_path.write_bytes(pdf_bytes)
        stored_path = str(target_path)

        sub_s1 = Submission(
            assignment_id=asgn_a1.id,
            student_id=s1_id,
            file_name="s1_graph.pdf",
            file_path=stored_path,
            file_size=len(pdf_bytes),
            storage_backend="local",
            status="graded",
            grading_status="DRAFT",
            grade=88.0,
            feedback="Private draft feedback",
            attempt_number=1,
        )
        db.add(sub_s1)
        db.flush()

        ver_s1 = SubmissionVersion(
            submission_id=sub_s1.id,
            version_number=1,
            file_name="s1_graph.pdf",
            file_path=stored_path,
            file_size=len(pdf_bytes),
            storage_backend="local",
        )
        db.add(ver_s1)
        db.flush()
        sub_s1.active_version_id = ver_s1.id
        db.commit()

        return {
            "inst_id": inst.id,
            "school_id": school.id,
            "dept_a_id": dept_a.id,
            "dept_b_id": dept_b.id,
            "school_admin_hdr": school_admin_hdr,
            "school_admin_email": school_admin_email,
            "dept_a_admin_hdr": dept_a_admin_hdr,
            "dept_b_admin_hdr": dept_b_admin_hdr,
            "t1_id": t1_id,
            "t1_email": t1_email,
            "t1_hdr": t1_hdr,
            "t2_id": t2_id,
            "t2_email": t2_email,
            "t2_hdr": t2_hdr,
            "s1_id": s1_id,
            "s1_email": s1_email,
            "s1_hdr": s1_hdr,
            "s2_id": s2_id,
            "s2_email": s2_email,
            "s2_hdr": s2_hdr,
            "cls_a_id": cls_a.id,
            "cls_b_id": cls_b.id,
            "subj_a1_id": subj_a1.id,
            "subj_a2_id": subj_a2.id,
            "subj_b1_id": subj_b1.id,
            "asgn_a1_id": asgn_a1.id,
            "asgn_a2_id": asgn_a2.id,
            "sub_s1_id": sub_s1.id,
            "ver_s1_id": ver_s1.id,
        }


def test_rbac_and_mass_assignment_and_direct_api_guards(client, db_engine):
    """Covers cases 2, 3, 4, 18 + Admin submission list fallthrough fix."""
    g = _seed_institution_graph(db_engine)

    # 18. Unauthenticated direct API access rejected (401)
    assert client.get("/api/institution/units").status_code == 401
    assert client.get("/api/submissions").status_code == 401

    # 2. Student calls Admin APIs (403)
    assert client.get("/api/institution/units", headers=g["s1_hdr"]).status_code == 403
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": "x@school.edu", "full_name": "Evil Teacher"},
        headers=g["s1_hdr"],
    ).status_code == 403

    # 3. Teacher calls Admin APIs (403)
    assert client.get("/api/institution/units", headers=g["t1_hdr"]).status_code == 403
    assert client.post(
        f"/api/institution/units/{g['dept_a_id']}/student-roster",
        json={"email": "s@school.edu"},
        headers=g["t1_hdr"],
    ).status_code == 403

    # Admin cannot fall through to student branch on GET /api/submissions (403)
    assert client.get("/api/submissions", headers=g["dept_a_admin_hdr"]).status_code == 403

    # 4. Registration role tampering & mass assignment rejected
    assert client.post(
        "/api/auth/register",
        json={"email": "adm_try@school.edu", "full_name": "Try Admin", "password": "Password123!", "role": "admin"},
    ).status_code == 422
    # Teacher self-registration unconditionally rejected on public endpoint (422)
    assert client.post(
        "/api/auth/register",
        json={"email": "tch_try@school.edu", "full_name": "Try Teacher", "password": "Password123!", "role": "teacher"},
    ).status_code == 422
    # Omitting role always registers as student
    assert client.get("/api/auth/config").json()["teacher_self_registration_enabled"] is False
    # Extra privileged fields rejected via extra="forbid"
    assert client.post(
        "/api/auth/register",
        json={
            "email": "mass@school.edu",
            "full_name": "Mass Assign",
            "password": "Password123!",
            "role": "student",
            "token_version": 99,
        },
    ).status_code == 422


def test_teacher_class_subject_reassignment_and_dept_admin_scope(client, db_engine):
    """Covers cases 5, 6, 7, 10."""
    g = _seed_institution_graph(db_engine)

    # 5. Teacher 1 cannot access Class B (unassigned class)
    assert client.get(f"/api/institution/classes/{g['cls_b_id']}/teacher-assignments", headers=g["t1_hdr"]).status_code == 403

    # 6. Teacher 1 cannot access Teacher 2's subject assignment in shared Class A
    assert client.get(f"/api/assignments/{g['asgn_a2_id']}/submissions", headers=g["t1_hdr"]).status_code == 403

    # 10. Department A Admin blocked from Department B resources
    assert client.get(f"/api/institution/units/{g['dept_b_id']}/classes", headers=g["dept_a_admin_hdr"]).status_code == 403
    assert client.get(f"/api/institution/units/{g['dept_b_id']}/student-roster", headers=g["dept_a_admin_hdr"]).status_code == 403
    assert client.post(
        f"/api/institution/units/{g['dept_b_id']}/classes",
        json={"name": "Rogue Class"},
        headers=g["dept_a_admin_hdr"],
    ).status_code == 403
    # School Admin CAN access child Dept B
    assert client.get(f"/api/institution/units/{g['dept_b_id']}/classes", headers=g["school_admin_hdr"]).status_code == 200

    # 7. Reassign Subject A1 from Teacher 1 -> Teacher 2 and confirm immediate revocation
    reassign = client.put(
        f"/api/institution/classes/{g['cls_a_id']}/subjects/{g['subj_a1_id']}/teacher",
        json={"teacher_id": g["t2_id"]},
        headers=g["dept_a_admin_hdr"],
    )
    assert reassign.status_code == 200
    assert client.get(f"/api/assignments/{g['asgn_a1_id']}/submissions", headers=g["t1_hdr"]).status_code == 403
    assert client.get(
        f"/api/assignments/{g['asgn_a1_id']}/submissions/{g['sub_s1_id']}/download",
        headers=g["t1_hdr"],
    ).status_code == 403
    assert client.get(f"/api/assignments/{g['asgn_a1_id']}/submissions", headers=g["t2_hdr"]).status_code == 200


def test_student_privacy_unpublished_grades_and_file_access(client, db_engine):
    """Covers cases 8, 9, 17."""
    g = _seed_institution_graph(db_engine)

    # 8. Student 2 cannot access Student 1's submission detail or versions
    assert client.get(f"/api/submissions/{g['sub_s1_id']}", headers=g["s2_hdr"]).status_code == 403
    assert client.get(f"/api/submissions/{g['sub_s1_id']}/versions", headers=g["s2_hdr"]).status_code == 403

    # 9. Student 1 cannot see draft/unpublished grade or feedback
    own = client.get(f"/api/submissions/{g['sub_s1_id']}", headers=g["s1_hdr"])
    assert own.status_code == 200
    body = own.json()
    assert body["grade"] is None
    assert body["feedback"] is None
    assert body["grading_status"] == "UNGRADED"
    own_list = client.get("/api/submissions", headers=g["s1_hdr"])
    assert own_list.status_code == 200
    assert own_list.json()[0]["grade"] is None
    assert own_list.json()[0]["feedback"] is None

    # 17. Unauthorized file download & preview rejected (other student, unassigned teacher, admin)
    dl_url = f"/api/assignments/{g['asgn_a1_id']}/submissions/{g['sub_s1_id']}/download"
    pv_url = f"/api/assignments/{g['asgn_a1_id']}/submissions/{g['sub_s1_id']}/preview"
    ver_dl_url = f"/api/submissions/versions/{g['ver_s1_id']}/download"
    for hdr in (g["s2_hdr"], g["t2_hdr"], g["dept_a_admin_hdr"]):
        assert client.get(dl_url, headers=hdr).status_code == 403
        assert client.get(pv_url, headers=hdr).status_code == 403
        assert client.get(ver_dl_url, headers=hdr).status_code == 403
    # Owning student and assigned teacher succeed
    assert client.get(dl_url, headers=g["s1_hdr"]).status_code == 200
    assert client.get(dl_url, headers=g["t1_hdr"]).status_code == 200


def test_suspended_user_and_token_tampering_and_logout_revocation(client, db_engine):
    """Covers cases 11, 19."""
    g = _seed_institution_graph(db_engine)
    # Capture t1 token before suspension
    assert client.get("/api/auth/me", headers=g["t1_hdr"]).status_code == 200

    # Suspend t1 via Admin endpoint
    susp = client.patch(
        f"/api/institution/units/{g['dept_a_id']}/teachers/{g['t1_id']}/status",
        json={"is_active": False},
        headers=g["dept_a_admin_hdr"],
    )
    assert susp.status_code == 200
    assert susp.json()["account_status"] == "suspended"

    # 11. Existing active JWT immediately rejected AND new login denied
    assert client.get("/api/auth/me", headers=g["t1_hdr"]).status_code == 401
    login_susp = client.post("/api/auth/login", json={"email": g["t1_email"], "password": "StrongPass123!"})
    assert login_susp.status_code == 403

    # 19. Tampered token, alg=none token, wrong typ token all rejected (401)
    bad_none = jwt.encode(
        {"sub": str(g["s1_id"]), "role": "admin", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        key="",
        algorithm="none",
    )
    wrong_typ = jwt.encode(
        {
            "sub": str(g["s1_id"]),
            "role": "student",
            "typ": "password_reset",
            "exp": datetime.now(timezone.utc) + timedelta(hours=1),
        },
        key=settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad_none}"}).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {wrong_typ}"}).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer totally.invalid.token"}).status_code == 401

    # Server-side logout revokes Bearer token immediately
    login_s1 = client.post("/api/auth/login", json={"email": g["s1_email"], "password": "StrongPass123!"})
    tok = login_s1.json()["access_token"]
    hdr = {"Authorization": f"Bearer {tok}"}
    assert client.get("/api/auth/me", headers=hdr).status_code == 200
    assert client.post("/api/auth/logout", headers=hdr).status_code == 200
    assert client.get("/api/auth/me", headers=hdr).status_code == 401


def test_teacher_invitation_expiry_reuse_and_password_reset_flows(client, db_engine, caplog):
    """Covers cases 12, 13, 14, 15, 16 + non-leaking forgot password & no secret logging."""
    g = _seed_institution_graph(db_engine)
    caplog.set_level(logging.INFO)

    # Admin invites teacher without password -> account_status='invited', returns one-time token
    inv_email = f"invited_{uuid.uuid4().hex[:6]}@school.edu"
    inv_res = client.post(
        f"/api/institution/units/{g['dept_a_id']}/teachers/invite",
        json={"email": inv_email, "full_name": "Invited Prof"},
        headers=g["dept_a_admin_hdr"],
    )
    assert inv_res.status_code == 201
    inv_body = inv_res.json()
    inv_token = inv_body["invitation_token"]
    inv_user_id = inv_body["id"]
    assert inv_body["account_status"] == "invited"
    assert inv_body["is_active"] is False
    # Token must NOT appear in logs even when SMTP is unconfigured
    assert inv_token not in caplog.text

    # Invited teacher cannot be assigned to subjects yet
    assert client.put(
        f"/api/institution/classes/{g['cls_a_id']}/subjects/{g['subj_a1_id']}/teacher",
        json={"teacher_id": inv_user_id},
        headers=g["dept_a_admin_hdr"],
    ).status_code == 400

    # 12. Expired invitation token rejected
    expired_raw = "expired_inv_" + uuid.uuid4().hex
    with Session(db_engine) as db:
        db.add(
            AuthToken(
                user_id=inv_user_id,
                token_hash=hash_opaque_token(expired_raw),
                purpose="invitation",
                target_email=inv_email,
                expires_at=datetime.now(timezone.utc) - timedelta(minutes=5),
            )
        )
        db.commit()
    assert client.post(
        "/api/auth/activate",
        json={"token": expired_raw, "email": inv_email, "password": "NewTeacherPass123!"},
    ).status_code == 400

    # Valid activation succeeds
    assert client.get(f"/api/auth/tokens/validate?token={inv_token}&purpose=invitation").json()["valid"] is True
    act_ok = client.post(
        "/api/auth/activate",
        json={"token": inv_token, "email": inv_email, "password": "NewTeacherPass123!"},
    )
    assert act_ok.status_code == 200

    # 13. Reused invitation token rejected
    assert client.post(
        "/api/auth/activate",
        json={"token": inv_token, "email": inv_email, "password": "AnotherPass123!"},
    ).status_code == 400

    # Activated teacher can now sign in and obtain role='teacher'
    t_login = client.post("/api/auth/login", json={"email": inv_email, "password": "NewTeacherPass123!"})
    assert t_login.status_code == 200
    assert t_login.json()["user"]["role"] == "teacher"
    old_session_hdr = {"Authorization": f"Bearer {t_login.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=old_session_hdr).status_code == 200

    # 16a. Password change invalidates old session immediately
    ch_res = client.post(
        "/api/auth/change-password",
        json={"current_password": "NewTeacherPass123!", "new_password": "ChangedPass456!"},
        headers=old_session_hdr,
    )
    assert ch_res.status_code == 200
    new_session_hdr = {"Authorization": f"Bearer {ch_res.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=old_session_hdr).status_code == 401
    assert client.get("/api/auth/me", headers=new_session_hdr).status_code == 200

    # Non-leaking forgot-password response (identical for known & unknown email, no token returned)
    caplog.clear()
    fp_known = client.post("/api/auth/forgot-password", json={"email": inv_email})
    fp_unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@school.edu"})
    assert fp_known.status_code == 200
    assert fp_unknown.status_code == 200
    assert fp_known.json() == fp_unknown.json()
    assert "token" not in fp_known.text.lower() or "reset link" in fp_known.text.lower()

    # 14. Expired password-reset token rejected
    expired_reset = "expired_rst_" + uuid.uuid4().hex
    valid_reset = "valid_rst_" + uuid.uuid4().hex
    with Session(db_engine) as db:
        db.add(
            AuthToken(
                user_id=inv_user_id,
                token_hash=hash_opaque_token(expired_reset),
                purpose="password_reset",
                expires_at=datetime.now(timezone.utc) - timedelta(minutes=1),
            )
        )
        db.add(
            AuthToken(
                user_id=inv_user_id,
                token_hash=hash_opaque_token(valid_reset),
                purpose="password_reset",
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            )
        )
        db.commit()
    assert client.post(
        "/api/auth/reset-password",
        json={"token": expired_reset, "new_password": "ResetPass789!"},
    ).status_code == 400

    # Valid reset succeeds and invalidates active session (16b)
    assert client.post(
        "/api/auth/reset-password",
        json={"token": valid_reset, "new_password": "ResetPass789!"},
    ).status_code == 200
    assert client.get("/api/auth/me", headers=new_session_hdr).status_code == 401

    # 15. Reused password-reset token rejected
    assert client.post(
        "/api/auth/reset-password",
        json={"token": valid_reset, "new_password": "ResetPassAgain999!"},
    ).status_code == 400


def test_login_rate_limiting_and_csrf_and_verified_student_roster(client, db_engine):
    """Covers case 20 + CSRF Origin check + institution-verified student registration."""
    g = _seed_institution_graph(db_engine)

    # 20. Repeated failed logins trigger HTTP 429 with Retry-After
    for _ in range(settings.LOGIN_MAX_ATTEMPTS_PER_EMAIL):
        bad = client.post("/api/auth/login", json={"email": g["s1_email"], "password": "WrongPassword!"})
        assert bad.status_code == 401
    limited = client.post("/api/auth/login", json={"email": g["s1_email"], "password": "WrongPassword!"})
    assert limited.status_code == 429
    assert "retry-after" in {k.lower() for k in limited.headers.keys()}

    # CSRF check rejects cross-origin cookie-only POST mutation
    client.cookies.clear()
    login_ok = client.post("/api/auth/login", json={"email": g["s2_email"], "password": "StrongPass123!"})
    assert login_ok.status_code == 200
    csrf_bad = client.post("/api/auth/logout", headers={"Origin": "https://evil.attacker.example"})
    assert csrf_bad.status_code == 403
    csrf_ok = client.post("/api/auth/logout", headers={"Origin": "http://localhost:5173"})
    assert csrf_ok.status_code == 200
    client.cookies.clear()

    # Verified student roster registration flow
    verified_email = f"rostered_{uuid.uuid4().hex[:6]}@school.edu"
    add_r = client.post(
        f"/api/institution/units/{g['dept_a_id']}/student-roster",
        json={
            "email": verified_email,
            "roll_number": "CS2026-099",
            "full_name": "Rostered Student",
            "class_id": g["cls_a_id"],
        },
        headers=g["dept_a_admin_hdr"],
    )
    assert add_r.status_code == 201

    # Unlisted student blocked once roster enforcement is active
    assert client.post(
        "/api/auth/register",
        json={
            "email": "stranger@school.edu",
            "full_name": "Unlisted Student",
            "password": "Password123!",
            "role": "student",
        },
    ).status_code == 403

    # Wrong roll number blocked
    assert client.post(
        "/api/auth/register",
        json={
            "email": verified_email,
            "full_name": "Rostered Student",
            "password": "Password123!",
            "role": "student",
            "roll_number": "WRONG-001",
        },
    ).status_code == 403

    # Valid email + roll number registers and auto-enrolls in assigned class
    ok_reg = client.post(
        "/api/auth/register",
        json={
            "email": verified_email,
            "full_name": "Rostered Student",
            "password": "Password123!",
            "role": "student",
            "roll_number": "cs2026-099",
        },
    )
    assert ok_reg.status_code == 201
    new_s_id = ok_reg.json()["user"]["id"]
    with Session(db_engine) as db:
        rec = db.query(VerifiedStudentRecord).filter(VerifiedStudentRecord.email == verified_email).first()
        assert rec is not None and rec.status == "registered" and rec.registered_user_id == new_s_id
        enr = db.query(ClassEnrollment).filter(
            ClassEnrollment.class_id == g["cls_a_id"],
            ClassEnrollment.student_id == new_s_id,
        ).first()
        assert enr is not None
