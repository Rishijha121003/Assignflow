"""add_institutional_foundation

Revision ID: 9f3c2d8a1b4e
Revises: 6b6cc41f1683
Create Date: 2026-12-17 13:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "9f3c2d8a1b4e"
down_revision: Union[str, Sequence[str], None] = "6b6cc41f1683"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add institutional hierarchy, admin unit scopes, and class-subject teacher ownership."""
    op.create_table(
        "institutions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("code", sa.String(length=50), nullable=True),
        sa.Column("is_singleton", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("is_singleton = true", name="chk_institutions_singleton"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("is_singleton", name="uq_institutions_singleton"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_institutions_id"), "institutions", ["id"], unique=False, schema="assignflow")
    op.create_index(op.f("ix_assignflow_institutions_code"), "institutions", ["code"], unique=True, schema="assignflow")

    op.create_table(
        "academic_units",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("institution_id", sa.Integer(), nullable=False),
        sa.Column("parent_unit_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("code", sa.String(length=50), nullable=True),
        sa.Column("unit_type", sa.String(length=30), server_default="department", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("unit_type IN ('school', 'department')", name="chk_academic_unit_type"),
        sa.CheckConstraint(
            "parent_unit_id IS NULL OR parent_unit_id != id",
            name="chk_academic_unit_not_self_parent",
        ),
        sa.ForeignKeyConstraint(
            ["institution_id"],
            ["assignflow.institutions.id"],
            name="fk_academic_units_institution_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["parent_unit_id"],
            ["assignflow.academic_units.id"],
            name="fk_academic_units_parent_unit_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("institution_id", "name", name="uq_institution_academic_unit_name"),
        sa.UniqueConstraint("institution_id", "code", name="uq_institution_academic_unit_code"),
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_academic_units_id"), "academic_units", ["id"], unique=False, schema="assignflow")
    op.create_index(
        op.f("ix_assignflow_academic_units_institution_id"),
        "academic_units",
        ["institution_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_academic_units_parent_unit_id"),
        "academic_units",
        ["parent_unit_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(op.f("ix_assignflow_academic_units_code"), "academic_units", ["code"], unique=False, schema="assignflow")

    op.create_table(
        "admin_unit_scopes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("admin_user_id", sa.Integer(), nullable=False),
        sa.Column("academic_unit_id", sa.Integer(), nullable=False),
        sa.Column("assigned_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["admin_user_id"],
            ["assignflow.users.id"],
            name="fk_admin_unit_scopes_admin_user_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["academic_unit_id"],
            ["assignflow.academic_units.id"],
            name="fk_admin_unit_scopes_academic_unit_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("admin_user_id", "academic_unit_id", name="uq_admin_user_academic_unit"),
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_admin_unit_scopes_id"),
        "admin_unit_scopes",
        ["id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_admin_unit_scopes_admin_user_id"),
        "admin_unit_scopes",
        ["admin_user_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_admin_unit_scopes_academic_unit_id"),
        "admin_unit_scopes",
        ["academic_unit_id"],
        unique=False,
        schema="assignflow",
    )

    op.add_column("semesters", sa.Column("academic_unit_id", sa.Integer(), nullable=True), schema="assignflow")
    op.create_foreign_key(
        "fk_semesters_academic_unit_id",
        "semesters",
        "academic_units",
        ["academic_unit_id"],
        ["id"],
        source_schema="assignflow",
        referent_schema="assignflow",
        ondelete="SET NULL",
    )
    op.create_index(
        op.f("ix_assignflow_semesters_academic_unit_id"),
        "semesters",
        ["academic_unit_id"],
        unique=False,
        schema="assignflow",
    )
    op.alter_column("semesters", "teacher_id", existing_type=sa.Integer(), nullable=True, schema="assignflow")

    op.add_column("classes", sa.Column("academic_unit_id", sa.Integer(), nullable=True), schema="assignflow")
    op.create_foreign_key(
        "fk_classes_academic_unit_id",
        "classes",
        "academic_units",
        ["academic_unit_id"],
        ["id"],
        source_schema="assignflow",
        referent_schema="assignflow",
        ondelete="SET NULL",
    )
    op.create_index(
        op.f("ix_assignflow_classes_academic_unit_id"),
        "classes",
        ["academic_unit_id"],
        unique=False,
        schema="assignflow",
    )
    op.alter_column("classes", "teacher_id", existing_type=sa.Integer(), nullable=True, schema="assignflow")

    op.create_unique_constraint("uq_subjects_id_class_id", "subjects", ["id", "class_id"], schema="assignflow")

    op.create_table(
        "class_subject_teachers",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("class_id", sa.Integer(), nullable=False),
        sa.Column("subject_id", sa.Integer(), nullable=False),
        sa.Column("teacher_id", sa.Integer(), nullable=False),
        sa.Column("assigned_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["class_id"],
            ["assignflow.classes.id"],
            name="fk_cst_class_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["assignflow.subjects.id"],
            name="fk_cst_subject_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id", "class_id"],
            ["assignflow.subjects.id", "assignflow.subjects.class_id"],
            name="fk_cst_subject_class",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["assignflow.users.id"],
            name="fk_cst_teacher_id",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_by_id"],
            ["assignflow.users.id"],
            name="fk_cst_assigned_by_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("class_id", "subject_id", name="uq_class_subject_teacher"),
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_class_subject_teachers_id"),
        "class_subject_teachers",
        ["id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_class_subject_teachers_class_id"),
        "class_subject_teachers",
        ["class_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_class_subject_teachers_subject_id"),
        "class_subject_teachers",
        ["subject_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_class_subject_teachers_teacher_id"),
        "class_subject_teachers",
        ["teacher_id"],
        unique=False,
        schema="assignflow",
    )
    op.create_index(
        op.f("ix_assignflow_class_subject_teachers_assigned_by_id"),
        "class_subject_teachers",
        ["assigned_by_id"],
        unique=False,
        schema="assignflow",
    )

    # Non-destructive AssignFlow 1.0 compatibility backfill
    connection = op.get_bind()
    connection.execute(
        sa.text(
            """
            INSERT INTO assignflow.class_subject_teachers (class_id, subject_id, teacher_id, created_at, updated_at)
            SELECT s.class_id, s.id, c.teacher_id, now(), now()
            FROM assignflow.subjects s
            JOIN assignflow.classes c ON c.id = s.class_id
            JOIN assignflow.users u ON u.id = c.teacher_id
            WHERE c.teacher_id IS NOT NULL
            ON CONFLICT (class_id, subject_id) DO NOTHING
            """
        )
    )


def downgrade() -> None:
    """
    Revert institutional foundation tables and columns cleanly.

    Known downgrade limitation: when institutional `classes` or `semesters` rows
    exist with `teacher_id IS NULL`, this downgrade removes the institutional
    tables and `academic_unit_id` columns while preserving those existing rows by
    skipping `ALTER COLUMN teacher_id SET NOT NULL`. Operators must backfill or
    remove `NULL` `teacher_id` rows before re-enforcing 1.0 `NOT NULL` constraints.
    """
    op.drop_index(
        op.f("ix_assignflow_class_subject_teachers_assigned_by_id"),
        table_name="class_subject_teachers",
        schema="assignflow",
    )
    op.drop_index(
        op.f("ix_assignflow_class_subject_teachers_teacher_id"),
        table_name="class_subject_teachers",
        schema="assignflow",
    )
    op.drop_index(
        op.f("ix_assignflow_class_subject_teachers_subject_id"),
        table_name="class_subject_teachers",
        schema="assignflow",
    )
    op.drop_index(
        op.f("ix_assignflow_class_subject_teachers_class_id"),
        table_name="class_subject_teachers",
        schema="assignflow",
    )
    op.drop_index(
        op.f("ix_assignflow_class_subject_teachers_id"),
        table_name="class_subject_teachers",
        schema="assignflow",
    )
    op.drop_table("class_subject_teachers", schema="assignflow")

    op.drop_constraint("uq_subjects_id_class_id", "subjects", schema="assignflow", type_="unique")

    connection = op.get_bind()
    null_class_teachers = connection.execute(
        sa.text("SELECT count(*) FROM assignflow.classes WHERE teacher_id IS NULL")
    ).scalar()
    if null_class_teachers == 0:
        op.alter_column("classes", "teacher_id", existing_type=sa.Integer(), nullable=False, schema="assignflow")

    op.drop_index(op.f("ix_assignflow_classes_academic_unit_id"), table_name="classes", schema="assignflow")
    op.drop_constraint("fk_classes_academic_unit_id", "classes", schema="assignflow", type_="foreignkey")
    op.drop_column("classes", "academic_unit_id", schema="assignflow")

    null_semester_teachers = connection.execute(
        sa.text("SELECT count(*) FROM assignflow.semesters WHERE teacher_id IS NULL")
    ).scalar()
    if null_semester_teachers == 0:
        op.alter_column("semesters", "teacher_id", existing_type=sa.Integer(), nullable=False, schema="assignflow")

    op.drop_index(op.f("ix_assignflow_semesters_academic_unit_id"), table_name="semesters", schema="assignflow")
    op.drop_constraint("fk_semesters_academic_unit_id", "semesters", schema="assignflow", type_="foreignkey")
    op.drop_column("semesters", "academic_unit_id", schema="assignflow")

    op.drop_index(
        op.f("ix_assignflow_admin_unit_scopes_academic_unit_id"),
        table_name="admin_unit_scopes",
        schema="assignflow",
    )
    op.drop_index(
        op.f("ix_assignflow_admin_unit_scopes_admin_user_id"),
        table_name="admin_unit_scopes",
        schema="assignflow",
    )
    op.drop_index(
        op.f("ix_assignflow_admin_unit_scopes_id"),
        table_name="admin_unit_scopes",
        schema="assignflow",
    )
    op.drop_table("admin_unit_scopes", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_academic_units_code"), table_name="academic_units", schema="assignflow")
    op.drop_index(
        op.f("ix_assignflow_academic_units_parent_unit_id"),
        table_name="academic_units",
        schema="assignflow",
    )
    op.drop_index(op.f("ix_assignflow_academic_units_institution_id"), table_name="academic_units", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_academic_units_id"), table_name="academic_units", schema="assignflow")
    op.drop_table("academic_units", schema="assignflow")

    op.drop_index(op.f("ix_assignflow_institutions_code"), table_name="institutions", schema="assignflow")
    op.drop_index(op.f("ix_assignflow_institutions_id"), table_name="institutions", schema="assignflow")
    op.drop_table("institutions", schema="assignflow")
