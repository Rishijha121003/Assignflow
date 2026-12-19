"""add_mfa_audit_logs_and_invite_binding

Revision ID: b7d9f3a12c4e
Revises: a4c8e2f91b3d
Create Date: 2026-12-19 15:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b7d9f3a12c4e"
down_revision: Union[str, Sequence[str], None] = "a4c8e2f91b3d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add invitation scope/email binding, Admin MFA tables, and security audit trail."""
    op.add_column(
        "auth_tokens",
        sa.Column("target_email", sa.String(length=255), nullable=True),
        schema="assignflow",
    )
    op.add_column(
        "auth_tokens",
        sa.Column("institution_id", sa.Integer(), nullable=True),
        schema="assignflow",
    )
    op.add_column(
        "auth_tokens",
        sa.Column("academic_unit_id", sa.Integer(), nullable=True),
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_auth_tokens_target_email"),
        "auth_tokens",
        ["target_email"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_auth_tokens_institution_id"),
        "auth_tokens",
        ["institution_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_auth_tokens_academic_unit_id"),
        "auth_tokens",
        ["academic_unit_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_foreign_key(
        "fk_auth_tokens_institution_id",
        "auth_tokens",
        "institutions",
        ["institution_id"],
        ["id"],
        source_schema="assignflow",
        referent_schema="assignflow",
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_auth_tokens_academic_unit_id",
        "auth_tokens",
        "academic_units",
        ["academic_unit_id"],
        ["id"],
        source_schema="assignflow",
        referent_schema="assignflow",
        ondelete="SET NULL",
    )

    op.drop_constraint("chk_auth_tokens_purpose", "auth_tokens", type_="check", schema="assignflow")
    op.create_check_constraint(
        "chk_auth_tokens_purpose",
        "auth_tokens",
        "purpose IN ('invitation', 'password_reset', 'mfa_challenge')",
        schema="assignflow",
    )

    op.create_table(
        "user_mfa_settings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("secret_encrypted", sa.Text(), nullable=False),
        sa.Column("is_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("enrolled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_verified_step", sa.Integer(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["assignflow.users.id"],
            name="fk_user_mfa_settings_user_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_user_mfa_settings_user_id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_user_mfa_settings_id"), "user_mfa_settings", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_user_mfa_settings_user_id"), "user_mfa_settings", ["user_id"], unique=True, schema="assignflow")

    op.create_table(
        "mfa_recovery_codes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["assignflow.users.id"],
            name="fk_mfa_recovery_codes_user_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_mfa_recovery_codes_id"), "mfa_recovery_codes", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_mfa_recovery_codes_user_id"), "mfa_recovery_codes", ["user_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_mfa_recovery_codes_code_hash"), "mfa_recovery_codes", ["code_hash"], unique=False, schema="assignflow")

    op.create_table(
        "security_audit_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("outcome", sa.String(length=20), nullable=False),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("target_user_id", sa.Integer(), nullable=True),
        sa.Column("institution_id", sa.Integer(), nullable=True),
        sa.Column("academic_unit_id", sa.Integer(), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.Column("detail", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            "outcome IN ('success', 'failure', 'denied')",
            name="chk_security_audit_outcome",
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["assignflow.users.id"],
            name="fk_security_audit_logs_actor_user_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["target_user_id"],
            ["assignflow.users.id"],
            name="fk_security_audit_logs_target_user_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["institution_id"],
            ["assignflow.institutions.id"],
            name="fk_security_audit_logs_institution_id",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["academic_unit_id"],
            ["assignflow.academic_units.id"],
            name="fk_security_audit_logs_academic_unit_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_security_audit_logs_id"), "security_audit_logs", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_event_type"), "security_audit_logs", ["event_type"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_outcome"), "security_audit_logs", ["outcome"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_actor_user_id"), "security_audit_logs", ["actor_user_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_target_user_id"), "security_audit_logs", ["target_user_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_institution_id"), "security_audit_logs", ["institution_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_academic_unit_id"), "security_audit_logs", ["academic_unit_id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_security_audit_logs_created_at"), "security_audit_logs", ["created_at"], unique=False, schema="assignflow")


def downgrade() -> None:
    """Remove security audit logs, MFA tables, and invitation scope/email binding columns."""
    op.drop_index(op.f("ix_assignflow_security_audit_logs_created_at"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_academic_unit_id"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_institution_id"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_target_user_id"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_actor_user_id"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_outcome"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_event_type"), table_name="security_audit_logs", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_security_audit_logs_id"), table_name="security_audit_logs", schema="assignflow")
    op.drop_table("security_audit_logs", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_mfa_recovery_codes_code_hash"), table_name="mfa_recovery_codes", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_mfa_recovery_codes_user_id"), table_name="mfa_recovery_codes", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_mfa_recovery_codes_id"), table_name="mfa_recovery_codes", schema="assignflow")
    op.drop_table("mfa_recovery_codes", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_user_mfa_settings_user_id"), table_name="user_mfa_settings", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_user_mfa_settings_id"), table_name="user_mfa_settings", schema="assignflow")
    op.drop_table("user_mfa_settings", schema="assignflow")

    op.drop_constraint("chk_auth_tokens_purpose", "auth_tokens", type_="check", schema="assignflow")
    op.execute("DELETE FROM assignflow.auth_tokens WHERE purpose = 'mfa_challenge'")
    op.create_check_constraint(
        "chk_auth_tokens_purpose",
        "auth_tokens",
        "purpose IN ('invitation', 'password_reset')",
        schema="assignflow",
    )

    op.drop_constraint("fk_auth_tokens_academic_unit_id", "auth_tokens", type_="foreignkey", schema="assignflow")
    op.drop_constraint("fk_auth_tokens_institution_id", "auth_tokens", type_="foreignkey", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_academic_unit_id"), table_name="auth_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_institution_id"), table_name="auth_tokens", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_auth_tokens_target_email"), table_name="auth_tokens", schema="assignflow")
    op.drop_column("auth_tokens", "academic_unit_id", schema="assignflow")
    op.drop_column("auth_tokens", "institution_id", schema="assignflow")
    op.drop_column("auth_tokens", "target_email", schema="assignflow")
