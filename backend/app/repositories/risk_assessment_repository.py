"""Risk assessment repository (history is append-only)."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.risk import RiskAssessment


class RiskAssessmentRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def latest_for_consultation(
        self, consultation_id: uuid.UUID, *, hospital_id: uuid.UUID
    ) -> RiskAssessment | None:
        result = await self.db.execute(
            select(RiskAssessment)
            .where(RiskAssessment.consultation_id == consultation_id, RiskAssessment.hospital_id == hospital_id)
            .order_by(RiskAssessment.created_at.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def list_for_consultation(
        self, consultation_id: uuid.UUID, *, hospital_id: uuid.UUID, limit: int = 10
    ) -> list[RiskAssessment]:
        result = await self.db.execute(
            select(RiskAssessment)
            .where(RiskAssessment.consultation_id == consultation_id, RiskAssessment.hospital_id == hospital_id)
            .order_by(RiskAssessment.created_at.desc())
            .limit(limit)
        )
        return list(result.scalars().all())

    async def create(self, row: RiskAssessment) -> RiskAssessment:
        self.db.add(row)
        await self.db.flush()
        return row
