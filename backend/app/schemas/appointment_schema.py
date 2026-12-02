"""Appointment schemas (PRD Ch16.8)."""

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import AppointmentStatus, AppointmentType


class AppointmentCreate(BaseModel):
    patient_id: uuid.UUID
    doctor_id: uuid.UUID
    department_id: uuid.UUID
    scheduled_at: datetime
    # A time that has already passed is refused unless the user explicitly confirms
    # ("book anyway"), e.g. to back-fill a visit that already happened.
    allow_past: bool = False


class AppointmentReschedule(BaseModel):
    scheduled_at: datetime
    allow_past: bool = False


class AppointmentOut(BaseModel):
    id: uuid.UUID
    hospital_id: uuid.UUID
    patient_id: uuid.UUID
    doctor_id: uuid.UUID
    department_id: uuid.UUID
    scheduled_at: datetime
    status: AppointmentStatus
    checked_in_at: datetime | None
    appointment_type: AppointmentType | None = None
    previous_consultation_id: uuid.UUID | None = None
    instructions: str | None = None
    notes: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class FollowUpCreate(BaseModel):
    """Doctor-scheduled follow-up. Patient, doctor, department and hospital come from the consultation
    itself, never from the request, so a follow-up can only ever be booked for that consultation's patient."""

    scheduled_at: datetime
    appointment_type: AppointmentType = AppointmentType.follow_up_consultation
    instructions: str | None = Field(default=None, max_length=2000)
    notes: str | None = Field(default=None, max_length=2000)
