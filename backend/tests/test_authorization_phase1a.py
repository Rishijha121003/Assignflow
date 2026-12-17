import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session

from app.api.submissions import router as submissions_router
from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models.assignment import Assignment
from app.models.classroom import Class, ClassEnrollment
from app.models.submission import Submission
from app.models.submission_version import SubmissionVersion
from app.models.user import User

PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Phase 1A Auth Test) >>\nendobj\n%%EOF"
SUBMISSION_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Title (Student Submission V1) >>\nendobj\n%%EOF"


def _create_user(db_engine, role: str) -> tuple[int, dict[str, str]]:
    email = f"phase1a_{role}_{uuid.uuid4().hex[:8]}@example.com"
    with Session(db_engine) as session:
        user = User(
            email=email,
            full_name=f"Phase1A {role.capitalize()}",
            hashed_password=hash_password("TestPass123!"),
            role=role,
            is_active=True,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        user_id = user.id
    token = create_access_token({"sub": str(user_id), "email": email, "role": role})
    return user_id, {"Authorization": f"Bearer {token}"}


@pytest.fixture
def other_teacher(db_engine):
    user_id, headers = _create_user(db_engine, "teacher")
    try:
        yield {"id": user_id, "headers": headers}
    finally:
        with Session(db_engine) as session:
            session.query(User).filter(User.id == user_id).delete()
            session.commit()


@pytest.fixture
def other_student(db_engine):
    user_id, headers = _create_user(db_engine, "student")
    try:
        yield {"id": user_id, "headers": headers}
    finally:
        with Session(db_engine) as session:
            session.query(User).filter(User.id == user_id).delete()
            session.commit()


@pytest.fixture
def unauthorized_role_user(db_engine):
    user_id, headers = _create_user(db_engine, "observer")
    try:
        yield {"id": user_id, "headers": headers}
    finally:
        with Session(db_engine) as session:
            session.query(User).filter(User.id == user_id).delete()
            session.commit()


def _seed_assignment_with_submission(
    db_engine,
    *,
    class_id: int | None,
    created_by_id: int | None,
    student_id: int,
) -> dict[str, int]:
    q_name = f"q_{uuid.uuid4().hex[:8]}.pdf"
    s_name = f"s_{uuid.uuid4().hex[:8]}.pdf"
    q_path = settings.UPLOAD_DIR / q_name
    s_path = settings.SUBMISSIONS_UPLOAD_DIR / s_name
    q_path.write_bytes(PDF_BYTES)
    s_path.write_bytes(SUBMISSION_BYTES)

    with Session(db_engine) as session:
        assignment = Assignment(
            title=f"Auth Test Assignment {uuid.uuid4().hex[:6]}",
            subject="Computer Science",
            due_date=datetime.now(timezone.utc) + timedelta(days=5),
            status="active",
            class_id=class_id,
            created_by_id=created_by_id,
            file_path=str(q_path),
            file_name=q_name,
            file_size=len(PDF_BYTES),
            storage_backend="local",
        )
        session.add(assignment)
        session.flush()

        sub = Submission(
            assignment_id=assignment.id,
            student_id=student_id,
            file_path=str(s_path),
            file_name=s_name,
            file_size=len(SUBMISSION_BYTES),
            storage_backend="local",
            submission_status="SUBMITTED",
            grading_status="UNGRADED",
        )
        session.add(sub)
        session.flush()

        version = SubmissionVersion(
            submission_id=sub.id,
            version_number=1,
            file_path=str(s_path),
            file_name=s_name,
            file_size=len(SUBMISSION_BYTES),
            storage_backend="local",
        )
        session.add(version)
        session.flush()

        sub.active_version_id = version.id
        session.commit()
        return {
            "assignment_id": assignment.id,
            "submission_id": sub.id,
            "version_id": version.id,
        }


def _create_class_with_students(db_engine, teacher_id: int, student_ids: list[int]) -> int:
    with Session(db_engine) as session:
        cls = Class(
            name=f"Auth Class {uuid.uuid4().hex[:6]}",
            join_code=uuid.uuid4().hex[:8].upper(),
            teacher_id=teacher_id,
        )
        session.add(cls)
        session.flush()
        for sid in student_ids:
            session.add(ClassEnrollment(class_id=cls.id, student_id=sid))
        session.commit()
        return cls.id


def test_class_assignment_teacher_and_student_authorization(
    client,
    db_engine,
    teacher_user,
    teacher_headers,
    student_user,
    student_headers,
    other_teacher,
    other_student,
):
    class_id = _create_class_with_students(
        db_engine,
        teacher_user["id"],
        [student_user["id"], other_student["id"]],
    )
    seeded = _seed_assignment_with_submission(
        db_engine,
        class_id=class_id,
        created_by_id=teacher_user["id"],
        student_id=student_user["id"],
    )
    asgn_id = seeded["assignment_id"]
    sub_id = seeded["submission_id"]
    ver_id = seeded["version_id"]

    # Authorized owning teacher -> 200 on all endpoints
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=teacher_headers).status_code == 200
    dl_teacher = client.get(f"/api/submissions/versions/{ver_id}/download", headers=teacher_headers)
    assert dl_teacher.status_code == 200
    assert dl_teacher.content == SUBMISSION_BYTES

    # Unauthorized second teacher -> 403 on all endpoints
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=other_teacher["headers"]).status_code == 403

    # Owning enrolled student -> 200 on all endpoints
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=student_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}", headers=student_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=student_headers).status_code == 200
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=student_headers).status_code == 200

    # Other enrolled student -> 403 on another student's submission & versions
    assert client.get(f"/api/submissions/{sub_id}", headers=other_student["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=other_student["headers"]).status_code == 403
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=other_student["headers"]).status_code == 403


def test_class_assignment_with_null_creator_authorizes_class_owner_only(
    client,
    db_engine,
    teacher_user,
    teacher_headers,
    student_user,
    other_teacher,
):
    class_id = _create_class_with_students(db_engine, teacher_user["id"], [student_user["id"]])
    seeded = _seed_assignment_with_submission(
        db_engine,
        class_id=class_id,
        created_by_id=None,
        student_id=student_user["id"],
    )
    asgn_id = seeded["assignment_id"]
    sub_id = seeded["submission_id"]
    ver_id = seeded["version_id"]

    # Class owner still authorized -> 200
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=teacher_headers).status_code == 200

    # Unrelated teacher must NOT bypass via created_by_id=None -> 403
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=other_teacher["headers"]).status_code == 403


def test_standalone_assignment_without_classroom_blocks_other_teacher(
    client,
    db_engine,
    teacher_user,
    teacher_headers,
    student_user,
    student_headers,
    other_teacher,
):
    seeded = _seed_assignment_with_submission(
        db_engine,
        class_id=None,
        created_by_id=teacher_user["id"],
        student_id=student_user["id"],
    )
    asgn_id = seeded["assignment_id"]
    sub_id = seeded["submission_id"]
    ver_id = seeded["version_id"]

    # Creator teacher -> 200
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=teacher_headers).status_code == 200
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=teacher_headers).status_code == 200

    # Other teacher -> 403 on standalone assignment without classroom
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=other_teacher["headers"]).status_code == 403
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=other_teacher["headers"]).status_code == 403

    # Student -> 403 on standalone assignment download
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=student_headers).status_code == 403


def test_missing_ownership_metadata_fails_closed(
    client,
    db_engine,
    teacher_headers,
    student_user,
    other_teacher,
):
    seeded = _seed_assignment_with_submission(
        db_engine,
        class_id=None,
        created_by_id=None,
        student_id=student_user["id"],
    )
    asgn_id = seeded["assignment_id"]
    sub_id = seeded["submission_id"]
    ver_id = seeded["version_id"]

    for headers in (teacher_headers, other_teacher["headers"]):
        assert client.get(f"/api/assignments/{asgn_id}", headers=headers).status_code == 403
        assert client.get(f"/api/assignments/{asgn_id}/download", headers=headers).status_code == 403
        assert client.get(f"/api/submissions/{sub_id}", headers=headers).status_code == 403
        assert client.get(f"/api/submissions/{sub_id}/versions", headers=headers).status_code == 403
        assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=headers).status_code == 403


def test_unauthorized_role_and_nonexistent_ids_rejected(
    client,
    db_engine,
    teacher_user,
    student_user,
    unauthorized_role_user,
    teacher_headers,
):
    class_id = _create_class_with_students(db_engine, teacher_user["id"], [student_user["id"]])
    seeded = _seed_assignment_with_submission(
        db_engine,
        class_id=class_id,
        created_by_id=teacher_user["id"],
        student_id=student_user["id"],
    )
    asgn_id = seeded["assignment_id"]
    sub_id = seeded["submission_id"]
    ver_id = seeded["version_id"]

    # Unexpected role fails closed with 403
    obs_headers = unauthorized_role_user["headers"]
    assert client.get(f"/api/assignments/{asgn_id}/download", headers=obs_headers).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}", headers=obs_headers).status_code == 403
    assert client.get(f"/api/submissions/{sub_id}/versions", headers=obs_headers).status_code == 403
    assert client.get(f"/api/submissions/versions/{ver_id}/download", headers=obs_headers).status_code == 403

    # Invalid IDs return 404
    assert client.get("/api/submissions/999999", headers=teacher_headers).status_code == 404
    assert client.get("/api/submissions/999999/versions", headers=teacher_headers).status_code == 404
    assert client.get("/api/submissions/versions/999999/download", headers=teacher_headers).status_code == 404


def test_submission_detail_route_registered_once():
    matching = [
        route
        for route in submissions_router.routes
        if isinstance(route, APIRoute)
        and route.path == "/submissions/{submission_id}"
        and "GET" in route.methods
    ]
    assert len(matching) == 1
