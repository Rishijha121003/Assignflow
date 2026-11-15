"""add_assignflow_v2_core_models

Revision ID: e2849b5d35d9
Revises: 0e1264ec285d
Create Date: 2026-11-14 12:46:30.572510

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import text


# revision identifiers, used by Alembic.
revision: str = 'e2849b5d35d9'
down_revision: Union[str, Sequence[str], None] = '0e1264ec285d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema and backfill existing data to V2 models."""
    # 1. Create class_policies
    op.create_table(
        'class_policies',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('class_id', sa.Integer(), nullable=False),
        sa.Column('require_physical_sign', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('block_grading_until_verified', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('allow_late', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('grace_period_minutes', sa.Integer(), nullable=False, server_default=sa.text('0')),
        sa.Column('late_penalty_percent', sa.Numeric(precision=5, scale=2), nullable=False, server_default=sa.text('0.00')),
        sa.Column('resubmission_policy', sa.String(length=50), nullable=False, server_default=sa.text("'approval_only'")),
        sa.Column('show_public_leaderboard', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('leaderboard_top_n', sa.Integer(), nullable=False, server_default=sa.text('10')),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('grace_period_minutes >= 0', name='chk_cp_grace_period'),
        sa.CheckConstraint('late_penalty_percent >= 0.00 AND late_penalty_percent <= 100.00', name='chk_cp_late_penalty'),
        sa.CheckConstraint('leaderboard_top_n > 0 AND leaderboard_top_n <= 100', name='chk_cp_top_n'),
        sa.ForeignKeyConstraint(['class_id'], ['assignflow.classes.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_class_policies_class_id'), 'class_policies', ['class_id'], unique=True, schema='assignflow')
    op.create_index(op.f('ix_assignflow_class_policies_id'), 'class_policies', ['id'], unique=False, schema='assignflow')

    # 2. Create class_resources
    op.create_table(
        'class_resources',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('class_id', sa.Integer(), nullable=False),
        sa.Column('subject_id', sa.Integer(), nullable=True),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('category', sa.String(length=50), nullable=False, server_default=sa.text("'General'")),
        sa.Column('file_path', sa.String(length=500), nullable=True),
        sa.Column('file_name', sa.String(length=255), nullable=True),
        sa.Column('file_size', sa.Integer(), nullable=True),
        sa.Column('external_url', sa.String(length=500), nullable=True),
        sa.Column('uploaded_by_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['class_id'], ['assignflow.classes.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['subject_id'], ['assignflow.subjects.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['uploaded_by_id'], ['assignflow.users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_class_resources_class_id'), 'class_resources', ['class_id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_class_resources_id'), 'class_resources', ['id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_class_resources_subject_id'), 'class_resources', ['subject_id'], unique=False, schema='assignflow')

    # 3. Create upload_staging_leases
    op.create_table(
        'upload_staging_leases',
        sa.Column('staging_token', sa.String(length=64), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('assignment_id', sa.Integer(), nullable=False),
        sa.Column('temp_file_path', sa.String(length=500), nullable=False),
        sa.Column('final_target_path', sa.String(length=500), nullable=False),
        sa.Column('file_sha256', sa.String(length=64), nullable=False),
        sa.Column('file_size', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(length=30), nullable=False, server_default=sa.text("'STAGED'")),
        sa.Column('lease_expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("status IN ('STAGED', 'FINALIZING', 'COMMITTED', 'ABORTED')", name='chk_staging_status'),
        sa.ForeignKeyConstraint(['assignment_id'], ['assignflow.assignments.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['assignflow.users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('staging_token'),
        schema='assignflow'
    )

    # 4. Create submission_versions
    op.create_table(
        'submission_versions',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('submission_id', sa.Integer(), nullable=False),
        sa.Column('version_number', sa.Integer(), nullable=False, server_default=sa.text('1')),
        sa.Column('file_path', sa.String(length=500), nullable=False),
        sa.Column('file_name', sa.String(length=255), nullable=False),
        sa.Column('file_size', sa.Integer(), nullable=False),
        sa.Column('file_sha256', sa.String(length=64), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('submitted_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('original_is_late', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('original_late_minutes', sa.Integer(), nullable=False, server_default=sa.text('0')),
        sa.Column('is_late', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('late_minutes', sa.Integer(), nullable=False, server_default=sa.text('0')),
        sa.Column('snapshot_due_date', sa.DateTime(timezone=True), nullable=True),
        sa.Column('snapshot_require_physical_sign', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('snapshot_block_grading_until_verified', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('snapshot_allow_late', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('snapshot_grace_period_minutes', sa.Integer(), nullable=False, server_default=sa.text('0')),
        sa.Column('snapshot_late_penalty_percent', sa.Numeric(precision=5, scale=2), nullable=False, server_default=sa.text('0.00')),
        sa.Column('snapshot_resubmission_policy', sa.String(length=50), nullable=False, server_default=sa.text("'approval_only'")),
        sa.ForeignKeyConstraint(['submission_id'], ['assignflow.submissions.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('submission_id', 'version_number', name='uq_submission_version'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_submission_versions_id'), 'submission_versions', ['id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_submission_versions_submission_id'), 'submission_versions', ['submission_id'], unique=False, schema='assignflow')

    # 5. Create extension_audit_events
    op.create_table(
        'extension_audit_events',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('assignment_id', sa.Integer(), nullable=False),
        sa.Column('student_id', sa.Integer(), nullable=False),
        sa.Column('submission_version_id', sa.Integer(), nullable=True),
        sa.Column('granted_by_id', sa.Integer(), nullable=False),
        sa.Column('previous_due_date', sa.DateTime(timezone=True), nullable=False),
        sa.Column('extended_due_date', sa.DateTime(timezone=True), nullable=False),
        sa.Column('reason', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['assignment_id'], ['assignflow.assignments.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['granted_by_id'], ['assignflow.users.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['student_id'], ['assignflow.users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['submission_version_id'], ['assignflow.submission_versions.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_extension_audit_events_assignment_id'), 'extension_audit_events', ['assignment_id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_extension_audit_events_id'), 'extension_audit_events', ['id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_extension_audit_events_student_id'), 'extension_audit_events', ['student_id'], unique=False, schema='assignflow')

    # 6. Create grades
    op.create_table(
        'grades',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('submission_id', sa.Integer(), nullable=False),
        sa.Column('submission_version_id', sa.Integer(), nullable=False),
        sa.Column('grader_id', sa.Integer(), nullable=True),
        sa.Column('score', sa.Numeric(precision=6, scale=2), nullable=False),
        sa.Column('max_marks', sa.Numeric(precision=6, scale=2), nullable=False, server_default=sa.text('100.00')),
        sa.Column('feedback', sa.Text(), nullable=True),
        sa.Column('feedback_tags', sa.String(length=255), nullable=True),
        sa.Column('is_authoritative', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('graded_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('score >= 0.00', name='chk_grade_score_non_negative'),
        sa.CheckConstraint('max_marks > 0.00', name='chk_grade_max_marks_positive'),
        sa.CheckConstraint('score <= max_marks', name='chk_grade_score_lte_max'),
        sa.ForeignKeyConstraint(['grader_id'], ['assignflow.users.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['submission_id'], ['assignflow.submissions.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['submission_version_id'], ['assignflow.submission_versions.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_grades_id'), 'grades', ['id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_grades_submission_id'), 'grades', ['submission_id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_grades_submission_version_id'), 'grades', ['submission_version_id'], unique=False, schema='assignflow')
    op.create_index('uq_authoritative_grade_per_version', 'grades', ['submission_version_id'], unique=True, schema='assignflow', postgresql_where=sa.text('is_authoritative = true'))

    # 7. Create verification_events
    op.create_table(
        'verification_events',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('submission_id', sa.Integer(), nullable=False),
        sa.Column('submission_version_id', sa.Integer(), nullable=False),
        sa.Column('verifier_id', sa.Integer(), nullable=False),
        sa.Column('event_type', sa.String(length=20), nullable=False),
        sa.Column('verification_type', sa.String(length=50), nullable=False, server_default=sa.text("'lab_notebook'")),
        sa.Column('reason', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("event_type IN ('VERIFY', 'REVOKE')", name='chk_verif_event_type'),
        sa.CheckConstraint("event_type != 'REVOKE' OR (reason IS NOT NULL AND length(trim(reason)) >= 5)", name='chk_verif_revoke_reason'),
        sa.ForeignKeyConstraint(['submission_id'], ['assignflow.submissions.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['submission_version_id'], ['assignflow.submission_versions.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['verifier_id'], ['assignflow.users.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_verification_events_id'), 'verification_events', ['id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_verification_events_submission_id'), 'verification_events', ['submission_id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_verification_events_submission_version_id'), 'verification_events', ['submission_version_id'], unique=False, schema='assignflow')

    # 8. Create grade_release_events
    op.create_table(
        'grade_release_events',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('submission_id', sa.Integer(), nullable=False),
        sa.Column('grade_id', sa.Integer(), nullable=False),
        sa.Column('event_type', sa.String(length=20), nullable=False),
        sa.Column('actor_id', sa.Integer(), nullable=False),
        sa.Column('channel', sa.String(length=30), nullable=False, server_default=sa.text("'single_manual'")),
        sa.Column('reason', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("event_type IN ('RELEASE', 'REVOKE')", name='chk_release_event_type'),
        sa.CheckConstraint("event_type != 'REVOKE' OR (reason IS NOT NULL AND length(trim(reason)) >= 5)", name='chk_release_revoke_reason'),
        sa.ForeignKeyConstraint(['actor_id'], ['assignflow.users.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['grade_id'], ['assignflow.grades.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['submission_id'], ['assignflow.submissions.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        schema='assignflow'
    )
    op.create_index(op.f('ix_assignflow_grade_release_events_grade_id'), 'grade_release_events', ['grade_id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_grade_release_events_id'), 'grade_release_events', ['id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_grade_release_events_submission_id'), 'grade_release_events', ['submission_id'], unique=False, schema='assignflow')

    # 9. Add override columns to assignments table
    op.add_column('assignments', sa.Column('override_require_physical_sign', sa.Boolean(), nullable=True), schema='assignflow')
    op.add_column('assignments', sa.Column('override_block_grading_until_verified', sa.Boolean(), nullable=True), schema='assignflow')
    op.add_column('assignments', sa.Column('override_allow_late', sa.Boolean(), nullable=True), schema='assignflow')
    op.add_column('assignments', sa.Column('override_grace_period_minutes', sa.Integer(), nullable=True), schema='assignflow')
    op.add_column('assignments', sa.Column('override_late_penalty_percent', sa.Float(), nullable=True), schema='assignflow')
    op.add_column('assignments', sa.Column('override_resubmission_policy', sa.String(length=50), nullable=True), schema='assignflow')

    # 10. Add V2 columns to submissions table
    op.add_column('submissions', sa.Column('active_version_id', sa.Integer(), nullable=True), schema='assignflow')
    op.add_column('submissions', sa.Column('published_grade_id', sa.Integer(), nullable=True), schema='assignflow')
    op.add_column('submissions', sa.Column('submission_status', sa.String(length=30), nullable=False, server_default=sa.text("'NOT_SUBMITTED'")), schema='assignflow')
    op.add_column('submissions', sa.Column('verification_status', sa.String(length=30), nullable=False, server_default=sa.text("'NOT_REQUIRED'")), schema='assignflow')
    op.add_column('submissions', sa.Column('grading_status', sa.String(length=30), nullable=False, server_default=sa.text("'UNGRADED'")), schema='assignflow')

    op.create_index(op.f('ix_assignflow_submissions_active_version_id'), 'submissions', ['active_version_id'], unique=False, schema='assignflow')
    op.create_index(op.f('ix_assignflow_submissions_published_grade_id'), 'submissions', ['published_grade_id'], unique=False, schema='assignflow')

    # Add constraints
    op.create_check_constraint(
        'chk_v2_submission_status',
        'submissions',
        "submission_status IN ('NOT_SUBMITTED', 'SUBMITTED', 'RETURNED', 'GRADED')",
        schema='assignflow'
    )
    op.create_check_constraint(
        'chk_v2_verification_status',
        'submissions',
        "verification_status IN ('NOT_REQUIRED', 'PENDING', 'VERIFIED')",
        schema='assignflow'
    )
    op.create_check_constraint(
        'chk_v2_grading_status',
        'submissions',
        "grading_status IN ('UNGRADED', 'DRAFT', 'RELEASED')",
        schema='assignflow'
    )

    # Circular foreign key constraints with use_alter
    op.create_foreign_key(
        'fk_submission_active_version',
        'submissions',
        'submission_versions',
        ['active_version_id'],
        ['id'],
        source_schema='assignflow',
        referent_schema='assignflow',
        ondelete='SET NULL',
        use_alter=True,
    )
    op.create_foreign_key(
        'fk_submission_published_grade',
        'submissions',
        'grades',
        ['published_grade_id'],
        ['id'],
        source_schema='assignflow',
        referent_schema='assignflow',
        ondelete='SET NULL',
        use_alter=True,
    )

    # =========================================================================
    # 11. IDEMPOTENT DATA BACKFILL
    # =========================================================================
    conn = op.get_bind()

    # 11.1 Default ClassPolicy for all classes
    conn.execute(text("""
        INSERT INTO assignflow.class_policies (
            class_id,
            require_physical_sign,
            block_grading_until_verified,
            allow_late,
            grace_period_minutes,
            late_penalty_percent,
            resubmission_policy,
            show_public_leaderboard,
            leaderboard_top_n,
            created_at,
            updated_at
        )
        SELECT
            c.id,
            false,
            false,
            true,
            0,
            0.00,
            'approval_only',
            false,
            10,
            NOW(),
            NOW()
        FROM assignflow.classes c
        WHERE c.id NOT IN (SELECT cp.class_id FROM assignflow.class_policies cp);
    """))

    # 11.2 Backfill historical submission versions from submission_history
    conn.execute(text("""
        INSERT INTO assignflow.submission_versions (
            submission_id,
            version_number,
            file_path,
            file_name,
            file_size,
            file_sha256,
            notes,
            submitted_at,
            original_is_late,
            original_late_minutes,
            is_late,
            late_minutes,
            snapshot_require_physical_sign,
            snapshot_block_grading_until_verified,
            snapshot_allow_late,
            snapshot_grace_period_minutes,
            snapshot_late_penalty_percent,
            snapshot_resubmission_policy
        )
        SELECT
            sh.submission_id,
            sh.attempt_number,
            sh.file_path,
            sh.file_name,
            sh.file_size,
            NULL,
            sh.notes,
            sh.submitted_at,
            sh.is_late,
            0,
            sh.is_late,
            0,
            false,
            false,
            true,
            0,
            0.00,
            'approval_only'
        FROM assignflow.submission_history sh
        ON CONFLICT (submission_id, version_number) DO NOTHING;
    """))

    # 11.3 Backfill current submission versions from submissions
    conn.execute(text("""
        INSERT INTO assignflow.submission_versions (
            submission_id,
            version_number,
            file_path,
            file_name,
            file_size,
            file_sha256,
            notes,
            submitted_at,
            original_is_late,
            original_late_minutes,
            is_late,
            late_minutes,
            snapshot_require_physical_sign,
            snapshot_block_grading_until_verified,
            snapshot_allow_late,
            snapshot_grace_period_minutes,
            snapshot_late_penalty_percent,
            snapshot_resubmission_policy
        )
        SELECT
            s.id,
            COALESCE(s.attempt_number, 1),
            s.file_path,
            s.file_name,
            s.file_size,
            NULL,
            s.notes,
            s.submitted_at,
            s.is_late,
            0,
            s.is_late,
            0,
            false,
            false,
            true,
            0,
            0.00,
            'approval_only'
        FROM assignflow.submissions s
        ON CONFLICT (submission_id, version_number) DO NOTHING;
    """))

    # 11.4 Point submissions.active_version_id to the version matching attempt_number
    conn.execute(text("""
        UPDATE assignflow.submissions s
        SET active_version_id = sv.id
        FROM assignflow.submission_versions sv
        WHERE sv.submission_id = s.id
          AND sv.version_number = COALESCE(s.attempt_number, 1);
    """))

    # 11.5 Update submissions status columns to match V2 state machine
    conn.execute(text("""
        UPDATE assignflow.submissions
        SET
            submission_status = CASE
                WHEN status IN ('graded', 'released') THEN 'GRADED'
                WHEN status = 'submitted' THEN 'SUBMITTED'
                ELSE 'NOT_SUBMITTED'
            END,
            verification_status = 'NOT_REQUIRED',
            grading_status = CASE
                WHEN status = 'released' THEN 'RELEASED'
                WHEN status = 'graded' THEN 'DRAFT'
                ELSE 'UNGRADED'
            END;
    """))

    # 11.6 Backfill authoritative grades for graded/released submissions
    conn.execute(text("""
        INSERT INTO assignflow.grades (
            submission_id,
            submission_version_id,
            grader_id,
            score,
            max_marks,
            feedback,
            feedback_tags,
            is_authoritative,
            graded_at,
            updated_at
        )
        SELECT
            s.id,
            s.active_version_id,
            s.graded_by_id,
            s.grade,
            COALESCE(a.max_marks, 100.00),
            s.feedback,
            NULL,
            true,
            COALESCE(s.graded_at, s.submitted_at, NOW()),
            COALESCE(s.graded_at, s.submitted_at, NOW())
        FROM assignflow.submissions s
        JOIN assignflow.assignments a ON a.id = s.assignment_id
        WHERE s.grade IS NOT NULL
          AND s.active_version_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM assignflow.grades g
              WHERE g.submission_version_id = s.active_version_id
          );
    """))

    # 11.7 Backfill grade release events and set published_grade_id for released submissions
    conn.execute(text("""
        INSERT INTO assignflow.grade_release_events (
            submission_id,
            grade_id,
            event_type,
            actor_id,
            channel,
            reason,
            created_at
        )
        SELECT
            s.id,
            g.id,
            'RELEASE',
            COALESCE(
                s.graded_by_id,
                (SELECT c.teacher_id FROM assignflow.classes c JOIN assignflow.assignments a ON a.class_id = c.id WHERE a.id = s.assignment_id),
                (SELECT id FROM assignflow.users WHERE role = 'teacher' LIMIT 1)
            ),
            'auto_finalized',
            NULL,
            COALESCE(s.released_at, s.graded_at, NOW())
        FROM assignflow.submissions s
        JOIN assignflow.grades g ON g.submission_version_id = s.active_version_id AND g.is_authoritative = true
        WHERE s.status = 'released'
          AND NOT EXISTS (
              SELECT 1 FROM assignflow.grade_release_events gre
              WHERE gre.grade_id = g.id AND gre.event_type = 'RELEASE'
          );
    """))

    conn.execute(text("""
        UPDATE assignflow.submissions s
        SET published_grade_id = g.id
        FROM assignflow.grades g
        WHERE g.submission_version_id = s.active_version_id
          AND g.is_authoritative = true
          AND s.status = 'released';
    """))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint('fk_submission_published_grade', 'submissions', schema='assignflow', type_='foreignkey')
    op.drop_constraint('fk_submission_active_version', 'submissions', schema='assignflow', type_='foreignkey')
    op.drop_constraint('chk_v2_grading_status', 'submissions', schema='assignflow', type_='check')
    op.drop_constraint('chk_v2_verification_status', 'submissions', schema='assignflow', type_='check')
    op.drop_constraint('chk_v2_submission_status', 'submissions', schema='assignflow', type_='check')

    op.drop_index(op.f('ix_assignflow_submissions_published_grade_id'), table_name='submissions', schema='assignflow')
    op.drop_index(op.f('ix_assignflow_submissions_active_version_id'), table_name='submissions', schema='assignflow')

    op.drop_column('submissions', 'grading_status', schema='assignflow')
    op.drop_column('submissions', 'verification_status', schema='assignflow')
    op.drop_column('submissions', 'submission_status', schema='assignflow')
    op.drop_column('submissions', 'published_grade_id', schema='assignflow')
    op.drop_column('submissions', 'active_version_id', schema='assignflow')

    op.drop_column('assignments', 'override_resubmission_policy', schema='assignflow')
    op.drop_column('assignments', 'override_late_penalty_percent', schema='assignflow')
    op.drop_column('assignments', 'override_grace_period_minutes', schema='assignflow')
    op.drop_column('assignments', 'override_allow_late', schema='assignflow')
    op.drop_column('assignments', 'override_block_grading_until_verified', schema='assignflow')
    op.drop_column('assignments', 'override_require_physical_sign', schema='assignflow')

    op.drop_table('grade_release_events', schema='assignflow')
    op.drop_table('verification_events', schema='assignflow')
    op.drop_table('grades', schema='assignflow')
    op.drop_table('extension_audit_events', schema='assignflow')
    op.drop_table('submission_versions', schema='assignflow')
    op.drop_table('upload_staging_leases', schema='assignflow')
    op.drop_table('class_resources', schema='assignflow')
    op.drop_table('class_policies', schema='assignflow')
