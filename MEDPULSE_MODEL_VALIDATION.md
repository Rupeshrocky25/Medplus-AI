# MEDPULSE AI — Model Validation Record

Audit snapshot: 2026-11-29. All metrics below were recomputed locally from the bundled dataset by `buildPredictiveSuite()`. These are synthetic-data benchmark results, not clinical validation or evidence of real-world predictive utility.

## Evaluation design

- Quarterly operational targets: chronological cutoff, training through **2023 Q2**, held-out test **2023 Q3–2024 Q4**. Each test observation is a known system at a later quarter; this evaluates future-time prediction for represented systems, not generalization to unseen countries or regions.
- Workforce targets: annual Q4 only, train **2019–2022**, test **2023–2024**. The classifier's P75 thresholds are computed on training years only.
- Quarterly features use prior target values and causal lags. Forecast uncertainty bands are derived from held-out aggregate RMSE and widen with horizon; they are approximate bands, not calibrated probabilistic intervals.
- Model comparisons use the same held-out observations within each target. Regression candidates are Ridge, last-observation persistence, and seasonal-naive (t−4). Classifier is logistic vs. prior-year persistence. No tree ensemble is currently implemented; adding one without nested chronological tuning would risk turning the small synthetic sample into a misleading complexity contest.

## Results

| Target | Model test MAE | Persistence MAE | Seasonal-naive MAE | Test RMSE | Test R² | Governance |
|---|---:|---:|---:|---:|---:|---|
| ICU occupancy | 3.022 pp | 3.438 pp | 3.841 pp | 3.864 pp | 0.694 | Ridge candidate; 12.1% MAE improvement vs persistence. |
| ED 4-hour performance | 2.605 pp | 2.749 pp | 4.133 pp | 3.300 pp | 0.838 | Ridge candidate; 5.2% improvement. |
| Elective wait | 1.055 weeks | 1.107 weeks | 1.580 weeks | 1.355 weeks | 0.848 | Ridge candidate; 4.7% improvement. |
| Workforce vacancy | 2.522 pp | 2.329 pp | — | 2.947 pp | −0.073 | Persistence preferred; Ridge is 8.3% worse by MAE. |

Burnout dual-stress classifier (train-derived P75 for vacancy and burnout): logistic F1 **0.370** vs persistence **0.390**, accuracy **0.759** vs **0.778**, precision **0.238**, recall **0.833**, ROC-AUC **0.878**. The 2023–2024 holdout confusion counts are TP 30, FP 96, TN 292, FN 6. The model ranks risk reasonably on this synthetic holdout but its fixed-threshold alert has many false positives, so persistence remains preferred for binary alerts.

## Workforce underperformance investigation

The vacancy model's train MAE is 1.645 pp and test MAE is 2.522 pp, with negative test R². Only four annual training target years (2019–2022) precede a two-year holdout, and annual workforce indicators are highly persistent. The more flexible lagged feature model appears less robust to the 2023–2024 temporal shift than carrying forward the previous year's value. This is an inference from the split, feature design, and metric gap; the synthetic panel cannot establish the real-world cause of that shift.

For burnout alerts, high recall comes with 96 false positives for 30 true positives at the chosen 0.5 threshold. Do not present the ROC-AUC alone as a claim of useful alerts. A future model-selection pass should tune thresholds using a separate chronological validation period, report calibration and PR-AUC, and use grouped/time-aware uncertainty estimates.

## Remaining validation gaps

- No random-forest or gradient-boosted benchmark.
- No leave-country-out or leave-region-out evaluation; test systems are represented in training periods.
- Only two annual holdout years; metrics are sensitive to the synthetic period.
- No external or prospective validation. The models must not be used for clinical decisions or real staffing guarantees.
