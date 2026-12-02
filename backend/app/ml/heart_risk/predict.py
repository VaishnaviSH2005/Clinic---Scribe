"""Inference for the heart-disease Random Forest.

Design rules (see model_card.json for the evidence):
  * Every input is optional. Missing values are routed natively by the forest, which was
    trained with random feature masking. The result says how complete the input was and what
    accuracy to expect at that completeness, taken from the model's own cross-validation.
  * The artifact is verified against the SHA-256 in the model card before it is loaded.
  * Output is decision support only: a probability band with the factors that moved it.
"""

import hashlib
import json
import math
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from app.ml.heart_risk.spec import (
    BAND_HIGH_MIN,
    BAND_LOW_MAX,
    FEATURE_BY_KEY,
    FEATURE_KEYS,
)

ARTIFACT_DIR = Path(__file__).parent / "artifacts"
MIN_INPUTS = 2


class RiskInputError(ValueError):
    """Raised for unusable inputs (maps to HTTP 422)."""


class ModelIntegrityError(RuntimeError):
    """Raised if the model file does not match its model card."""


@dataclass
class Contribution:
    key: str
    label: str
    value: float
    effect: float  # change in probability caused by this input (positive = raises risk)


@dataclass
class RiskResult:
    probability: float
    band: str
    inputs_used: int
    inputs_total: int
    contributions: list[Contribution]
    reliability: dict[str, Any]
    band_evidence: dict[str, Any]
    warnings: list[str] = field(default_factory=list)
    model_version: str = ""


@lru_cache(maxsize=1)
def load_model() -> tuple[Any, dict[str, Any]]:
    card_path = ARTIFACT_DIR / "model_card.json"
    model_path = ARTIFACT_DIR / "heart_rf.joblib"
    if not card_path.exists() or not model_path.exists():
        raise ModelIntegrityError("Heart-risk model files are missing. Run ml/heart_risk/train.py.")
    card = json.loads(card_path.read_text(encoding="utf-8"))
    if hashlib.sha256(model_path.read_bytes()).hexdigest() != card["model_sha256"]:
        raise ModelIntegrityError("Heart-risk model file does not match its model card.")
    return joblib.load(model_path), card


def model_card() -> dict[str, Any]:
    return load_model()[1]


def band_for(probability: float) -> str:
    if probability < BAND_LOW_MAX:
        return "low"
    return "high" if probability >= BAND_HIGH_MIN else "moderate"


def clean_inputs(raw: dict[str, Any]) -> dict[str, float]:
    """Validates provided inputs; drops empty ones. Raises RiskInputError on bad values."""
    cleaned: dict[str, float] = {}
    for key, value in raw.items():
        if value is None or value == "":
            continue
        spec = FEATURE_BY_KEY.get(key)
        if spec is None:
            raise RiskInputError(f"Unknown input '{key}'.")
        try:
            number = float(value)
        except (TypeError, ValueError) as exc:
            raise RiskInputError(f"{spec.label} must be a number.") from exc
        if not math.isfinite(number):
            raise RiskInputError(f"{spec.label} must be a finite number.")
        if spec.kind == "choice":
            if int(number) != number or int(number) not in {code for code, _ in spec.choices}:
                raise RiskInputError(f"{spec.label} has an invalid option.")
        elif (spec.minimum is not None and number < spec.minimum) or (
            spec.maximum is not None and number > spec.maximum
        ):
            raise RiskInputError(f"{spec.label} must be between {spec.minimum:g} and {spec.maximum:g}.")
        cleaned[key] = number
    return cleaned


def _vector(values: dict[str, float]) -> np.ndarray:
    return np.array([[values.get(key, np.nan) for key in FEATURE_KEYS]], dtype=float)


def _reliability(card: dict[str, Any], provided: dict[str, float]) -> dict[str, Any]:
    """Expected discrimination at this level of completeness, from the model's own CV."""
    n = len(provided)
    results = card["cross_validation"]["results"]["rf_masked"]
    if n >= 8:
        scenario, tier = "all_inputs", "good"
    elif n >= 5:
        scenario, tier = "random_50pct_missing", "moderate"
    elif "cp" in provided:
        scenario, tier = "age_sex_bp_chest_pain", "moderate"
    else:
        scenario, tier = "age_sex_bp_only", "limited"
    auc = results[scenario]["roc_auc"]
    return {
        "tier": tier,
        "scenario": scenario,
        "cv_roc_auc": auc["mean"],
        "cv_roc_auc_sd": auc["sd"],
    }


def assess(raw_inputs: dict[str, Any]) -> RiskResult:
    model, card = load_model()
    provided = clean_inputs(raw_inputs)
    if len(provided) < MIN_INPUTS:
        raise RiskInputError(f"Provide at least {MIN_INPUTS} inputs to estimate risk.")

    probability = float(model.predict_proba(_vector(provided))[0, 1])

    contributions = []
    for key, value in provided.items():
        without = {k: v for k, v in provided.items() if k != key}
        effect = probability - float(model.predict_proba(_vector(without))[0, 1])
        contributions.append(
            Contribution(key=key, label=FEATURE_BY_KEY[key].label, value=value, effect=round(effect, 4))
        )
    contributions.sort(key=lambda c: abs(c.effect), reverse=True)

    warnings = []
    reliability = _reliability(card, provided)
    if reliability["tier"] == "limited":
        warnings.append(
            "Only basic inputs were available, so this estimate is weak. Add chest-pain type, "
            "cholesterol, ECG or stress-test values to improve it."
        )
    evidence = card["band_calibration_out_of_fold"][reliability["scenario"]][band_for(probability)]
    age = provided.get("age")
    if age is not None and not 28 <= age <= 77:
        warnings.append("Age is outside the 28-77 range the model was trained on, so reliability is reduced.")
        # The cross-validated accuracy only applies inside the training range.
        reliability["tier"] = {"good": "moderate", "moderate": "limited"}.get(reliability["tier"], "limited")
        reliability["extrapolating"] = True

    return RiskResult(
        probability=round(probability, 4),
        band=band_for(probability),
        inputs_used=len(provided),
        inputs_total=len(FEATURE_KEYS),
        contributions=contributions,
        reliability=reliability,
        # What actually happened to validation patients with this band at this completeness.
        band_evidence={"n": evidence["n"], "observed_disease_rate": evidence["observed_disease_rate"]},
        warnings=warnings,
        model_version=card["model_sha256"][:12],
    )
