"""AI-extracted medical entity repository (PRD Ch15.7.3)."""

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.consultation import AiEntity, Consultation


class AiEntityRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_consultation_id(self, consultation_id: uuid.UUID) -> AiEntity | None:
        result = await self.db.execute(select(AiEntity).where(AiEntity.consultation_id == consultation_id))
        return result.scalar_one_or_none()

    async def list_vitals_for_patient(
        self, patient_id: uuid.UUID, *, hospital_id: uuid.UUID, limit: int = 8
    ) -> list[tuple[uuid.UUID, datetime, dict]]:
        """(consultation_id, started_at, vitals) for the patient's most recent consultations
        in this hospital that have extracted vitals, newest first."""
        result = await self.db.execute(
            select(Consultation.id, Consultation.started_at, Consultation.created_at, AiEntity.vitals)
            .join(AiEntity, AiEntity.consultation_id == Consultation.id)
            .where(
                Consultation.patient_id == patient_id,
                Consultation.hospital_id == hospital_id,
                Consultation.deleted_at.is_(None),
                AiEntity.vitals.is_not(None),
            )
            .order_by(Consultation.created_at.desc())
            .limit(limit)
        )
        return [(cid, started or created, vitals) for cid, started, created, vitals in result.all() if vitals]

    async def create(self, entity: AiEntity) -> AiEntity:
        self.db.add(entity)
        await self.db.flush()
        return entity

    async def save(self, entity: AiEntity) -> AiEntity:
        await self.db.flush()
        return entity
