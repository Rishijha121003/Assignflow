"""add_auth_security_tables_and_user_status

Revision ID: a4c8e2f91b3d
Revises: 9f3c2d8a1b4e
Create Date: 2026-12-19 11:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a4c8e2f91b3d"
down_revision: Union[str, Sequence[str], None] = "9f3c2d8a1b4e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add account lifecycle/revocation fields on users and security token/roster tables."""
    op.add_column(
        "users",
        sa.Column("account_status", sa.String(length=30), server_default="active", nullable=False),
        schema="assignflow",
    )
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), server_default="0", nullable=False),
        schema="assignflow",
    )
    op.add_column(
        "users",
        sa.Column("password_changed_at", sa.DateTime(timezone=True), nullable=True),
        schema="assignflow",
    )
    op.create_check_constraint(
        "chk_users_account_status",
        "users",
        "account_status IN ('invited', 'pending_activation', 'active', 'suspended')",
        schema="assignflow",
    )
    # Keep existing inactive accounts aligned as suspended
    op.execute(
        "UPDATE assignflow.users SET account_status = 'suspended' WHERE is_active = false"
    )

    op.create_table(
        "auth_tokens",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=30), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "purpose IN ('invitation', 'password_reset')",
            name="chk_auth_tokens_purpose",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["assignflow.users.id"],
            name="fk_auth_tokens_user_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_id"],
            ["assignflow.users.id"],
            name="fk_auth_tokens_created_by_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_auth_tokens_id"), "auth_tokens", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_auth_tokens_user_id"), "auth_tokens", ["user_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_auth_tokens_token_hash"), "auth_tokens", ["token_hash"], unique=True, schema="assignflow")
    op.create_index(op.f("ix_assignflow_auth_tokens_purpose"), "auth_tokens", ["purpose"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_auth_tokens_expires_at"), "auth_tokens", ["expires_at"], unique=False, schema="assignflow")

    op.create_table(
        "revoked_tokens",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("jti", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["assignflow.users.id"],
            name="fk_revoked_tokens_user_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_revoked_tokens_id"), "revoked_tokens", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_revoked_tokens_jti"), "revoked_tokens", ["jti"], unique=True, schema="assignflow")
    op.create_index(op.f("ix_assignflow_revoked_tokens_user_id"), "revoked_tokens", ["user_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_revoked_tokens_expires_at"), "revoked_tokens", ["expires_at"], unique=False, schema="assignflow")

    op.create_table(
        "login_attempts",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("attempt_key", sa.String(length=128), nullable=False),
        sa.Column("failed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_login_attempts_id"), "login_attempts", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_login_attempts_attempt_key"), "login_attempts", ["attempt_key"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_login_attempts_failed_at"), "login_attempts", ["failed_at"], unique=False, schema="assignflow")

    op.create_table(
        "verified_student_records",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("roll_number", sa.String(length=64), nullable=True),
        sa.Column("full_name", sa.String(length=150), nullable=True),
        sa.Column("academic_unit_id", sa.Integer(), nullable=False),
        sa.Column("class_id", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="pending", nullable=False),
        sa.Column("registered_user_id", sa.Integer(), nullable=True),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'registered', 'revoked')",
            name="chk_verified_student_status",
        ),
        sa.ForeignKeyConstraint(
            ["academic_unit_id"],
            ["assignflow.academic_units.id"],
            name="fk_verified_student_academic_unit_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["class_id"],
            ["assignflow.classes.id"],
            name="fk_verified_student_class_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["registered_user_id"],
            ["assignflow.users.id"],
            name="fk_verified_student_registered_user_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by_id"],
            ["assignflow.users.id"],
            name="fk_verified_student_created_by_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_verified_student_records_id"), "verified_student_records", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_verified_student_records_email"), "verified_student_records", ["email"], unique=True, schema="assignflow")
    op.create_index(op.f("ix_assignflow_verified_student_records_roll_number"), "verified_student_records", ["roll_number"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_verified_student_records_academic_unit_id"), "verified_student_records", ["academic_unit_id"], unique=False, schema="assignflow")


def downgrade() -> None:
    """Remove auth security tables and user lifecycle columns."""
    op.drop_index(op.f("ix_assignflow_verified_student_records_academic_unit_id"), table_name="verified_student_records", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_verified_student_records_roll_number"), table_name="verified_student_records", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_verified_student_records_email"), table_name="verified_student_records", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_verified_student_records_id"), table_name="verified_student_records", schema="assignflow")
    op.drop_table("verified_student_records", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_login_attempts_failed_at"), table_name="login_attempts", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_login_attempts_attempt_key"), table_name="login_attempts", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_login_attempts_id"), table_name="login_attempts", schema="assignflow")
    op.drop_table("login_attempts", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_revoked_tokens_expires_at"), table_name="revoked_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_revoked_tokens_user_id"), table_name="revoked_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_revoked_tokens_jti"), table_name="revoked_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_revoked_tokens_id"), table_name="revoked_tokens", schema="assignflow")
    op.drop_table("revoked_tokens", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_auth_tokens_expires_at"), table_name="auth_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_purpose"), table_name="auth_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_token_hash"), table_name="auth_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_user_id"), table_name="auth_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_id"), table_name="auth_tokens", schema="assignflow")
    op.drop_table("auth_tokens", schema="assignflow")

    op.drop_constraint("chk_users_account_status", "users", type_="check", schema="assignflow")
    op.drop_column("users", "password_changed_at", schema="assignflow")
    op.drop_column("users", "token_version", schema="assignflow")
    op.drop_column("users", "account_status", schema="assignflow")
