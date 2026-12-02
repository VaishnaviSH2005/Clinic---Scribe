"""Follow-up appointments: type, link to the previous consultation, instructions and notes.

Additive only: nullable columns, so every existing appointment keeps working unchanged
(appointment_type NULL = an ordinary booking).

Revision ID: 0010_follow_up_appointments
Revises: 0009_audio_validation_language
Create Date: 2026-12-02T00:00:00+00:00
"""

from alembic import op

revision = "0010_follow_up_appointments"
down_revision = "0009_audio_validation_language"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE appointments ADD COLUMN appointment_type VARCHAR(30);")
    op.execute(
        "ALTER TABLE appointments ADD CONSTRAINT ck_appointments_type CHECK (appointment_type IS NULL OR "
        "appointment_type IN ('follow_up_consultation', 'report_review', 'investigation_review', 'general_review'));"
    )
    op.execute("ALTER TABLE appointments ADD COLUMN previous_consultation_id UUID REFERENCES consultations(id);")
    op.execute("ALTER TABLE appointments ADD COLUMN instructions TEXT;")
    op.execute("ALTER TABLE appointments ADD COLUMN notes TEXT;")
    op.execute(
        "CREATE INDEX ix_appointments_previous_consultation ON appointments (previous_consultation_id) "
        "WHERE previous_consultation_id IS NOT NULL;"
    )


def downgrade() -> None:
    op.execute("DROP INDEX ix_appointments_previous_consultation;")
    op.execute("ALTER TABLE appointments DROP COLUMN notes;")
    op.execute("ALTER TABLE appointments DROP COLUMN instructions;")
    op.execute("ALTER TABLE appointments DROP COLUMN previous_consultation_id;")
    op.execute("ALTER TABLE appointments DROP CONSTRAINT ck_appointments_type;")
    op.execute("ALTER TABLE appointments DROP COLUMN appointment_type;")
