"""Audio validation, clinical-relevance result, consultation language and Kannada translation.

Additive only: new nullable/defaulted columns, existing rows keep working (language defaults to 'en').

Revision ID: 0009_audio_validation_language
Revises: 0008_risk_assessments
Create Date: 2026-12-02T00:00:00+00:00
"""

from alembic import op

revision = "0009_audio_validation_language"
down_revision = "0008_risk_assessments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE consultations ADD COLUMN language VARCHAR(5) NOT NULL DEFAULT 'en';")
    op.execute("ALTER TABLE consultations ADD CONSTRAINT ck_consultations_language CHECK (language IN ('en', 'kn'));")
    op.execute("ALTER TABLE consultation_transcripts ADD COLUMN detected_language VARCHAR(8);")
    op.execute("ALTER TABLE consultation_transcripts ADD COLUMN english_transcript JSONB;")
    op.execute("ALTER TABLE consultation_transcripts ADD COLUMN audio_validation JSONB;")
    op.execute("ALTER TABLE consultation_transcripts ADD COLUMN clinical_relevance JSONB;")
    op.execute("ALTER TABLE consultation_transcripts ADD COLUMN audio_attempts JSONB NOT NULL DEFAULT '[]'::jsonb;")


def downgrade() -> None:
    op.execute("ALTER TABLE consultation_transcripts DROP COLUMN audio_attempts;")
    op.execute("ALTER TABLE consultation_transcripts DROP COLUMN clinical_relevance;")
    op.execute("ALTER TABLE consultation_transcripts DROP COLUMN audio_validation;")
    op.execute("ALTER TABLE consultation_transcripts DROP COLUMN english_transcript;")
    op.execute("ALTER TABLE consultation_transcripts DROP COLUMN detected_language;")
    op.execute("ALTER TABLE consultations DROP CONSTRAINT ck_consultations_language;")
    op.execute("ALTER TABLE consultations DROP COLUMN language;")
