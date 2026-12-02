"""Trains and validates the heart-disease Random Forest used by CliniScribe's risk card.

    python train.py --data-dir <folder from download_data.py>

What it does
  1. Loads the 4 UCI sites (920 patients), cleans impossible zeros, target = any heart disease.
  2. Trains a Random Forest with RANDOM FEATURE MASKING, so predictions still work when some
     inputs are missing (the common case in a real consultation).
  3. Validates honestly: repeated stratified CV under several missing-data scenarios,
     compared with an unmasked RF and a logistic-regression baseline; plus a
     "train on three hospitals, test on the fourth" check.
  4. Writes the model + a model card (metrics, data source, limits) next to the API code.
"""

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import RepeatedStratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from app.ml.heart_risk.spec import (  # noqa: E402
    BAND_HIGH_MIN,
    BAND_LOW_MAX,
    DISEASE_ID,
    FEATURE_KEYS,
)

ARTIFACT_DIR = ROOT / "backend" / "app" / "ml" / "heart_risk" / "artifacts"
SEED = 42
COLUMNS = [
    "age", "sex", "cp", "trestbps", "chol", "fbs", "restecg",
    "thalach", "exang", "oldpeak", "slope", "ca", "thal", "num",
]  # fmt: skip
SITES = {
    "Cleveland (USA)": "processed.cleveland.data",
    "Hungary": "processed.hungarian.data",
    "Switzerland": "processed.switzerland.data",
    "VA Long Beach (USA)": "processed.va.data",
}
AUGMENT_COPIES = 4  # masked copies per training row (on top of the original)


def load(data_dir: Path) -> tuple[pd.DataFrame, np.ndarray, np.ndarray]:
    frames = []
    for site, filename in SITES.items():
        df = pd.read_csv(data_dir / filename, header=None, names=COLUMNS, na_values="?")
        df["site"] = site
        frames.append(df)
    data = pd.concat(frames, ignore_index=True)
    # 0 is not a real value for these; the source uses it to mean "not recorded".
    for column in ("chol", "trestbps"):
        data.loc[data[column] == 0, column] = np.nan
    y = (data["num"] > 0).astype(int).to_numpy()
    X = data[list(FEATURE_KEYS)].astype(float).to_numpy()
    return data, X, y


def random_mask(X: np.ndarray, rng: np.random.Generator, max_rate: float = 0.7) -> np.ndarray:
    """Blank out a random share (0..max_rate, different per row) of each row's features."""
    rates = rng.uniform(0, max_rate, size=(X.shape[0], 1))
    masked = X.copy()
    masked[rng.random(X.shape) < rates] = np.nan
    return masked


def augment(X: np.ndarray, y: np.ndarray, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    parts = [X] + [random_mask(X, rng) for _ in range(AUGMENT_COPIES)]
    return np.vstack(parts), np.tile(y, AUGMENT_COPIES + 1)


def forest() -> RandomForestClassifier:
    return RandomForestClassifier(
        n_estimators=300, min_samples_leaf=3, max_features="sqrt", n_jobs=-1, random_state=SEED
    )


def keep_only(keys: tuple[str, ...]):
    idx = [FEATURE_KEYS.index(k) for k in keys]

    def apply(X: np.ndarray, rng: np.random.Generator) -> np.ndarray:
        out = np.full_like(X, np.nan)
        out[:, idx] = X[:, idx]
        return out

    return apply


SCENARIOS = {
    "all_inputs": lambda X, rng: X,
    "age_sex_bp_only": keep_only(("age", "sex", "trestbps")),
    "age_sex_bp_chest_pain": keep_only(("age", "sex", "trestbps", "cp")),
    "random_30pct_missing": lambda X, rng: _fixed_rate(X, rng, 0.3),
    "random_50pct_missing": lambda X, rng: _fixed_rate(X, rng, 0.5),
}


def _fixed_rate(X: np.ndarray, rng: np.random.Generator, rate: float) -> np.ndarray:
    masked = X.copy()
    masked[rng.random(X.shape) < rate] = np.nan
    return masked


def metrics(y_true: np.ndarray, p: np.ndarray) -> dict[str, float]:
    pred = p >= 0.5
    pos, neg = y_true == 1, y_true == 0
    return {
        "roc_auc": roc_auc_score(y_true, p),
        "pr_auc": average_precision_score(y_true, p),
        "brier": brier_score_loss(y_true, p),
        "accuracy": float((pred == pos).mean()),
        "sensitivity": float(pred[pos].mean()),
        "specificity": float((~pred[neg]).mean()),
    }


def summarise(rows: list[dict[str, float]]) -> dict[str, dict[str, float]]:
    return {
        key: {
            "mean": round(float(np.mean([r[key] for r in rows])), 4),
            "sd": round(float(np.std([r[key] for r in rows])), 4),
        }
        for key in rows[0]
    }


def baseline_lr() -> object:
    return make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(max_iter=2000))


def band_of(p: float) -> str:
    return "low" if p < BAND_LOW_MAX else "high" if p >= BAND_HIGH_MIN else "moderate"


def cross_validate(X: np.ndarray, y: np.ndarray) -> tuple[dict, dict]:
    rng = np.random.default_rng(SEED)
    cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=3, random_state=SEED)
    models = {"rf_masked": [], "rf_plain": [], "logreg_baseline": []}
    per = {m: {s: [] for s in SCENARIOS} for m in models}
    oof = {s: {"p": [], "y": []} for s in SCENARIOS}

    for train, test in cv.split(X, y):
        Xa, ya = augment(X[train], y[train], rng)
        fitted = {
            "rf_masked": forest().fit(Xa, ya),
            "rf_plain": forest().fit(X[train], y[train]),
            "logreg_baseline": baseline_lr().fit(X[train], y[train]),
        }
        for name, Xs in ((s, f(X[test], rng)) for s, f in SCENARIOS.items()):
            for model_name, model in fitted.items():
                p = model.predict_proba(Xs)[:, 1]
                per[model_name][name].append(metrics(y[test], p))
                if model_name == "rf_masked" and name in oof:
                    oof[name]["p"].extend(p.tolist())
                    oof[name]["y"].extend(y[test].tolist())

    summary = {m: {s: summarise(rows) for s, rows in sc.items()} for m, sc in per.items()}
    bands = {}
    for scenario, d in oof.items():
        p, yy = np.array(d["p"]), np.array(d["y"])
        bands[scenario] = {
            b: {
                "n": int((np.array([band_of(v) for v in p]) == b).sum()),
                "observed_disease_rate": round(float(yy[np.array([band_of(v) for v in p]) == b].mean()), 3)
                if (np.array([band_of(v) for v in p]) == b).any()
                else None,
            }
            for b in ("low", "moderate", "high")
        }
    return summary, bands


def leave_one_site_out(data: pd.DataFrame, X: np.ndarray, y: np.ndarray) -> dict:
    rng = np.random.default_rng(SEED)
    out = {}
    for site in SITES:
        test = (data["site"] == site).to_numpy()
        if len(set(y[test])) < 2:
            out[site] = {"n": int(test.sum()), "roc_auc": None, "note": "only one outcome class"}
            continue
        Xa, ya = augment(X[~test], y[~test], rng)
        p = forest().fit(Xa, ya).predict_proba(X[test])[:, 1]
        out[site] = {"n": int(test.sum()), "roc_auc": round(float(roc_auc_score(y[test], p)), 4)}
    return out


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", required=True, type=Path)
    args = parser.parse_args()

    data, X, y = load(args.data_dir)
    print(f"rows={len(y)} disease={int(y.sum())} ({y.mean():.1%})")
    print(
        "missing share per feature:",
        {k: round(float(np.isnan(X[:, i]).mean()), 2) for i, k in enumerate(FEATURE_KEYS)},
    )

    cv_summary, band_table = cross_validate(X, y)
    loso = leave_one_site_out(data, X, y)

    rng = np.random.default_rng(SEED)
    Xa, ya = augment(X, y, rng)
    final = forest().fit(Xa, ya)

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    model_path = ARTIFACT_DIR / "heart_rf.joblib"
    joblib.dump(final, model_path, compress=3)

    card = {
        "disease": DISEASE_ID,
        "model": "RandomForestClassifier (300 trees, min_samples_leaf=3) with random feature masking",
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "library_versions": {"scikit-learn": sklearn.__version__, "numpy": np.__version__},
        "model_sha256": hashlib.sha256(model_path.read_bytes()).hexdigest(),
        "data": {
            "name": "UCI Heart Disease (Cleveland, Hungary, Switzerland, VA Long Beach)",
            "url": "https://archive.ics.uci.edu/dataset/45/heart+disease",
            "licence": "CC BY 4.0",
            "citation": (
                "Janosi A., Steinbrunn W., Pfisterer M., Detrano R. (1988). "
                "Heart Disease. UCI Machine Learning Repository."
            ),
            "rows": int(len(y)),
            "positive_rows": int(y.sum()),
            "target": "any angiographic heart disease (original label num > 0)",
            "missing_share": {k: round(float(np.isnan(X[:, i]).mean()), 3) for i, k in enumerate(FEATURE_KEYS)},
            "excluded_columns": ["slope", "ca", "thal"],
        },
        "features": list(FEATURE_KEYS),
        "missing_value_strategy": (
            f"Training rows are duplicated {AUGMENT_COPIES}x with random features blanked "
            "(0-70 % per row); scikit-learn's Random Forest routes missing values natively."
        ),
        "bands": {"low_below": BAND_LOW_MAX, "high_from": BAND_HIGH_MIN},
        "cross_validation": {"scheme": "5-fold stratified x 3 repeats", "results": cv_summary},
        "band_calibration_out_of_fold": band_table,
        "leave_one_site_out_roc_auc": loso,
        "feature_importance": {
            k: round(float(v), 4) for k, v in zip(FEATURE_KEYS, final.feature_importances_, strict=True)
        },
        "limitations": [
            "Trained on ~920 patients from four hospitals, collected mostly in the 1980s.",
            "Not validated for CliniScribe's patient population; probabilities are not calibrated risk.",
            "Research prototype for decision support; never a diagnosis or a substitute for clinical judgement.",
            "Switzerland and VA sites contain mostly positive cases, which affects how the data generalises.",
        ],
    }
    (ARTIFACT_DIR / "model_card.json").write_text(json.dumps(card, indent=2), encoding="utf-8")

    for model_name in ("rf_masked", "rf_plain", "logreg_baseline"):
        print(f"\n{model_name}")
        for scenario in SCENARIOS:
            m = cv_summary[model_name][scenario]
            print(
                
                    f"  {scenario:24s} AUC {m['roc_auc']['mean']:.3f}+-{m['roc_auc']['sd']:.3f}  "
                    f"sens {m['sensitivity']['mean']:.2f}  spec {m['specificity']['mean']:.2f}  "
                    f"brier {m['brier']['mean']:.3f}"
                
            )
    print("\nleave-one-site-out AUC:", loso)
    print("bands (out-of-fold):", json.dumps(band_table))
    print("saved:", model_path)


if __name__ == "__main__":
    main()
