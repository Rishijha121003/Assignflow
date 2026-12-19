import io
import uuid
from datetime import datetime, timedelta, timezone
from PIL import Image
import pytest
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.policy import ClassPolicy
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion, Grade, GradeReleaseEvent, VerificationEvent
from app.models.user import User


@pytest.fixture
def v2_setup(db_engine):
    """Sets up a teacher, class, 2 students, and default policy for V2 testing."""
    uid = uuid.uuid4().hex[:8]
    with Session(db_engine) as session:
        teacher = User(
            email=f"v2_teacher_{uid}@example.com",
            full_name="Prof. V2 Architecture",
            hashed_password=hash_password("Teacher123!"),
            role="teacher",
            is_active=True,
        )
        s1 = User(
            email=f"v2_s1_{uid}@example.com",
            full_name="Student Alpha",
            hashed_password=hash_password("Student123!"),
            role="student",
            is_active=True,
        )
        s2 = User(
            email=f"v2_s2_{uid}@example.com",
            full_name="Student Beta",
            hashed_password=hash_password("Student123!"),
            role="student",
            is_active=True,
        )
        session.add_all([teacher, s1, s2])
        session.commit()
        session.refresh(teacher)
        session.refresh(s1)
        session.refresh(s2)

        cls = Class(
            name=f"V2 Advanced Systems {uid}",
            join_code=uuid.uuid4().hex[:7].upper(),
            teacher_id=teacher.id,
        )
        session.add(cls)
        session.commit()
        session.refresh(cls)

        e1 = ClassEnrollment(class_id=cls.id, student_id=s1.id)
        e2 = ClassEnrollment(class_id=cls.id, student_id=s2.id)
        session.add_all([e1, e2])

        policy = ClassPolicy(
            class_id=cls.id,
            require_physical_sign=False,
            block_grading_until_verified=False,
            allow_late=True,
            grace_period_minutes=15,
            late_penalty_percent=5.00,
            resubmission_policy="approval_only",
            show_public_leaderboard=False,
            leaderboard_top_n=10,
        )
        session.add(policy)

        now_utc = datetime.now(timezone.utc)
        asgn = Assignment(
            title=f"Lab 1: Memory Management {uid}",
            subject="Operating Systems",
            description="Implement buddy memory allocation and virtual memory paging simulator.",
            due_date=now_utc + timedelta(days=7),
            max_marks=100.0,
            class_id=cls.id,
            created_by_id=teacher.id,
            unit=1,
        )
        session.add(asgn)
        session.commit()
        session.refresh(asgn)
        session.refresh(policy)

        t_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(teacher.id), 'role': 'teacher', 'email': teacher.email})}"}
        s1_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(s1.id), 'role': 'student', 'email': s1.email})}"}
        s2_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(s2.id), 'role': 'student', 'email': s2.email})}"}

        return {
            "teacher_id": teacher.id,
            "s1_id": s1.id,
            "s2_id": s2.id,
            "class_id": cls.id,
            "assignment_id": asgn.id,
            "policy_id": policy.id,
            "t_headers": t_headers,
            "s1_headers": s1_headers,
            "s2_headers": s2_headers,
        }


def test_class_policy_crud_and_effective_resolution(client, v2_setup):
    """Test policy retrieval, update, and inheritance resolution."""
    class_id = v2_setup["class_id"]
    asgn_id = v2_setup["assignment_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    # 1. Retrieve policy
    resp = client.get(f"/api/classes/{class_id}/policy", headers=s1_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["require_physical_sign"] is False
    assert data["grace_period_minutes"] == 15

    # 2. Update policy as teacher
    update_payload = {
        "require_physical_sign": True,
        "block_grading_until_verified": True,
        "show_public_leaderboard": True,
        "leaderboard_top_n": 5,
    }
    resp = client.put(f"/api/classes/{class_id}/policy", json=update_payload, headers=t_headers)
    assert resp.status_code == 200
    updated = resp.json()
    assert updated["require_physical_sign"] is True
    assert updated["block_grading_until_verified"] is True
    assert updated["show_public_leaderboard"] is True

    # 3. Resolve effective policy for assignment
    resp = client.get(f"/api/assignments/{asgn_id}/effective-policy", headers=s1_headers)
    assert resp.status_code == 200
    eff = resp.json()
    assert eff["require_physical_sign"] is True
    assert eff["source_require_physical_sign"] == "class_policy"

    # 4. Student cannot update policy
    resp = client.put(f"/api/classes/{class_id}/policy", json=update_payload, headers=s1_headers)
    assert resp.status_code == 403


def test_submission_and_physical_verification_workflow(client, v2_setup, db_engine):
    """Test physical sign-off, undo with mandatory reason, and audit events."""
    class_id = v2_setup["class_id"]
    asgn_id = v2_setup["assignment_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]
    s1_id = v2_setup["s1_id"]

    # Ensure class policy requires physical sign
    client.put(
        f"/api/classes/{class_id}/policy",
        json={"require_physical_sign": True, "block_grading_until_verified": True},
        headers=t_headers,
    )

    # Student submits PDF work
    dummy_pdf = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Size 1/Root 1 0 R>>\nstartxref\n30\n%%EOF"
    files = {"file": ("lab1_s1.pdf", dummy_pdf, "application/pdf")}
    resp = client.post(f"/api/assignments/{asgn_id}/submissions", files=files, headers=s1_headers)
    assert resp.status_code == 201
    sub_data = resp.json()
    sub_id = sub_data["id"]
    assert sub_data["submission_status"] == "SUBMITTED"
    assert sub_data["verification_status"] == "PENDING"
    assert sub_data["grading_status"] == "UNGRADED"

    # Quick sign grid lists this pending submission
    resp = client.get(f"/api/classes/{class_id}/quick-sign-grid", headers=t_headers)
    assert resp.status_code == 200
    grid = resp.json()
    assert any(item["submission_id"] == sub_id and item["verification_status"] == "PENDING" for item in grid)

    # Teacher attempts grading before verification -> blocked by policy (400)
    resp = client.post(
        f"/api/submissions/{sub_id}/grade-v2",
        json={"score": 88.0, "is_draft": False},
        headers=t_headers,
    )
    assert resp.status_code == 400
    assert "blocked by policy" in resp.json()["detail"]

    # Teacher signs off on physical notebook
    resp = client.post(
        f"/api/submissions/{sub_id}/verify",
        json={"verification_type": "lab_notebook"},
        headers=t_headers,
    )
    assert resp.status_code == 200
    verif_data = resp.json()
    assert verif_data["event_type"] == "VERIFY"

    # Verify status changed to VERIFIED
    resp = client.get(f"/api/classes/{class_id}/quick-sign-grid", headers=t_headers)
    assert any(item["submission_id"] == sub_id and item["verification_status"] == "VERIFIED" for item in resp.json())

    # Revoke verification with mandatory reason
    resp = client.post(
        f"/api/submissions/{sub_id}/verify/revoke",
        json={"reason": "Incomplete hardware demo observation"},
        headers=t_headers,
    )
    assert resp.status_code == 200
    revoke_data = resp.json()
    assert revoke_data["event_type"] == "REVOKE"
    assert revoke_data["reason"] == "Incomplete hardware demo observation"

    # Audit history contains both VERIFY and REVOKE events
    resp = client.get(f"/api/submissions/{sub_id}/verification-history", headers=t_headers)
    assert resp.status_code == 200
    history = resp.json()
    assert len(history) == 2


def test_speedgrader_draft_release_and_fallback(client, v2_setup, db_engine):
    """Test SpeedGrader draft marks, release, revocation, and deterministic fallback."""
    class_id = v2_setup["class_id"]
    asgn_id = v2_setup["assignment_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    # Student submits work
    dummy_pdf = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Size 1/Root 1 0 R>>\nstartxref\n30\n%%EOF"
    files = {"file": ("report.pdf", dummy_pdf, "application/pdf")}
    resp = client.post(f"/api/assignments/{asgn_id}/submissions", files=files, headers=s1_headers)
    assert resp.status_code == 201
    sub_id = resp.json()["id"]

    # 1. Save evaluation as DRAFT with feedback tags
    resp = client.post(
        f"/api/submissions/{sub_id}/grade-v2",
        json={
            "score": 92.5,
            "feedback": "Great algorithmic structure",
            "feedback_tags": "Clean Code,Optimized Complexity",
            "is_draft": True,
        },
        headers=t_headers,
    )
    assert resp.status_code == 200
    grade_data = resp.json()
    assert grade_data["score"] == 92.5
    assert grade_data["feedback_tags"] == "Clean Code,Optimized Complexity"

    # Student views own submission -> grade remains masked (privacy wall for draft)
    resp = client.get(f"/api/assignments/{asgn_id}/submissions/me", headers=s1_headers)
    assert resp.status_code == 200
    assert resp.json()["grade"] is None
    assert resp.json()["grading_status"] == "UNGRADED"

    # 2. Release grades
    resp = client.post(f"/api/assignments/{asgn_id}/release-grades-v2", headers=t_headers)
    assert resp.status_code == 200
    assert resp.json()["released_count"] == 1

    # Student views own submission -> grade is now visible
    resp = client.get(f"/api/assignments/{asgn_id}/submissions/me", headers=s1_headers)
    assert resp.status_code == 200
    assert resp.json()["grade"] == 92.5
    assert resp.json()["grading_status"] == "RELEASED"

    # 3. Revoke grade with mandatory reason
    resp = client.post(
        f"/api/submissions/{sub_id}/revoke-grade",
        json={"reason": "Marking scale error across class batch"},
        headers=t_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["event_type"] == "REVOKE"

    # Student views submission -> drops back to masked draft
    resp = client.get(f"/api/assignments/{asgn_id}/submissions/me", headers=s1_headers)
    assert resp.status_code == 200
    assert resp.json()["grade"] is None
    assert resp.json()["grading_status"] == "UNGRADED"


def test_multi_photo_to_pdf_upload(client, v2_setup):
    """Test mobile multi-photo upload compilation to single PDF."""
    asgn_id = v2_setup["assignment_id"]
    s1_headers = v2_setup["s1_headers"]

    # Generate 2 valid synthetic JPEG images in-memory
    im1 = Image.new("RGB", (200, 200), color=(255, 0, 0))
    im2 = Image.new("RGB", (200, 200), color=(0, 255, 0))
    b1 = io.BytesIO()
    b2 = io.BytesIO()
    im1.save(b1, format="JPEG")
    im2.save(b2, format="JPEG")
    b1.seek(0)
    b2.seek(0)

    multipart_files = [
        ("photos", ("page1.jpg", b1.getvalue(), "image/jpeg")),
        ("photos", ("page2.jpg", b2.getvalue(), "image/jpeg")),
    ]
    data = {"assignment_id": str(asgn_id), "notes": "Handwritten lab assignment"}

    resp = client.post(
        "/api/submissions/upload-photos",
        data=data,
        files=multipart_files,
        headers=s1_headers,
    )
    assert resp.status_code == 201
    res = resp.json()
    assert res["file_name"].endswith(".pdf")
    assert res["active_version_id"] is not None
    assert res["submission_status"] == "SUBMITTED"

    # Version history lists attempt 1
    resp = client.get(f"/api/submissions/{res['id']}/versions", headers=s1_headers)
    assert resp.status_code == 200
    versions = resp.json()
    assert len(versions) == 1
    assert versions[0]["version_number"] == 1


def test_resources_hub_crud_and_download(client, v2_setup):
    """Test Resources Hub upload, listing, downloading, and deletion."""
    class_id = v2_setup["class_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    # Teacher adds a document resource
    dummy_doc = b"%PDF-1.4\nSample Course Material Syllabus\n%%EOF"
    files = {"file": ("syllabus.pdf", dummy_doc, "application/pdf")}
    data = {"title": "Course Syllabus 2026", "category": "Syllabus"}
    resp = client.post(
        f"/api/classes/{class_id}/resources",
        data=data,
        files=files,
        headers=t_headers,
    )
    assert resp.status_code == 201
    res = resp.json()
    resource_id = res["id"]
    assert res["title"] == "Course Syllabus 2026"
    assert res["category"] == "Syllabus"

    # Student lists resources
    resp = client.get(f"/api/classes/{class_id}/resources", headers=s1_headers)
    assert resp.status_code == 200
    items = resp.json()
    assert any(r["id"] == resource_id for r in items)

    # Student downloads resource
    resp = client.get(f"/api/resources/{resource_id}/download", headers=s1_headers)
    assert resp.status_code == 200
    assert resp.content == dummy_doc

    # Teacher deletes resource
    resp = client.delete(f"/api/resources/{resource_id}", headers=t_headers)
    assert resp.status_code == 204


def test_gradebook_csv_export(client, v2_setup):
    """Test CSV gradebook export endpoint."""
    class_id = v2_setup["class_id"]
    t_headers = v2_setup["t_headers"]

    resp = client.get(f"/api/classes/{class_id}/gradebook/export", headers=t_headers)
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    csv_text = resp.text
    assert "Student ID,Student Name,Email" in csv_text
    assert "Total Earned,Total Possible,Percentage (%),Status" in csv_text


def test_gradebook_csv_export_draft_exclusion_correction_and_auth(client, db_engine):
    """
    Regression tests for gradebook CSV export:
    1. Released grade included in score and Total Earned.
    2. Unreleased draft grade excluded from exported scores and totals.
    3. Ungraded submission excluded from Total Earned.
    4. Corrected released grade exports the updated released value.
    5. Unauthorized student or non-owning teacher receives 403.
    6. Existing CSV header/column structure remains compatible.
    """
    import csv
    import io
    from app.models.user import User
    from app.models.classroom import Class, ClassEnrollment
    from app.models.assignment import Assignment
    from app.core.security import hash_password, create_access_token

    uid = uuid.uuid4().hex[:6]
    with Session(db_engine) as session:
        t1 = User(
            email=f"gb_t1_{uid}@example.com",
            full_name="Prof. Gradebook",
            hashed_password=hash_password("Pass123!"),
            role="teacher",
            is_active=True,
        )
        t2 = User(
            email=f"gb_t2_{uid}@example.com",
            full_name="Other Prof",
            hashed_password=hash_password("Pass123!"),
            role="teacher",
            is_active=True,
        )
        s_rel = User(
            email=f"gb_s1_{uid}@example.com",
            full_name="Released Student",
            hashed_password=hash_password("Pass123!"),
            role="student",
            is_active=True,
        )
        s_draft = User(
            email=f"gb_s2_{uid}@example.com",
            full_name="Draft Student",
            hashed_password=hash_password("Pass123!"),
            role="student",
            is_active=True,
        )
        s_ungraded = User(
            email=f"gb_s3_{uid}@example.com",
            full_name="Ungraded Student",
            hashed_password=hash_password("Pass123!"),
            role="student",
            is_active=True,
        )
        session.add_all([t1, t2, s_rel, s_draft, s_ungraded])
        session.commit()
        for obj in [t1, t2, s_rel, s_draft, s_ungraded]:
            session.refresh(obj)

        cls = Class(name=f"GB Class {uid}", join_code=f"GB{uid.upper()}", teacher_id=t1.id)
        session.add(cls)
        session.commit()
        session.refresh(cls)

        for st in [s_rel, s_draft, s_ungraded]:
            session.add(ClassEnrollment(class_id=cls.id, student_id=st.id))

        asgn = Assignment(
            title="GB Assessment",
            subject="CS",
            unit=1,
            due_date=datetime.now(timezone.utc) + timedelta(days=5),
            max_marks=100.0,
            class_id=cls.id,
            created_by_id=t1.id,
            status="active",
        )
        session.add(asgn)
        session.commit()
        session.refresh(asgn)

        cls_id = cls.id
        asgn_id = asgn.id
        t1_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(t1.id), 'email': t1.email, 'role': 'teacher'})}"}
        t2_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(t2.id), 'email': t2.email, 'role': 'teacher'})}"}
        s1_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(s_rel.id), 'email': s_rel.email, 'role': 'student'})}"}
        s2_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(s_draft.id), 'email': s_draft.email, 'role': 'student'})}"}
        s3_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(s_ungraded.id), 'email': s_ungraded.email, 'role': 'student'})}"}

    # All 3 students submit PDFs
    dummy_pdf = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\nxref\n0 1\n0000000000 65535 f \ntrailer<</Size 1/Root 1 0 R>>\nstartxref\n30\n%%EOF"
    sub_ids = []
    for sh in [s1_headers, s2_headers, s3_headers]:
        up = client.post(
            f"/api/assignments/{asgn_id}/submissions",
            files={"file": ("work.pdf", dummy_pdf, "application/pdf")},
            headers=sh,
        )
        assert up.status_code == 201
        sub_ids.append(up.json()["id"])

    sub_rel_id, sub_draft_id, _ = sub_ids

    # Grade s_rel as released (84.0), s_draft as draft (77.5), leave s_ungraded ungraded
    assert client.post(
        f"/api/submissions/{sub_rel_id}/grade-v2",
        json={"score": 84.0, "max_marks": 100.0, "feedback": "Well done", "is_draft": False},
        headers=t1_headers,
    ).status_code == 200
    assert client.post(
        f"/api/submissions/{sub_draft_id}/grade-v2",
        json={"score": 77.5, "max_marks": 100.0, "feedback": "Draft note", "is_draft": True},
        headers=t1_headers,
    ).status_code == 200

    # Correct the released grade (84.0 -> 91.0) via audit correction endpoint
    assert client.put(
        f"/api/submissions/{sub_rel_id}/correct-grade",
        json={"new_grade": 91.0, "reason": "Rubric recheck"},
        headers=t1_headers,
    ).status_code == 200

    # Unauthorized checks: student and non-owning teacher get 403
    assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=s1_headers).status_code == 403
    assert client.get(f"/api/classes/{cls_id}/gradebook/export", headers=t2_headers).status_code == 403

    # Owning teacher exports CSV
    export_resp = client.get(f"/api/classes/{cls_id}/gradebook/export", headers=t1_headers)
    assert export_resp.status_code == 200
    assert "77.5" not in export_resp.text  # Draft score must never leak into CSV

    rows = list(csv.reader(io.StringIO(export_resp.text)))
    headers = rows[0]
    assert headers[:3] == ["Student ID", "Student Name", "Email"]
    assert headers[-4:] == ["Total Earned", "Total Possible", "Percentage (%)", "Status"]

    by_name = {r[1]: r for r in rows[1:]}
    assert by_name["Released Student"][3] == "91.0"
    assert by_name["Released Student"][-4] == "91.0"
    assert by_name["Draft Student"][3] == "Submitted (Pending Release)"
    assert by_name["Draft Student"][-4] == "0.0"
    assert by_name["Ungraded Student"][3] == "Submitted (Ungraded)"
    assert by_name["Ungraded Student"][-4] == "0.0"


def test_revocation_validation_minimum_reason_length(client, v2_setup):
    """Test that revoking verification requires an audit reason of at least 5 characters."""
    class_id = v2_setup["class_id"]
    asgn_id = v2_setup["assignment_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    # Set class policy to require physical sign
    client.put(
        f"/api/classes/{class_id}/policy",
        json={"require_physical_sign": True},
        headers=t_headers,
    )

    # Student submits
    pdf_bytes = b"%PDF-1.4\nTest submission\n%%EOF"
    resp = client.post(
        f"/api/assignments/{asgn_id}/submissions",
        files={"file": ("work.pdf", pdf_bytes, "application/pdf")},
        headers=s1_headers,
    )
    assert resp.status_code == 201
    sub_id = resp.json()["id"]

    # Teacher verifies
    resp = client.post(
        f"/api/submissions/{sub_id}/verify",
        json={"notes": "Lab sign"},
        headers=t_headers,
    )
    assert resp.status_code == 200

    # Teacher attempts revoke with short reason (< 5 chars) -> 422
    resp = client.post(
        f"/api/submissions/{sub_id}/verify/revoke",
        json={"reason": "bad"},
        headers=t_headers,
    )
    assert resp.status_code == 422

    # Teacher revokes with valid reason (>= 5 chars) -> 200
    resp = client.post(
        f"/api/submissions/{sub_id}/verify/revoke",
        json={"reason": "Mistaken signature on wrong notebook page"},
        headers=t_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["event_type"] == "REVOKE"
    assert resp.json()["reason"] == "Mistaken signature on wrong notebook page"

    # And submission verification_status is PENDING
    sub_get = client.get(f"/api/submissions/{sub_id}", headers=t_headers)
    assert sub_get.status_code == 200
    assert sub_get.json()["verification_status"] == "PENDING"


def test_assignment_override_takes_precedence_over_class_policy(client, v2_setup):
    """Test that assignment-level override takes precedence over class policy."""
    class_id = v2_setup["class_id"]
    asgn_id = v2_setup["assignment_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    # Class policy has require_physical_sign = False
    policy_resp = client.get(f"/api/classes/{class_id}/policy", headers=t_headers)
    assert policy_resp.json()["require_physical_sign"] is False

    # Update assignment to override require_physical_sign = True
    put_resp = client.put(
        f"/api/assignments/{asgn_id}",
        data={"override_require_physical_sign": "true"},
        headers=t_headers,
    )
    assert put_resp.status_code == 200

    # Check effective policy for the assignment
    eff_resp = client.get(f"/api/assignments/{asgn_id}/policy", headers=t_headers)
    assert eff_resp.status_code == 200
    assert eff_resp.json()["require_physical_sign"] is True

    # Student submits to this assignment -> verification_status should be PENDING
    pdf_bytes = b"%PDF-1.4\nTest override submission\n%%EOF"
    resp = client.post(
        f"/api/assignments/{asgn_id}/submissions",
        files={"file": ("override_work.pdf", pdf_bytes, "application/pdf")},
        headers=s1_headers,
    )
    assert resp.status_code == 201
    assert resp.json()["verification_status"] == "PENDING"


def test_policy_invalid_physical_sign_combination_and_scoping(client, db_engine, v2_setup):
    """
    Verify invalid physical-sign + grading-lock combinations are rejected (422),
    disabling require_physical_sign clears block_grading_until_verified, and
    effective-policy endpoint rejects unauthorized teachers and unenrolled students.
    """
    class_id = v2_setup["class_id"]
    asgn_id = v2_setup["assignment_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    # Create an outsider teacher directly in DB (public registration is Student-only) and an unenrolled student
    uid = uuid.uuid4().hex[:8]
    with Session(db_engine) as session:
        t2 = User(
            email=f"outsider_t_{uid}@test.edu",
            hashed_password=hash_password("Password123!"),
            full_name="Outsider Teacher",
            role="teacher",
            is_active=True,
        )
        session.add(t2)
        session.commit()
        session.refresh(t2)
        t2_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(t2.id), 'email': t2.email, 'role': 'teacher'})}"}

    s2_resp = client.post(
        "/api/auth/register",
        json={
            "email": f"outsider_s_{uid}@test.edu",
            "password": "Password123!",
            "full_name": "Outsider Student",
            "role": "student",
        },
    )
    assert s2_resp.status_code == 201
    s2_headers = {"Authorization": f"Bearer {s2_resp.json()['access_token']}"}

    # 1. Cannot enable block_grading_until_verified while require_physical_sign is False
    bad_resp = client.put(
        f"/api/classes/{class_id}/policy",
        json={"require_physical_sign": False, "block_grading_until_verified": True},
        headers=t_headers,
    )
    assert bad_resp.status_code == 422

    # 2. Enabling both succeeds, and turning OFF require_physical_sign auto-clears the lock
    ok_resp = client.put(
        f"/api/classes/{class_id}/policy",
        json={"require_physical_sign": True, "block_grading_until_verified": True},
        headers=t_headers,
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["block_grading_until_verified"] is True

    off_resp = client.put(
        f"/api/classes/{class_id}/policy",
        json={"require_physical_sign": False},
        headers=t_headers,
    )
    assert off_resp.status_code == 200
    assert off_resp.json()["require_physical_sign"] is False
    assert off_resp.json()["block_grading_until_verified"] is False

    # 3. Effective-policy endpoint denies outsider teacher and unenrolled student
    assert client.get(f"/api/assignments/{asgn_id}/effective-policy", headers=t2_headers).status_code == 403
    assert client.get(f"/api/assignments/{asgn_id}/effective-policy", headers=s2_headers).status_code == 403
    assert client.get(f"/api/assignments/{asgn_id}/effective-policy", headers=s1_headers).status_code == 200


def test_quick_sign_grid_and_resources_authorization(client, db_engine, v2_setup):
    """Verify Quick Sign Grid and Resources Hub deny unauthorized teachers and unenrolled students."""
    class_id = v2_setup["class_id"]
    t_headers = v2_setup["t_headers"]
    s1_headers = v2_setup["s1_headers"]

    uid = uuid.uuid4().hex[:8]
    with Session(db_engine) as session:
        t2 = User(
            email=f"res_outsider_t_{uid}@test.edu",
            hashed_password=hash_password("Password123!"),
            full_name="Other Teacher",
            role="teacher",
            is_active=True,
        )
        session.add(t2)
        session.commit()
        session.refresh(t2)
        t2_headers = {"Authorization": f"Bearer {create_access_token({'sub': str(t2.id), 'email': t2.email, 'role': 'teacher'})}"}

    s2_resp = client.post(
        "/api/auth/register",
        json={
            "email": f"res_outsider_s_{uid}@test.edu",
            "password": "Password123!",
            "full_name": "Other Student",
            "role": "student",
        },
    )
    s2_headers = {"Authorization": f"Bearer {s2_resp.json()['access_token']}"}

    # Quick Sign Grid authorization
    assert client.get(f"/api/classes/{class_id}/quick-sign-grid", headers=t2_headers).status_code == 403
    assert client.get(f"/api/classes/{class_id}/quick-sign-grid", headers=s1_headers).status_code == 403
    assert client.get(f"/api/classes/{class_id}/quick-sign-grid", headers=t_headers).status_code == 200

    # Resources Hub authorization: create by owner, deny outsider teacher/student
    res_create = client.post(
        f"/api/classes/{class_id}/resources",
        json={"title": "Auth Check Resource", "external_url": "https://example.com/notes"},
        headers=t_headers,
    )
    assert res_create.status_code == 201
    res_id = res_create.json()["id"]

    assert client.get(f"/api/classes/{class_id}/resources", headers=t2_headers).status_code == 403
    assert client.get(f"/api/classes/{class_id}/resources", headers=s2_headers).status_code == 403
    assert client.post(
        f"/api/classes/{class_id}/resources",
        json={"title": "Hijack", "external_url": "https://example.com"},
        headers=t2_headers,
    ).status_code == 403
    assert client.delete(f"/api/resources/{res_id}", headers=t2_headers).status_code == 403
    assert client.delete(f"/api/resources/{res_id}", headers=s1_headers).status_code == 403
    assert client.delete(f"/api/resources/{res_id}", headers=t_headers).status_code == 204


