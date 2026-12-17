import os
import sys
import tempfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

# Ensure 'backend' directory is in Python path for test discovery
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Ensure backend tests always use local storage by default, isolated from developer .env
os.environ["STORAGE_BACKEND"] = "local"

import app.db.session as db_session_module
import app.main as main_module
from app.core.config import settings

settings.STORAGE_BACKEND = "local"
from app.core.security import create_access_token, hash_password
from app.db.session import Base, get_db
from app.main import app
from app.models.user import User

# Never fall back to .env DATABASE_URL; require explicit TEST_DATABASE_URL or use isolated SQLite.
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "").strip()

if TEST_DATABASE_URL:
    test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
else:
    test_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(test_engine, "connect")
    def _attach_assignflow_schema(dbapi_connection, _connection_record):
        dbapi_connection.execute("ATTACH DATABASE ':memory:' AS assignflow")
        dbapi_connection.execute("PRAGMA foreign_keys=ON")

TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

# Redirect module-level engine/session references so health checks and lifespan use the isolated DB
db_session_module.engine = test_engine
db_session_module.SessionLocal = TestingSessionLocal
main_module.SessionLocal = TestingSessionLocal


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db


@pytest.fixture(scope="session", autouse=True)
def isolated_test_environment():
    """Creates schema in the isolated test DB and redirects upload dirs to a temporary directory."""
    Base.metadata.create_all(bind=test_engine)

    orig_storage_backend = settings.STORAGE_BACKEND
    settings.STORAGE_BACKEND = "local"
    orig_dirs = (
        settings.UPLOAD_DIR,
        settings.SUBMISSIONS_UPLOAD_DIR,
        settings.STAGING_UPLOAD_DIR,
        settings.RESOURCES_UPLOAD_DIR,
    )
    with tempfile.TemporaryDirectory(prefix="assignflow_test_uploads_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        settings.UPLOAD_DIR = tmp_path / "assignments"
        settings.SUBMISSIONS_UPLOAD_DIR = tmp_path / "submissions"
        settings.STAGING_UPLOAD_DIR = tmp_path / "staging"
        settings.RESOURCES_UPLOAD_DIR = tmp_path / "resources"
        for d in (
            settings.UPLOAD_DIR,
            settings.SUBMISSIONS_UPLOAD_DIR,
            settings.STAGING_UPLOAD_DIR,
            settings.RESOURCES_UPLOAD_DIR,
        ):
            d.mkdir(parents=True, exist_ok=True)
        try:
            yield
        finally:
            settings.STORAGE_BACKEND = orig_storage_backend
            (
                settings.UPLOAD_DIR,
                settings.SUBMISSIONS_UPLOAD_DIR,
                settings.STAGING_UPLOAD_DIR,
                settings.RESOURCES_UPLOAD_DIR,
            ) = orig_dirs
            Base.metadata.drop_all(bind=test_engine)


_active_test_client: TestClient | None = None


@pytest.fixture(autouse=True)
def reset_test_tables_between_tests(isolated_test_environment):
    """Ensures every test function runs against clean non-user tables and cleared cookies."""
    settings.STORAGE_BACKEND = "local"
    if _active_test_client is not None:
        _active_test_client.cookies.clear()
    yield
    if _active_test_client is not None:
        _active_test_client.cookies.clear()
    with test_engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            if table.name == "users":
                continue
            conn.execute(table.delete())


@pytest.fixture(scope="session")
def client(isolated_test_environment):
    """Provides a TestClient instance bound to the isolated test database."""
    global _active_test_client
    with TestClient(app) as test_client:
        _active_test_client = test_client
        try:
            yield test_client
        finally:
            _active_test_client = None


@pytest.fixture(scope="session")
def db_engine(isolated_test_environment):
    """Provides the isolated test SQLAlchemy engine."""
    return test_engine


@pytest.fixture(scope="session")
def teacher_user(db_engine):
    """Provides a seeded test teacher in the isolated test database."""
    with Session(db_engine) as session:
        email = f"fixture_teacher_{uuid.uuid4().hex[:8]}@example.com"
        user = User(
            email=email,
            full_name="Dr. Jane Foster",
            hashed_password=hash_password("TeacherPassword123!"),
            role="teacher",
            is_active=True,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        user_id = user.id
    return {"id": user_id, "email": email, "role": "teacher"}


@pytest.fixture(scope="session")
def teacher_headers(teacher_user):
    """Provides valid Bearer authorization headers for a teacher."""
    token = create_access_token({
        "sub": str(teacher_user["id"]),
        "role": "teacher",
        "email": teacher_user["email"],
    })
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def student_user(db_engine):
    """Provides a seeded test student in the isolated test database."""
    with Session(db_engine) as session:
        email = f"fixture_student_{uuid.uuid4().hex[:8]}@example.com"
        user = User(
            email=email,
            full_name="Miles Morales",
            hashed_password=hash_password("StudentPassword123!"),
            role="student",
            is_active=True,
        )
        session.add(user)
        session.commit()
        session.refresh(user)
        user_id = user.id
    return {"id": user_id, "email": email, "role": "student"}


@pytest.fixture(scope="session")
def student_headers(student_user):
    """Provides valid Bearer authorization headers for a student."""
    token = create_access_token({
        "sub": str(student_user["id"]),
        "role": "student",
        "email": student_user["email"],
    })
    return {"Authorization": f"Bearer {token}"}
