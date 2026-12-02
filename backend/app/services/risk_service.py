"""Heart-risk assessment for a consultation.

Inputs come from three places, in this order of precedence:
  1. values the doctor typed (always win),
  2. facts already on the patient record (age, sex),
  3. values stated in the consultation (resting systolic BP).
Everything else stays unknown; the model is built to cope with that (see ml/heart_risk).
"""

import asyncio
import re
import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.ml.heart_risk import predict
from app.ml.heart_risk.spec import DISEASE_ID, FEATURES
from app.models.consultation import Consultation
from app.models.enums import ConsultationStatus
from app.models.risk import RiskAssessment
from app.repositories.ai_entity_repository import AiEntityRepository
from app.repositories.risk_assessment_repository import RiskAssessmentRepository
from app.schemas.consultation_schema import PatientContextOut
from app.schemas.risk_schema import (
    RiskAssessmentOut,
    RiskChoiceOut,
    RiskContributionOut,
    RiskFeatureOut,
    RiskModelInfoOut,
    RiskPrefillOut,
    RiskStateOut,
)
from app.services.audit_service import record_audit_event


class RiskInputInvalidError(AppError):
    status_code = 422
    error_code = "RISK_INPUT_INVALID"


class RiskLockedError(AppError):
    status_code = 409
    error_code = "RISK_LOCKED"


class RiskModelUnavailableError(AppError):
    status_code = 503
    error_code = "RISK_MODEL_UNAVAILABLE"


def _systolic(blood_pressure: str | None) -> float | None:
    match = re.match(r"^\s*(\d{2,3})\s*/\s*\d{2,3}\s*$", blood_pressure or "")
    return float(match.group(1)) if match else None


async def _prefill(
    db: AsyncSession, consultation: Consultation, patient: PatientContextOut
) -> tuple[dict[str, RiskPrefillOut], dict[str, str]]:
    prefill: dict[str, RiskPrefillOut] = {"age": RiskPrefillOut(value=float(patient.age), source="patient_record")}
    sex = {"male": 1.0, "female": 0.0}.get(patient.gender.lower())
    if sex is not None:
        prefill["sex"] = RiskPrefillOut(value=sex, source="patient_record")

    hints: dict[str, str] = {}
    entities = await AiEntityRepository(db).get_by_consultation_id(consultation.id)
    if entities is not None:
        systolic = _systolic((entities.vitals or {}).get("blood_pressure"))
        if systolic is not None:
            prefill["trestbps"] = RiskPrefillOut(value=systolic, source="consultation")
        if any("chest pain" in str(s.get("text", "")).lower() and not s.get("negated") for s in entities.symptoms):
            hints["cp"] = "Chest pain was mentioned in the conversation. Choose its type."
    return prefill, hints


def _to_out(row: RiskAssessment) -> RiskAssessmentOut:
    result: dict[str, Any] = row.result
    return RiskAssessmentOut(
        id=row.id,
        disease=row.disease,
        model_version=row.model_version,
        inputs=row.inputs,
        input_sources=row.input_sources,
        probability=float(row.probability),
        band=row.band,
        inputs_used=result["inputs_used"],
        inputs_total=result["inputs_total"],
        contributions=[RiskContributionOut(**c) for c in result["contributions"]],
        reliability=result["reliability"],
        band_evidence=result["band_evidence"],
        warnings=result["warnings"],
        created_at=row.created_at,
    )


def _model_info() -> RiskModelInfoOut:
    try:
        card = predict.model_card()
    except predict.ModelIntegrityError as exc:
        raise RiskModelUnavailableError(str(exc)) from exc
    rf = card["cross_validation"]["results"]["rf_masked"]
    return RiskModelInfoOut(
        name=card["model"],
        trained_at=card["trained_at"],
        data_name=card["data"]["name"],
        data_rows=card["data"]["rows"],
        cv_roc_auc_all_inputs=rf["all_inputs"]["roc_auc"]["mean"],
        cv_roc_auc_half_missing=rf["random_50pct_missing"]["roc_auc"]["mean"],
        cv_roc_auc_basic_only=rf["age_sex_bp_only"]["roc_auc"]["mean"],
        limitations=card["limitations"],
    )


async def get_state(db: AsyncSession, *, consultation: Consultation, patient: PatientContextOut) -> RiskStateOut:
    repo = RiskAssessmentRepository(db)
    history = await repo.list_for_consultation(consultation.id, hospital_id=consultation.hospital_id)
    prefill, hints = await _prefill(db, consultation, patient)
    return RiskStateOut(
        disease=DISEASE_ID,
        title="Heart disease risk (research prototype)",
        features=[
            RiskFeatureOut(
                key=f.key,
                label=f.label,
                unit=f.unit,
                kind=f.kind,
                minimum=f.minimum,
                maximum=f.maximum,
                choices=[RiskChoiceOut(code=c, label=lbl) for c, lbl in f.choices],
                help=f.help,
            )
            for f in FEATURES
        ],
        prefill=prefill,
        hints=hints,
        latest=_to_out(history[0]) if history else None,
        history_count=len(history),
        read_only=consultation.status == ConsultationStatus.approved,
        model=_model_info(),
    )


async def run_assessment(
    db: AsyncSession,
    *,
    consultation: Consultation,
    patient: PatientContextOut,
    typed_inputs: dict[str, float | None],
    user_id: uuid.UUID,
) -> RiskAssessmentOut:
    if consultation.status == ConsultationStatus.approved:
        raise RiskLockedError("This consultation is approved; its risk assessment can no longer change.")

    prefill, _ = await _prefill(db, consultation, patient)
    merged: dict[str, float] = {}
    sources: dict[str, str] = {}
    for key, item in prefill.items():
        merged[key], sources[key] = item.value, item.source
    for key, value in typed_inputs.items():
        if value is None:
            # Explicitly cleared by the doctor: treat as unknown, even if auto-filled.
            merged.pop(key, None)
            sources.pop(key, None)
        else:
            merged[key], sources[key] = value, "doctor_entered"

    try:
        # CPU-bound (a few ms); keep it off the event loop.
        result = await asyncio.to_thread(predict.assess, dict(merged))
    except predict.RiskInputError as exc:
        raise RiskInputInvalidError(str(exc)) from exc
    except predict.ModelIntegrityError as exc:
        raise RiskModelUnavailableError(str(exc)) from exc

    row = RiskAssessment(
        consultation_id=consultation.id,
        hospital_id=consultation.hospital_id,
        patient_id=consultation.patient_id,
        disease=DISEASE_ID,
        model_version=result.model_version,
        inputs=merged,
        input_sources=sources,
        probability=result.probability,
        band=result.band,
        result={
            "inputs_used": result.inputs_used,
            "inputs_total": result.inputs_total,
            "contributions": [c.__dict__ for c in result.contributions],
            "reliability": result.reliability,
            "band_evidence": result.band_evidence,
            "warnings": result.warnings,
        },
        created_by=user_id,
    )
    await RiskAssessmentRepository(db).create(row)
    await record_audit_event(
        db,
        action="risk_assessment_run",
        user_id=user_id,
        hospital_id=consultation.hospital_id,
        entity_type="consultation",
        entity_id=consultation.id,
        metadata={"disease": DISEASE_ID, "band": result.band, "inputs_used": result.inputs_used},
    )
    await db.refresh(row)
    return _to_out(row)
