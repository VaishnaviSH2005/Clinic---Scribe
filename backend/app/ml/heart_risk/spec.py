"""Single source of truth for the heart-risk model's inputs.

Shared by training (`ml/heart_risk/train.py`) and inference (`predict.py`) so the two can
never drift apart. Every input is OPTIONAL at inference time: the model is trained with
random feature masking, so a missing value lowers confidence instead of blocking a result.

Only features a doctor can plausibly supply during a consultation are used. The UCI columns
`slope`, `ca` and `thal` (specialist test results, 50-60 % missing) are deliberately excluded.
"""

from dataclasses import dataclass

DISEASE_ID = "heart_disease"


@dataclass(frozen=True)
class FeatureSpec:
    key: str
    label: str
    unit: str | None
    kind: str  # "number" | "choice"
    minimum: float | None = None
    maximum: float | None = None
    # (code, label) pairs for "choice" features
    choices: tuple[tuple[int, str], ...] = ()
    help: str = ""


FEATURES: tuple[FeatureSpec, ...] = (
    FeatureSpec("age", "Age", "years", "number", 18, 110, help="From the patient record."),
    FeatureSpec(
        "sex",
        "Sex",
        None,
        "choice",
        choices=((1, "Male"), (0, "Female")),
        help="From the patient record (the training data is binary).",
    ),
    FeatureSpec(
        "cp",
        "Chest pain type",
        None,
        "choice",
        choices=(
            (1, "Typical angina"),
            (2, "Atypical angina"),
            (3, "Non-anginal pain"),
            (4, "Asymptomatic"),
        ),
        help="Clinician's classification of the chest pain.",
    ),
    FeatureSpec("trestbps", "Resting systolic BP", "mmHg", "number", 70, 260, help="Resting blood pressure."),
    FeatureSpec("chol", "Serum cholesterol", "mg/dL", "number", 70, 700, help="From a lipid report."),
    FeatureSpec(
        "fbs",
        "Fasting blood sugar > 120 mg/dL",
        None,
        "choice",
        choices=((1, "Yes"), (0, "No")),
        help="From a blood-sugar report.",
    ),
    FeatureSpec(
        "restecg",
        "Resting ECG",
        None,
        "choice",
        choices=((0, "Normal"), (1, "ST-T wave abnormality"), (2, "Left ventricular hypertrophy")),
        help="From an ECG report.",
    ),
    FeatureSpec("thalach", "Maximum heart rate achieved", "bpm", "number", 50, 230, help="From a stress test."),
    FeatureSpec(
        "exang",
        "Exercise-induced angina",
        None,
        "choice",
        choices=((1, "Yes"), (0, "No")),
        help="Chest pain brought on by exertion.",
    ),
    FeatureSpec("oldpeak", "ST depression on exercise", "mm", "number", 0, 8, help="From a stress ECG."),
)

FEATURE_KEYS: tuple[str, ...] = tuple(f.key for f in FEATURES)
FEATURE_BY_KEY: dict[str, FeatureSpec] = {f.key: f for f in FEATURES}

# Inputs that are normally filled automatically from the consultation / patient record.
AUTO_FILL_KEYS: tuple[str, ...] = ("age", "sex", "trestbps")

# Risk bands applied to the model's probability (checked against out-of-fold calibration).
BAND_LOW_MAX = 0.35
BAND_HIGH_MIN = 0.65
