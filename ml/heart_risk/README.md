# Heart-disease risk model

Random Forest used by the **Heart disease risk (research prototype)** card on a consultation's Results page.

| | |
|---|---|
| Data | UCI Heart Disease (Cleveland, Hungary, Switzerland, VA Long Beach), 920 patients, CC BY 4.0 |
| Target | any angiographic heart disease |
| Inputs | age, sex, chest-pain type, resting systolic BP, cholesterol, fasting sugar, resting ECG, max heart rate, exercise angina, ST depression. **All optional.** |
| Missing data | trained with random feature masking; scikit-learn's Random Forest routes missing values natively |
| Output | probability, risk band, validation evidence for that band, per-input contribution |

## Retrain

```bash
python ml/heart_risk/download_data.py --out <empty-folder>
backend/.venv/Scripts/python.exe -I ml/heart_risk/train.py --data-dir <empty-folder>
```

Writes `backend/app/ml/heart_risk/artifacts/heart_rf.joblib` and `model_card.json` (metrics, data source,
limitations, file SHA-256). The API refuses to load a model whose hash does not match its card.
`backend/app/tests/test_heart_risk_model.py` fails if a retrain regresses the quality gates.

## Honest limits
Research prototype, ~920 patients mostly from the 1980s, not validated for this hospital's population.
Decision support only; never a diagnosis. A plain logistic regression scores about the same (AUC 0.87), so the
forest is not more accurate here; its advantage is native handling of missing inputs.
