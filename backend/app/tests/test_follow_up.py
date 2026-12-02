"""Follow-up scheduling rules (booking guards, linkage to the consultation, status transitions)."""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

import pytest
from pydantic import ValidationError

from app.core.exceptions import ForbiddenError
from app.models.enums import AppointmentStatus, AppointmentType, ConsultationStatus
from app.schemas.appointment_schema import FollowUpCreate
from app.services import appointment_service as svc

NOW = datetime.now(timezone.utc)
FUTURE = NOW + timedelta(days=7)


def _consultation(status=ConsultationStatus.pending_review) -> Any:
    return SimpleNamespace(
        id=uuid.uuid4(),
        hospital_id=uuid.uuid4(),
        patient_id=uuid.uuid4(),
        doctor_id=uuid.uuid4(),
        department_id=uuid.uuid4(),
        status=status,
    )


class _Repo:
    created: Any = None
    conflict: Any = None

    def __init__(self, _db):
        pass

    async def find_conflict(self, doctor_id, when, exclude_id=None):
        return _Repo.conflict

    async def create(self, appointment):
        _Repo.created = appointment
        appointment.id = uuid.uuid4()
        return appointment


@pytest.fixture(autouse=True)
def _wire(monkeypatch):
    _Repo.created = _Repo.conflict = None
    events: list[Any] = []
    audits: list[dict] = []

    class _Timeline:
        def __init__(self, _db):
            pass

        async def create(self, event):
            events.append(event)

    async def _audit(_db, **kwargs):
        audits.append(kwargs)

    monkeypatch.setattr(svc, "AppointmentRepository", _Repo)
    monkeypatch.setattr(svc, "TimelineEventRepository", _Timeline)
    monkeypatch.setattr(svc, "record_audit_event", _audit)
    return SimpleNamespace(events=events, audits=audits)


class TestSchema:
    def test_type_defaults_to_follow_up_consultation(self):
        assert FollowUpCreate(scheduled_at=FUTURE).appointment_type == AppointmentType.follow_up_consultation

    def test_rejects_unknown_type(self):
        with pytest.raises(ValidationError):
            FollowUpCreate(scheduled_at=FUTURE, appointment_type="surgery")  # type: ignore[arg-type]

    def test_rejects_oversized_text(self):
        with pytest.raises(ValidationError):
            FollowUpCreate(scheduled_at=FUTURE, notes="x" * 2001)

    def test_request_cannot_carry_patient_or_doctor(self):
        # Patient/doctor/hospital come from the consultation, never from the request body.
        fields = set(FollowUpCreate.model_fields)
        assert not fields & {"patient_id", "doctor_id", "hospital_id", "department_id"}


class TestSchedule:
    async def test_links_to_the_consultation_and_copies_its_people(self, _wire):
        c = _consultation()
        data = FollowUpCreate(
            scheduled_at=FUTURE,
            appointment_type=AppointmentType.report_review,
            instructions=" Bring ECG ",
            notes=" ",
        )
        a = await svc.schedule_follow_up(None, consultation=c, data=data, actor_id=c.doctor_id)  # type: ignore[arg-type]
        assert a.previous_consultation_id == c.id
        assert (a.patient_id, a.doctor_id, a.hospital_id, a.department_id) == (
            c.patient_id,
            c.doctor_id,
            c.hospital_id,
            c.department_id,
        )
        assert a.status == AppointmentStatus.upcoming and a.appointment_type == "report_review"
        assert a.instructions == "Bring ECG" and a.notes is None  # trimmed; blank becomes null

    async def test_writes_a_timeline_event_and_an_audit_entry(self, _wire):
        c = _consultation(ConsultationStatus.approved)
        await svc.schedule_follow_up(
            None, consultation=c, data=FollowUpCreate(scheduled_at=FUTURE), actor_id=c.doctor_id
        )  # type: ignore[arg-type]
        assert _wire.events[0].title == "Follow-up consultation scheduled"
        assert _wire.audits[0]["action"] == "follow_up_scheduled"
        assert _wire.audits[0]["metadata"]["consultation_id"] == str(c.id)

    @pytest.mark.parametrize(
        "status", [ConsultationStatus.draft, ConsultationStatus.in_progress, ConsultationStatus.ai_processing]
    )
    async def test_not_allowed_before_results_are_ready(self, status):
        with pytest.raises(svc.FollowUpNotAllowedError):
            await svc.schedule_follow_up(
                None,
                consultation=_consultation(status),
                data=FollowUpCreate(scheduled_at=FUTURE),
                actor_id=uuid.uuid4(),  # type: ignore[arg-type]
            )
        assert _Repo.created is None

    async def test_a_time_in_the_past_is_refused(self):
        with pytest.raises(svc.AppointmentInPastError):
            await svc.schedule_follow_up(
                None,
                consultation=_consultation(),  # type: ignore[arg-type]
                data=FollowUpCreate(scheduled_at=NOW - timedelta(days=1)),
                actor_id=uuid.uuid4(),
            )
        assert _Repo.created is None

    async def test_double_booking_the_doctor_is_refused(self):
        _Repo.conflict = object()
        with pytest.raises(svc.DoctorUnavailableError):
            await svc.schedule_follow_up(
                None,
                consultation=_consultation(),
                data=FollowUpCreate(scheduled_at=FUTURE),
                actor_id=uuid.uuid4(),  # type: ignore[arg-type]
            )
        assert _Repo.created is None  # nothing is saved, so the UI can never show a false success


class TestOwnershipAndTransitions:
    def test_doctor_cannot_manage_another_doctors_appointment(self):
        appointment: Any = SimpleNamespace(doctor_id=uuid.uuid4())
        with pytest.raises(ForbiddenError):
            svc._ensure_doctor_owns(appointment, uuid.uuid4())

    def test_doctor_can_manage_their_own_and_staff_are_unrestricted(self):
        mine = uuid.uuid4()
        appointment: Any = SimpleNamespace(doctor_id=mine)
        svc._ensure_doctor_owns(appointment, mine)
        svc._ensure_doctor_owns(appointment, None)

    @pytest.fixture
    def appt(self, monkeypatch):
        holder = SimpleNamespace(
            id=uuid.uuid4(),
            status=AppointmentStatus.upcoming,
            scheduled_at=NOW - timedelta(hours=2),
            doctor_id=uuid.uuid4(),
            updated_by=None,
        )

        async def _get(_db, **_kwargs):
            return holder

        class _R:
            def __init__(self, _db):
                pass

            async def save(self, a):
                return a

        monkeypatch.setattr(svc, "get_appointment", _get)
        monkeypatch.setattr(svc, "AppointmentRepository", _R)
        return holder

    async def test_no_show_after_the_time_has_passed(self, appt):
        out = await svc.mark_no_show(
            None, appointment_id=uuid.uuid4(), hospital_id=uuid.uuid4(), actor_id=uuid.uuid4()
        )  # type: ignore[arg-type]
        assert out.status == AppointmentStatus.missed

    async def test_no_show_before_the_time_is_refused(self, appt):
        appt.scheduled_at = NOW + timedelta(days=1)
        with pytest.raises(svc.InvalidAppointmentStateError):
            await svc.mark_no_show(
                None, appointment_id=uuid.uuid4(), hospital_id=uuid.uuid4(), actor_id=uuid.uuid4()
            )  # type: ignore[arg-type]

    @pytest.mark.parametrize(
        "status", [AppointmentStatus.completed, AppointmentStatus.cancelled, AppointmentStatus.missed]
    )
    async def test_closed_appointments_cannot_change_again(self, appt, status):
        appt.status = status
        for fn in (svc.mark_no_show, svc.mark_completed):
            with pytest.raises(svc.InvalidAppointmentStateError):
                await fn(None, appointment_id=uuid.uuid4(), hospital_id=uuid.uuid4(), actor_id=uuid.uuid4())  # type: ignore[arg-type]

    async def test_complete(self, appt):
        out = await svc.mark_completed(
            None, appointment_id=uuid.uuid4(), hospital_id=uuid.uuid4(), actor_id=uuid.uuid4()
        )  # type: ignore[arg-type]
        assert out.status == AppointmentStatus.completed
