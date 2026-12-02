"""Heart-risk model: integrity, input validation, behaviour under missing data, quality gates."""

import json
import shutil

import pytest

from app.ml.heart_risk import predict
from app.ml.heart_risk.spec import FEATURE_KEYS
from app.services.risk_service import _systolic

HIGH_RISK = dict(age=63, sex=1, cp=4, trestbps=160, chol=286, fbs=0, restecg=2, thalach=108, exang=1, oldpeak=2.6)
LOW_RISK = dict(age=41, sex=0, cp=3, trestbps=110, chol=190, fbs=0, restecg=0, thalach=170, exang=0, oldpeak=0)


@pytest.fixture(autouse=True)
def _fresh_cache():
    predict.load_model.cache_clear()
    yield
    predict.load_model.cache_clear()


class TestIntegrity:
    def test_model_matches_its_card(self):
        model, card = predict.load_model()
        assert card["features"] == list(FEATURE_KEYS)
        assert model.n_features_in_ == len(FEATURE_KEYS)

    def test_tampered_model_is_refused(self, tmp_path, monkeypatch):
        shutil.copytree(predict.ARTIFACT_DIR, tmp_path / "a")
        card_path = tmp_path / "a" / "model_card.json"
        card = json.loads(card_path.read_text(encoding="utf-8"))
        card["model_sha256"] = "0" * 64
        card_path.write_text(json.dumps(card), encoding="utf-8")
        monkeypatch.setattr(predict, "ARTIFACT_DIR", tmp_path / "a")
        with pytest.raises(predict.ModelIntegrityError):
            predict.load_model()

    def test_quality_gates_from_the_model_card(self):
        # Guards against shipping a worse or unmasked model after a retrain.
        rf = predict.model_card()["cross_validation"]["results"]["rf_masked"]
        assert rf["all_inputs"]["roc_auc"]["mean"] >= 0.80
        assert rf["random_50pct_missing"]["roc_auc"]["mean"] >= 0.75
        # With only age/sex/BP the model must not collapse into predicting "disease" for everyone.
        assert rf["age_sex_bp_only"]["specificity"]["mean"] >= 0.30


class TestInputValidation:
    @pytest.mark.parametrize(
        "bad",
        [{"cp": 9}, {"sex": 2}, {"age": 5}, {"trestbps": 900}, {"chol": "abc"}, {"zzz": 1}, {"age": float("nan")}],
    )
    def test_rejects_invalid_values(self, bad):
        with pytest.raises(predict.RiskInputError):
            predict.clean_inputs(bad)

    def test_empty_values_are_dropped_not_rejected(self):
        assert predict.clean_inputs({"age": 50, "chol": None, "cp": ""}) == {"age": 50.0}

    def test_needs_at_least_two_inputs(self):
        with pytest.raises(predict.RiskInputError):
            predict.assess({"age": 55})


class TestAssessment:
    def test_high_profile_scores_above_low_profile(self):
        high, low = predict.assess(HIGH_RISK), predict.assess(LOW_RISK)
        assert high.probability > low.probability
        assert (high.band, low.band) == ("high", "low")

    def test_still_predicts_when_most_inputs_are_missing(self):
        result = predict.assess({"age": 55, "sex": 1, "trestbps": 150})
        assert 0.0 <= result.probability <= 1.0
        assert result.inputs_used == 3
        assert result.reliability["tier"] == "limited"
        assert result.warnings  # tells the doctor the estimate is weak

    def test_reliability_improves_with_more_inputs(self):
        few = predict.assess({"age": 55, "sex": 1})
        many = predict.assess(HIGH_RISK)
        assert many.reliability["cv_roc_auc"] > few.reliability["cv_roc_auc"]

    def test_contributions_only_cover_provided_inputs_and_are_sorted(self):
        result = predict.assess(HIGH_RISK)
        assert {c.key for c in result.contributions} == set(HIGH_RISK)
        effects = [abs(c.effect) for c in result.contributions]
        assert effects == sorted(effects, reverse=True)

    def test_band_evidence_comes_from_validation(self):
        evidence = predict.assess(HIGH_RISK).band_evidence
        assert evidence["n"] > 0 and 0.5 < evidence["observed_disease_rate"] <= 1.0

    def test_age_outside_training_range_warns_and_lowers_reliability(self):
        inside = predict.assess(HIGH_RISK)
        outside = predict.assess({**HIGH_RISK, "age": 95})
        assert any("trained on" in w for w in outside.warnings)
        assert inside.reliability["tier"] == "good"
        assert outside.reliability["tier"] == "moderate" and outside.reliability["extrapolating"]

    def test_deterministic(self):
        assert predict.assess(HIGH_RISK).probability == predict.assess(HIGH_RISK).probability


class TestSystolicParsing:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [("150/94", 150.0), (" 120 / 80 ", 120.0), ("abc", None), (None, None), ("12/8", None)],
    )
    def test_parse(self, raw, expected):
        assert _systolic(raw) == expected
