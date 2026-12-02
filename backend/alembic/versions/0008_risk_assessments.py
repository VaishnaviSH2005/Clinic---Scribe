"""Add `risk_assessments`: every heart-risk model run, kept as history (never overwritten).

Additive only: one new table, no changes to existing data.

Revision ID: 0008_risk_assessments
Revises: 0007_seed_demo_appointments
Create Date: 2026-12-02T00:00:00+00:00
"""

from alembic import op

revision = "0008_risk_assessments"
down_revision = "0007_seed_demo_appointments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE risk_assessments (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            consultation_id UUID NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,
            hospital_id UUID NOT NULL REFERENCES hospitals(id),
            patient_id UUID NOT NULL REFERENCES patients(id),
            disease VARCHAR(40) NOT NULL,
            model_version VARCHAR(64) NOT NULL,
            inputs JSONB NOT NULL,
            input_sources JSONB NOT NULL,
            probability NUMERIC(5, 4) NOT NULL,
            band VARCHAR(16) NOT NULL,
            result JSONB NOT NULL,
            created_by UUID REFERENCES users(id),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        "CREATE INDEX ix_risk_assessments_consultation_created "
        "ON risk_assessments (consultation_id, created_at DESC);"
    )


def downgrade() -> None:
    op.execute("DROP TABLE risk_assessments;")
