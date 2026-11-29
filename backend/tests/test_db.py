import pytest
from sqlalchemy import text


def test_postgresql_connection_can_execute_query(db_engine):
    """
    Directly tests that SQLAlchemy can connect to the active test engine and execute a query.
    """
    with db_engine.connect() as connection:
        result = connection.execute(text("SELECT 1 AS alive")).scalar()
        assert result == 1


def test_postgresql_schema_access(db_engine):
    """
    Verifies PostgreSQL version access when running against an isolated PostgreSQL TEST_DATABASE_URL.
    Skipped when running under the default isolated SQLite in-memory test database.
    """
    if db_engine.dialect.name != "postgresql":
        pytest.skip(
            "PostgreSQL-only test: requires an explicit isolated PostgreSQL TEST_DATABASE_URL "
            f"(current dialect: {db_engine.dialect.name})."
        )
    with db_engine.connect() as connection:
        version = connection.execute(text("SELECT version();")).scalar()
        assert "PostgreSQL" in version
