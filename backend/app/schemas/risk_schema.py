"""Heart-risk assessment schemas."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class RiskChoiceOut(BaseModel):
    code: int
    label: str


class RiskFeatureOut(BaseModel):
    key: str
    label: str
    unit: str | None
    kind: str
    minimum: float | None
    maximum: float | None
    choices: list[RiskChoiceOut]
    help: str


class RiskPrefillOut(BaseModel):
    value: float
    source: str  # "patient_record" | "consultation"


class RiskContributionOut(BaseModel):
    key: str
    label: str
    value: float
    effect: float


class RiskAssessmentOut(BaseModel):
    id: uuid.UUID
    disease: str
    model_version: str
    inputs: dict[str, float]
    input_sources: dict[str, str]
    probability: float
    band: str
    inputs_used: int
    inputs_total: int
    contributions: list[RiskContributionOut]
    reliability: dict[str, Any]
    band_evidence: dict[str, Any]
    warnings: list[str]
    created_at: datetime


class RiskModelInfoOut(BaseModel):
    name: str
    trained_at: str
    data_name: str
    data_rows: int
    cv_roc_auc_all_inputs: float
    cv_roc_auc_half_missing: float
    cv_roc_auc_basic_only: float
    limitations: list[str]


class RiskStateOut(BaseModel):
    disease: str
    title: str
    features: list[RiskFeatureOut]
    prefill: dict[str, RiskPrefillOut]
    hints: dict[str, str]
    latest: RiskAssessmentOut | None
    history_count: int
    read_only: bool
    model: RiskModelInfoOut


class RiskRunRequest(BaseModel):
    """Doctor-entered inputs. Omit or null a field to leave it unknown."""

    inputs: dict[str, float | None] = Field(default_factory=dict)
