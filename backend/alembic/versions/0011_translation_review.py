"""Doctor verification of machine-translated (Kannada) transcripts.

Additive only: one nullable column.

Revision ID: 0011_translation_review
Revises: 0010_follow_up_appointments
Create Date: 2026-12-02T00:00:00+00:00
"""

from alembic import op

revision = "0011_translation_review"
down_revision = "0010_follow_up_appointments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE consultation_transcripts ADD COLUMN translation_review JSONB;")


def downgrade() -> None:
    op.execute("ALTER TABLE consultation_transcripts DROP COLUMN translation_review;")
