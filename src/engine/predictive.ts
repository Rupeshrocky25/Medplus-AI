import { classifyRecovery } from './analytics.ts';
import { SYNTHETIC_SOURCE_BANNER } from './dataDictionary.ts';
import type {
  ClassifierModelReport,
  ClusterSegment,
  ModelRegistryEntry,
  PerformanceRow,
  PredictiveSuitePayload,
  RegressionModelReport,
  ScopedForecastSeries,
  StarSchemaDataset,
  WorkforceRow,
} from './types.ts';

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function round3(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(3)) : 0;
}

function mean(arr: number[]): number {
  const valid = arr.filter((x) => Number.isFinite(x));
  return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
}

function stdDev(arr: number[], m: number): number {
  const valid = arr.filter((x) => Number.isFinite(x));
  if (valid.length < 2) return 1;
  const v = valid.reduce((acc, x) => acc + (x - m) * (x - m), 0) / valid.length;
  return v > 1e-12 ? Math.sqrt(v) : 1;
}

function percentile(values: number[], p: number): number {
  const sorted = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

// Solve linear system A * w = b via Gaussian elimination with partial pivoting
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }
  return M.map((row) => row[n]);
}

export interface TrainedRidgeModel {
  featureNames: string[];
  means: number[];
  stds: number[];
  intercept: number;
  weights: number[];
  predictRaw: (rawFeatures: number[]) => number;
}

function fitRidgeRegression(
  X: number[][],
  y: number[],
  featureNames: string[],
  lambda = 4.0,
): TrainedRidgeModel {
  const n = X.length;
  const p = featureNames.length;
  if (n === 0 || p === 0) {
    return {
      featureNames,
      means: new Array<number>(p).fill(0),
      stds: new Array<number>(p).fill(1),
      intercept: 0,
      weights: new Array<number>(p).fill(0),
      predictRaw: () => 0,
    };
  }
  const means = Array.from({ length: p }, (_, j) => mean(X.map((r) => r[j])));
  const stds = Array.from({ length: p }, (_, j) => stdDev(X.map((r) => r[j]), means[j]));

  const Z = X.map((row) => row.map((v, j) => (v - means[j]) / stds[j]));
  const yMean = mean(y);
  const yc = y.map((v) => v - yMean);

  const XtX: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty: number[] = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    const zi = Z[i];
    const yi = yc[i];
    for (let a = 0; a < p; a++) {
      Xty[a] += zi[a] * yi;
      for (let b = a; b < p; b++) {
        XtX[a][b] += zi[a] * zi[b];
      }
    }
  }
  for (let a = 0; a < p; a++) {
    XtX[a][a] += lambda;
    for (let b = 0; b < a; b++) {
      XtX[a][b] = XtX[b][a];
    }
  }

  const weights = solveLinearSystem(XtX, Xty);
  return {
    featureNames,
    means,
    stds,
    intercept: yMean,
    weights,
    predictRaw: (raw: number[]) => {
      let pred = yMean;
      for (let j = 0; j < p; j++) {
        pred += ((raw[j] - means[j]) / stds[j]) * weights[j];
      }
      return pred;
    },
  };
}

function evaluateRegression(
  actuals: number[],
  preds: number[],
): { mae: number; rmse: number; r2: number; mapePct: number | null } {
  const n = actuals.length;
  if (n === 0) return { mae: 0, rmse: 0, r2: 0, mapePct: null };
  const yBar = mean(actuals);
  let absErr = 0;
  let sqErr = 0;
  let ssTot = 0;
  let apeSum = 0;
  let apeCount = 0;
  for (let i = 0; i < n; i++) {
    const err = actuals[i] - preds[i];
    absErr += Math.abs(err);
    sqErr += err * err;
    ssTot += (actuals[i] - yBar) ** 2;
    if (actuals[i] > 0.5) {
      apeSum += Math.abs(err / actuals[i]) * 100;
      apeCount++;
    }
  }
  return {
    mae: absErr / n,
    rmse: Math.sqrt(sqErr / n),
    r2: ssTot > 1e-12 ? 1 - sqErr / ssTot : 0,
    mapePct: apeCount === n && n > 0 ? apeSum / n : null,
  };
}

function computeRocAuc(labels: number[], probs: number[]): number {
  const pairs = labels.map((y, i) => ({ y, p: probs[i] })).sort((a, b) => b.p - a.p);
  const pos = labels.filter((y) => y === 1).length;
  const neg = labels.length - pos;
  if (pos === 0 || neg === 0) return 0.5;
  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let auc = 0;
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].y === 1) tp++;
    else fp++;
    if (i === pairs.length - 1 || pairs[i + 1].p !== pairs[i].p) {
      auc += ((fp - prevFp) / neg) * ((tp + prevTp) / (2 * pos));
      prevTp = tp;
      prevFp = fp;
    }
  }
  return auc;
}

export interface PredictiveRuntimeBundle {
  payload: PredictiveSuitePayload;
  icuRidge: TrainedRidgeModel;
  edRidge: TrainedRidgeModel;
  waitRidge: TrainedRidgeModel;
  vacancyRidge: TrainedRidgeModel;
  trainEndDateId: number;
  lastTrainedDate: string;
}

// Scoped by dataset instance so uploading a new dataset version automatically retrains!
const bundleCache = new WeakMap<StarSchemaDataset, PredictiveRuntimeBundle>();

function causalMean(vals: number[], endExclusive: number): number {
  let s = 0;
  let c = 0;
  for (let k = 0; k < endExclusive; k++) {
    if (Number.isFinite(vals[k])) {
      s += vals[k];
      c++;
    }
  }
  return c > 0 ? s / c : 0;
}

function allFinite(arr: number[]): boolean {
  return arr.every((v) => Number.isFinite(v));
}

export function buildPredictiveSuite(dataset: StarSchemaDataset): PredictiveRuntimeBundle {
  const existing = bundleCache.get(dataset);
  if (existing) return existing;

  const lastTrainedDate = new Date().toISOString();
  const sortedDates = [...dataset.dates].sort((a, b) => a.date_id - b.date_id);
  const maxDateId = sortedDates[sortedDates.length - 1]?.date_id ?? 28;
  // Chronological cutoff: hold out the final 6 quarters (2023 Q3 – 2024 Q4 on standard 28-quarter dataset)
  const TRAIN_END_DATE_ID = Math.max(4, maxDateId - 6);
  const trainStartLabel = sortedDates[2]?.year_quarter ?? 't+2';
  const trainEndLabel =
    sortedDates.find((d) => d.date_id === TRAIN_END_DATE_ID)?.year_quarter ?? `date_id ${TRAIN_END_DATE_ID}`;
  const testStartLabel =
    sortedDates.find((d) => d.date_id === TRAIN_END_DATE_ID + 1)?.year_quarter ?? `date_id ${TRAIN_END_DATE_ID + 1}`;
  const testEndLabel = sortedDates[sortedDates.length - 1]?.year_quarter ?? `date_id ${maxDateId}`;

  const perfBySys = new Map<number, PerformanceRow[]>();
  for (const row of dataset.performance) {
    if (!perfBySys.has(row.system_id)) perfBySys.set(row.system_id, []);
    perfBySys.get(row.system_id)!.push(row);
  }
  for (const rows of perfBySys.values()) rows.sort((a, b) => a.date_id - b.date_id);

  interface PanelRow {
    date_id: number;
    system_id: number;
    features: number[];
    target: number;
    lastObsPred: number;
    seasonalPred: number | null;
  }

  const forecastQuarters = ['2025 Q1', '2025 Q2', '2025 Q3', '2025 Q4'];

  const buildQuarterlyModel = (config: {
    modelId: string;
    title: string;
    targetMetric: 'icu_occupancy_pct' | 'ed_4hr_pct' | 'elective_wait_weeks';
    featureNames: string[];
    extractTarget: (r: PerformanceRow) => number;
    extractFeatures: (
      rows: PerformanceRow[],
      i: number,
      targetHist: number[],
    ) => number[];
    clampMin: number;
    clampMax: number;
    nextStatePredict: (
      ridge: TrainedRidgeModel,
      rows: PerformanceRow[],
      horizonIdx: number,
      state: { lag1: number; lag2: number; sumHist: number; countHist: number; lastRow: PerformanceRow },
    ) => number;
    limitations: string[];
  }): { report: RegressionModelReport; ridge: TrainedRidgeModel } => {
    const trainRows: PanelRow[] = [];
    const testRows: PanelRow[] = [];

    for (const [sysId, rows] of perfBySys.entries()) {
      const targetVals = rows.map(config.extractTarget);
      for (let i = 2; i < rows.length; i++) {
        const cur = rows[i];
        const target = config.extractTarget(cur);
        const lastObs = config.extractTarget(rows[i - 1]);
        const seasonal = i >= 4 ? config.extractTarget(rows[i - 4]) : null;
        const feats = config.extractFeatures(rows, i, targetVals);
        if (!Number.isFinite(target) || !Number.isFinite(lastObs) || !allFinite(feats)) continue;
        const item: PanelRow = {
          date_id: cur.date_id,
          system_id: sysId,
          features: feats,
          target,
          lastObsPred: lastObs,
          seasonalPred: seasonal !== null && Number.isFinite(seasonal) ? seasonal : null,
        };
        if (cur.date_id <= TRAIN_END_DATE_ID) trainRows.push(item);
        else testRows.push(item);
      }
    }

    const ridge = fitRidgeRegression(
      trainRows.map((r) => r.features),
      trainRows.map((r) => r.target),
      config.featureNames,
      4.0,
    );

    const trainPreds = trainRows.map((r) => ridge.predictRaw(r.features));
    const testPreds = testRows.map((r) => ridge.predictRaw(r.features));
    const trainEval = evaluateRegression(trainRows.map((r) => r.target), trainPreds);
    const testEval = evaluateRegression(testRows.map((r) => r.target), testPreds);
    const lastObsEval = evaluateRegression(
      testRows.map((r) => r.target),
      testRows.map((r) => r.lastObsPred),
    );
    const seasonalEligible = testRows.filter((r) => r.seasonalPred !== null);
    const seasonalEval = evaluateRegression(
      seasonalEligible.map((r) => r.target),
      seasonalEligible.map((r) => r.seasonalPred!),
    );

    const bestBaselineMae = Math.min(
      lastObsEval.mae,
      seasonalEligible.length > 0 ? seasonalEval.mae : Infinity,
    );
    const beatsBestBaseline = testEval.mae < bestBaselineMae - 1e-6;
    const recommendedPredictor = beatsBestBaseline
      ? `Ridge Regression (Test MAE ${round3(testEval.mae)})`
      : lastObsEval.mae <= (seasonalEligible.length > 0 ? seasonalEval.mae : Infinity)
      ? `Last-Observation Baseline (Test MAE ${round3(lastObsEval.mae)})`
      : `Seasonal-Naive (t-4) Baseline (Test MAE ${round3(seasonalEval.mae)})`;

    const allRows = [
      ...trainRows.map((r, idx) => ({ ...r, pred: trainPreds[idx], split: 'train' as const })),
      ...testRows.map((r, idx) => ({ ...r, pred: testPreds[idx], split: 'test' as const })),
    ];

    const series: RegressionModelReport['series'] = [];
    for (const d of sortedDates) {
      if (d.date_id < 3) continue;
      const qRows = allRows.filter((r) => r.date_id === d.date_id);
      if (qRows.length === 0) continue;
      series.push({
        year_quarter: d.year_quarter,
        split: qRows[0].split,
        actual: round2(mean(qRows.map((r) => r.target))),
        predicted: round2(mean(qRows.map((r) => r.pred))),
        baseline: round2(mean(qRows.map((r) => r.lastObsPred))),
        lower80: null,
        upper80: null,
      });
    }

    const testQuarters = series.filter((s) => s.split === 'test' && s.actual !== null);
    const aggTestRmse = Math.sqrt(
      mean(testQuarters.map((s) => ((s.actual ?? 0) - s.predicted) ** 2)),
    );

    const stateMap = new Map<
      number,
      { lag1: number; lag2: number; sumHist: number; countHist: number; lastRow: PerformanceRow }
    >();
    for (const [sysId, rows] of perfBySys.entries()) {
      const valid = rows.filter((r) => Number.isFinite(config.extractTarget(r)));
      if (valid.length >= 2) {
        const vals = valid.map(config.extractTarget);
        stateMap.set(sysId, {
          lag1: vals[vals.length - 1],
          lag2: vals[vals.length - 2],
          sumHist: vals.reduce((a, b) => a + b, 0),
          countHist: vals.length,
          lastRow: valid[valid.length - 1],
        });
      }
    }

    forecastQuarters.forEach((yq, hIdx) => {
      const preds: number[] = [];
      for (const [sysId, st] of stateMap.entries()) {
        const rawPred = config.nextStatePredict(ridge, perfBySys.get(sysId) ?? [], hIdx, st);
        const clamped = Math.max(config.clampMin, Math.min(config.clampMax, rawPred));
        preds.push(clamped);
        st.lag2 = st.lag1;
        st.lag1 = clamped;
        st.sumHist += clamped;
        st.countHist += 1;
      }
      const mPred = mean(preds);
      const halfBand = 1.2816 * Math.max(0.15, aggTestRmse) * Math.sqrt(hIdx + 1);
      series.push({
        year_quarter: yq,
        split: 'forecast',
        actual: null,
        predicted: round2(mPred),
        baseline: null,
        lower80: round2(Math.max(config.clampMin, mPred - halfBand)),
        upper80: round2(Math.min(config.clampMax, mPred + halfBand)),
      });
    });

    const report: RegressionModelReport = {
      modelId: config.modelId,
      title: config.title,
      targetMetric: config.targetMetric,
      cadence: 'quarterly',
      algorithm: 'L2-Regularized Pooled Panel Ridge Regression (λ = 4.0) with Strictly Causal Lag Features',
      trainPeriod: `${trainStartLabel} – ${trainEndLabel} (date_id 3–${TRAIN_END_DATE_ID})`,
      testPeriod: `${testStartLabel} – ${testEndLabel} (date_id ${TRAIN_END_DATE_ID + 1}–${maxDateId})`,
      trainSamples: trainRows.length,
      testSamples: testRows.length,
      features: config.featureNames,
      featureWeights: config.featureNames.map((f, i) => ({
        feature: f,
        standardizedCoef: round3(ridge.weights[i]),
      })),
      metrics: {
        trainMae: round3(trainEval.mae),
        trainRmse: round3(trainEval.rmse),
        trainR2: round3(trainEval.r2),
        testMae: round3(testEval.mae),
        testRmse: round3(testEval.rmse),
        testR2: round3(testEval.r2),
        testMapePct: testEval.mapePct !== null ? round2(testEval.mapePct) : null,
        baselineName: 'Last-Observation Persistence (ŷ_t = y_{t-1})',
        baselineTestMae: round3(lastObsEval.mae),
        baselineTestRmse: round3(lastObsEval.rmse),
        baselineTestR2: round3(lastObsEval.r2),
        seasonalBaselineName: 'Seasonal-Naive (ŷ_t = y_{t-4})',
        seasonalBaselineTestMae: seasonalEligible.length > 0 ? round3(seasonalEval.mae) : undefined,
        seasonalBaselineTestRmse: seasonalEligible.length > 0 ? round3(seasonalEval.rmse) : undefined,
        maeImprovementPct: round2(
          lastObsEval.mae > 0 ? ((lastObsEval.mae - testEval.mae) / lastObsEval.mae) * 100 : 0,
        ),
        beatsBestBaseline,
        recommendedPredictor,
      },
      series,
      limitations: config.limitations,
    };

    return { report, ridge };
  };

  // 1. ICU Occupancy Model
  const icuBuilt = buildQuarterlyModel({
    modelId: 'icu-pressure-ridge-v2',
    title: 'ICU Occupancy Pressure Forecaster',
    targetMetric: 'icu_occupancy_pct',
    featureNames: [
      'ICU Occupancy (t-1)',
      'ICU Occupancy (t-2)',
      'Respiratory Illness % (t-1)',
      'Beds per 1,000 (t-1)',
      'Avg Length of Stay (t-1)',
      'Causal Expanding Region Mean (≤ t-1)',
    ],
    extractTarget: (r) => r.icu_occupancy_pct,
    extractFeatures: (rows, i, hist) => [
      rows[i - 1].icu_occupancy_pct,
      rows[i - 2].icu_occupancy_pct,
      rows[i - 1].respiratory_illness_pct,
      rows[i - 1].beds_per_1000,
      rows[i - 1].avg_length_of_stay_days,
      causalMean(hist, i),
    ],
    clampMin: 15,
    clampMax: 100,
    nextStatePredict: (ridge, _rows, _h, st) =>
      ridge.predictRaw([
        st.lag1,
        st.lag2,
        st.lastRow.respiratory_illness_pct,
        st.lastRow.beds_per_1000,
        st.lastRow.avg_length_of_stay_days,
        st.sumHist / st.countHist,
      ]),
    limitations: [
      'Forecast is not a certainty or clinical diagnosis; trained on simulated quarterly series.',
      'Exogenous acute shocks (novel pandemics or abrupt policy shifts) cannot be anticipated from lagged history alone.',
      '80% prediction bands derive strictly from out-of-time aggregate test RMSE scaled by √h.',
    ],
  });

  // 2. ED 4-Hour Performance Model
  const edBuilt = buildQuarterlyModel({
    modelId: 'ed-4hr-ridge-v1',
    title: 'ED Four-Hour Performance Forecaster',
    targetMetric: 'ed_4hr_pct',
    featureNames: [
      'ED 4-Hour % (t-1)',
      'ED 4-Hour % (t-2)',
      'ICU Occupancy % (t-1)',
      'Respiratory Illness % (t-1)',
      'Beds per 1,000 (t-1)',
      'Causal Expanding Region Mean (≤ t-1)',
    ],
    extractTarget: (r) => r.ed_4hr_pct,
    extractFeatures: (rows, i, hist) => [
      rows[i - 1].ed_4hr_pct,
      rows[i - 2].ed_4hr_pct,
      rows[i - 1].icu_occupancy_pct,
      rows[i - 1].respiratory_illness_pct,
      rows[i - 1].beds_per_1000,
      causalMean(hist, i),
    ],
    clampMin: 10,
    clampMax: 100,
    nextStatePredict: (ridge, _rows, _h, st) =>
      ridge.predictRaw([
        st.lag1,
        st.lag2,
        st.lastRow.icu_occupancy_pct,
        st.lastRow.respiratory_illness_pct,
        st.lastRow.beds_per_1000,
        st.sumHist / st.countHist,
      ]),
    limitations: [
      'Urgent-care wait compliance depends on ambulance handover delays and primary care access absent from this dataset.',
      'Strictly evaluated chronologically with zero same-period target leakage.',
    ],
  });

  // 3. Elective Wait Time Model
  const waitBuilt = buildQuarterlyModel({
    modelId: 'elective-wait-ridge-v2',
    title: 'Elective Surgery Wait-Time Forecaster',
    targetMetric: 'elective_wait_weeks',
    featureNames: [
      'Elective Wait (t-1)',
      'Elective Wait (t-2)',
      'ICU Occupancy % (t-1)',
      'ED 4-Hour % (t-1)',
      'Beds per 1,000 (t-1)',
      'Spend per Capita USD (t-1)',
      'Causal Expanding Region Mean (≤ t-1)',
    ],
    extractTarget: (r) => r.elective_wait_weeks,
    extractFeatures: (rows, i, hist) => [
      rows[i - 1].elective_wait_weeks,
      rows[i - 2].elective_wait_weeks,
      rows[i - 1].icu_occupancy_pct,
      rows[i - 1].ed_4hr_pct,
      rows[i - 1].beds_per_1000,
      rows[i - 1].health_spend_per_capita_usd,
      causalMean(hist, i),
    ],
    clampMin: 0.5,
    clampMax: 120,
    nextStatePredict: (ridge, _rows, _h, st) =>
      ridge.predictRaw([
        st.lag1,
        st.lag2,
        st.lastRow.icu_occupancy_pct,
        st.lastRow.ed_4hr_pct,
        st.lastRow.beds_per_1000,
        st.lastRow.health_spend_per_capita_usd,
        st.sumHist / st.countHist,
      ]),
    limitations: [
      'Elective wait backlogs show strong persistence; does not observe operating-theater logs or industrial actions.',
      'Evaluated strictly out-of-time on held-out quarters.',
    ],
  });

  // ---------- ANNUAL Q4 WORKFORCE MODELS (SEPARATE ANNUAL CADENCE) ----------
  const workBySys = new Map<number, WorkforceRow[]>();
  for (const w of dataset.workforce) {
    if (!workBySys.has(w.system_id)) workBySys.set(w.system_id, []);
    workBySys.get(w.system_id)!.push(w);
  }
  for (const rows of workBySys.values()) rows.sort((a, b) => a.survey_year - b.survey_year);

  const perfBySysYear = new Map<string, { icu: number; wait: number }>();
  const perfAcc = new Map<string, { icuSum: number; waitSum: number; count: number }>();
  for (const p of dataset.performance) {
    const yr = dataset.dateById.get(p.date_id)?.year ?? 2018;
    const key = `${p.system_id}:${yr}`;
    const cur = perfAcc.get(key) ?? { icuSum: 0, waitSum: 0, count: 0 };
    if (Number.isFinite(p.icu_occupancy_pct) && Number.isFinite(p.elective_wait_weeks)) {
      cur.icuSum += p.icu_occupancy_pct;
      cur.waitSum += p.elective_wait_weeks;
      cur.count++;
      perfAcc.set(key, cur);
    }
  }
  for (const [k, v] of perfAcc.entries()) {
    if (v.count > 0) perfBySysYear.set(k, { icu: v.icuSum / v.count, wait: v.waitSum / v.count });
  }

  const allSurveyYears = Array.from(new Set(dataset.workforce.map((w) => w.survey_year))).sort(
    (a, b) => a - b,
  );
  const maxSurveyYear = allSurveyYears[allSurveyYears.length - 1] ?? 2024;
  const WORK_TRAIN_END_YEAR = Math.max(allSurveyYears[1] ?? 2020, maxSurveyYear - 2);

  // 4. Workforce Vacancy Pressure Forecaster (Annual Q4)
  const vacFeatureNames = [
    'Prior-Year Vacancy % (t-1)',
    'Prior-Year Burnout Index (t-1)',
    'Prior-Year Nurses / 1,000',
    'Prior-Year Int. Recruit %',
    'Prior-Year ICU Occupancy %',
    'Causal Expanding Region Vacancy Mean (≤ t-1)',
  ];
  interface AnnualPanelRow {
    year: number;
    system_id: number;
    features: number[];
    target: number;
    lastObsPred: number;
  }
  const vacTrain: AnnualPanelRow[] = [];
  const vacTest: AnnualPanelRow[] = [];
  for (const [sysId, rows] of workBySys.entries()) {
    const vacVals = rows.map((r) => r.vacancy_rate_pct);
    for (let i = 1; i < rows.length; i++) {
      const cur = rows[i];
      const prev = rows[i - 1];
      const prevPerf = perfBySysYear.get(`${sysId}:${prev.survey_year}`) ?? { icu: 75, wait: 12 };
      const feats = [
        prev.vacancy_rate_pct,
        prev.burnout_index,
        prev.nurses_per_1000,
        prev.international_recruit_pct,
        prevPerf.icu,
        causalMean(vacVals, i),
      ];
      if (!Number.isFinite(cur.vacancy_rate_pct) || !allFinite(feats)) continue;
      const item: AnnualPanelRow = {
        year: cur.survey_year,
        system_id: sysId,
        features: feats,
        target: cur.vacancy_rate_pct,
        lastObsPred: prev.vacancy_rate_pct,
      };
      if (cur.survey_year <= WORK_TRAIN_END_YEAR) vacTrain.push(item);
      else vacTest.push(item);
    }
  }

  const vacancyRidge = fitRidgeRegression(
    vacTrain.map((r) => r.features),
    vacTrain.map((r) => r.target),
    vacFeatureNames,
    4.0,
  );
  const vacTrainPreds = vacTrain.map((r) => vacancyRidge.predictRaw(r.features));
  const vacTestPreds = vacTest.map((r) => vacancyRidge.predictRaw(r.features));
  const vacTrainEval = evaluateRegression(vacTrain.map((r) => r.target), vacTrainPreds);
  const vacTestEval = evaluateRegression(vacTest.map((r) => r.target), vacTestPreds);
  const vacBaseEval = evaluateRegression(
    vacTest.map((r) => r.target),
    vacTest.map((r) => r.lastObsPred),
  );
  const vacBeatsBaseline = vacTestEval.mae < vacBaseEval.mae - 1e-6;

  const vacSeries: RegressionModelReport['series'] = [];
  const allVacRows = [
    ...vacTrain.map((r, i) => ({ ...r, pred: vacTrainPreds[i], split: 'train' as const })),
    ...vacTest.map((r, i) => ({ ...r, pred: vacTestPreds[i], split: 'test' as const })),
  ];
  for (const yr of allSurveyYears) {
    const rows = allVacRows.filter((r) => r.year === yr);
    if (rows.length === 0) continue;
    vacSeries.push({
      year_quarter: `${yr} Q4`,
      split: rows[0].split,
      actual: round2(mean(rows.map((r) => r.target))),
      predicted: round2(mean(rows.map((r) => r.pred))),
      baseline: round2(mean(rows.map((r) => r.lastObsPred))),
      lower80: null,
      upper80: null,
    });
  }
  const vacTestPts = vacSeries.filter((s) => s.split === 'test' && s.actual !== null);
  const vacAggRmse = Math.sqrt(mean(vacTestPts.map((s) => ((s.actual ?? 0) - s.predicted) ** 2)));
  // 2-year annual Q4 projection (2025 Q4, 2026 Q4)
  const vacState = new Map<
    number,
    { lag1: number; burn: number; nurses: number; intl: number; icu: number; sumHist: number; countHist: number }
  >();
  for (const [sysId, rows] of workBySys.entries()) {
    const valid = rows.filter((r) => Number.isFinite(r.vacancy_rate_pct));
    if (valid.length >= 1) {
      const last = valid[valid.length - 1];
      const pLast = perfBySysYear.get(`${sysId}:${last.survey_year}`) ?? { icu: 75, wait: 12 };
      vacState.set(sysId, {
        lag1: last.vacancy_rate_pct,
        burn: last.burnout_index,
        nurses: last.nurses_per_1000,
        intl: last.international_recruit_pct,
        icu: pLast.icu,
        sumHist: valid.reduce((a, b) => a + b.vacancy_rate_pct, 0),
        countHist: valid.length,
      });
    }
  }
  ['2025 Q4', '2026 Q4'].forEach((label, hIdx) => {
    const preds: number[] = [];
    for (const st of vacState.values()) {
      const nextV = Math.max(
        0,
        Math.min(
          60,
          vacancyRidge.predictRaw([
            st.lag1,
            st.burn,
            st.nurses,
            st.intl,
            st.icu,
            st.sumHist / st.countHist,
          ]),
        ),
      );
      preds.push(nextV);
      st.lag1 = nextV;
      st.sumHist += nextV;
      st.countHist += 1;
    }
    const mPred = mean(preds);
    const halfBand = 1.2816 * Math.max(0.25, vacAggRmse) * Math.sqrt(hIdx + 1);
    vacSeries.push({
      year_quarter: label,
      split: 'forecast',
      actual: null,
      predicted: round2(mPred),
      baseline: null,
      lower80: round2(Math.max(0, mPred - halfBand)),
      upper80: round2(Math.min(100, mPred + halfBand)),
    });
  });

  const workforceVacancyModel: RegressionModelReport = {
    modelId: 'workforce-vacancy-ridge-annual-v1',
    title: 'Workforce Vacancy Pressure Forecaster (Annual Q4)',
    targetMetric: 'vacancy_rate_pct',
    cadence: 'annual_q4',
    algorithm: 'L2-Regularized Annual Panel Ridge Regression (λ = 4.0) on Lagged Q4 Workforce Features',
    trainPeriod: `${allSurveyYears[1] ?? 2019} – ${WORK_TRAIN_END_YEAR} (Annual Q4)`,
    testPeriod: `${WORK_TRAIN_END_YEAR + 1} – ${maxSurveyYear} (Annual Q4)`,
    trainSamples: vacTrain.length,
    testSamples: vacTest.length,
    features: vacFeatureNames,
    featureWeights: vacFeatureNames.map((f, i) => ({
      feature: f,
      standardizedCoef: round3(vacancyRidge.weights[i]),
    })),
    metrics: {
      trainMae: round3(vacTrainEval.mae),
      trainRmse: round3(vacTrainEval.rmse),
      trainR2: round3(vacTrainEval.r2),
      testMae: round3(vacTestEval.mae),
      testRmse: round3(vacTestEval.rmse),
      testR2: round3(vacTestEval.r2),
      testMapePct: vacTestEval.mapePct !== null ? round2(vacTestEval.mapePct) : null,
      baselineName: 'Prior-Year Persistence (ŷ_t = y_{t-1})',
      baselineTestMae: round3(vacBaseEval.mae),
      baselineTestRmse: round3(vacBaseEval.rmse),
      baselineTestR2: round3(vacBaseEval.r2),
      maeImprovementPct: round2(
        vacBaseEval.mae > 0 ? ((vacBaseEval.mae - vacTestEval.mae) / vacBaseEval.mae) * 100 : 0,
      ),
      beatsBestBaseline: vacBeatsBaseline,
      recommendedPredictor: vacBeatsBaseline
        ? `Annual Ridge Regression (Test MAE ${round3(vacTestEval.mae)})`
        : `Prior-Year Persistence Baseline (Test MAE ${round3(vacBaseEval.mae)})`,
    },
    series: vacSeries,
    limitations: [
      'Workforce surveys are annual (Q4 only); modeled separately from quarterly hospital metrics to avoid artificial intra-year interpolation.',
      'Does not observe wage policy changes, retirement waves, or licensing reform.',
    ],
  };

  // 5. Workforce Burnout Risk Indicator Classifier (Annual Q4)
  const trainWorkAll = dataset.workforce.filter((w) => w.survey_year <= WORK_TRAIN_END_YEAR);
  const vacThreshold = percentile(trainWorkAll.map((w) => w.vacancy_rate_pct), 0.75);
  const burnThreshold = percentile(trainWorkAll.map((w) => w.burnout_index), 0.75);

  const clfFeatureNames = [
    'Prior-Year Vacancy % (t-1)',
    'Prior-Year Burnout Index (t-1)',
    'Prior-Year Doctors / 1,000',
    'Prior-Year Nurses / 1,000',
    'Prior-Year ICU Occupancy %',
    'Prior-Year Elective Wait (wks)',
  ];

  interface ClfSample {
    system_id: number;
    year: number;
    features: number[];
    label: number;
    vacancy: number;
    burnout: number;
  }

  const clfTrain: ClfSample[] = [];
  const clfTest: ClfSample[] = [];
  for (const [sysId, rows] of workBySys.entries()) {
    for (let i = 1; i < rows.length; i++) {
      const cur = rows[i];
      const prev = rows[i - 1];
      const prevPerf = perfBySysYear.get(`${sysId}:${prev.survey_year}`) ?? { icu: 75, wait: 12 };
      const feats = [
        prev.vacancy_rate_pct,
        prev.burnout_index,
        prev.doctors_per_1000,
        prev.nurses_per_1000,
        prevPerf.icu,
        prevPerf.wait,
      ];
      if (!Number.isFinite(cur.vacancy_rate_pct) || !Number.isFinite(cur.burnout_index) || !allFinite(feats)) {
        continue;
      }
      const label = cur.vacancy_rate_pct >= vacThreshold && cur.burnout_index >= burnThreshold ? 1 : 0;
      const sample: ClfSample = {
        system_id: sysId,
        year: cur.survey_year,
        features: feats,
        label,
        vacancy: cur.vacancy_rate_pct,
        burnout: cur.burnout_index,
      };
      if (cur.survey_year <= WORK_TRAIN_END_YEAR) clfTrain.push(sample);
      else clfTest.push(sample);
    }
  }

  const pClf = clfFeatureNames.length;
  const clfMeans = Array.from({ length: pClf }, (_, j) => mean(clfTrain.map((s) => s.features[j])));
  const clfStds = Array.from({ length: pClf }, (_, j) =>
    stdDev(clfTrain.map((s) => s.features[j]), clfMeans[j]),
  );
  const zTrain = clfTrain.map((s) => s.features.map((v, j) => (v - clfMeans[j]) / clfStds[j]));
  const zTest = clfTest.map((s) => s.features.map((v, j) => (v - clfMeans[j]) / clfStds[j]));

  let bias = 0;
  const wClf = new Array<number>(pClf).fill(0);
  const lr = 0.25;
  const reg = 0.02;
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

  if (zTrain.length > 0) {
    for (let epoch = 0; epoch < 600; epoch++) {
      let gradB = 0;
      const gradW = new Array<number>(pClf).fill(0);
      for (let i = 0; i < zTrain.length; i++) {
        let z = bias;
        for (let j = 0; j < pClf; j++) z += wClf[j] * zTrain[i][j];
        const err = sigmoid(z) - clfTrain[i].label;
        gradB += err;
        for (let j = 0; j < pClf; j++) gradW[j] += err * zTrain[i][j];
      }
      bias -= (lr * gradB) / zTrain.length;
      for (let j = 0; j < pClf; j++) {
        wClf[j] -= lr * (gradW[j] / zTrain.length + reg * wClf[j]);
      }
    }
  }

  const testProbs = zTest.map((row) => {
    let z = bias;
    for (let j = 0; j < pClf; j++) z += wClf[j] * row[j];
    return sigmoid(z);
  });

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let bTp = 0;
  let bFp = 0;
  let bTn = 0;
  let bFn = 0;
  for (let i = 0; i < clfTest.length; i++) {
    const pred = testProbs[i] >= 0.5 ? 1 : 0;
    const y = clfTest[i].label;
    if (pred === 1 && y === 1) tp++;
    else if (pred === 1 && y === 0) fp++;
    else if (pred === 0 && y === 0) tn++;
    else fn++;

    const prevHigh =
      clfTest[i].features[0] >= vacThreshold && clfTest[i].features[1] >= burnThreshold ? 1 : 0;
    if (prevHigh === 1 && y === 1) bTp++;
    else if (prevHigh === 1 && y === 0) bFp++;
    else if (prevHigh === 0 && y === 0) bTn++;
    else bFn++;
  }

  const accuracy = (tp + tn) / Math.max(1, clfTest.length);
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const baseAcc = (bTp + bTn) / Math.max(1, clfTest.length);
  const basePrec = bTp / Math.max(1, bTp + bFp);
  const baseRec = bTp / Math.max(1, bTp + bFn);
  const baseF1 = basePrec + baseRec > 0 ? (2 * basePrec * baseRec) / (basePrec + baseRec) : 0;
  const rocAuc = computeRocAuc(
    clfTest.map((s) => s.label),
    testProbs,
  );
  const beatsBaselineOnF1 = f1 > baseF1 + 1e-6;

  const test2024 = clfTest
    .map((s, i) => ({ s, prob: testProbs[i] }))
    .filter((x) => x.s.year === maxSurveyYear)
    .sort((a, b) => b.prob - a.prob)
    .slice(0, 15)
    .map(({ s, prob }) => {
      const sys = dataset.systemById.get(s.system_id);
      const c = sys ? dataset.countryById.get(sys.country_id) : undefined;
      return {
        system_code: sys?.system_code ?? `SYS-${s.system_id}`,
        country_name: c?.country_name ?? 'Unknown',
        vacancy_rate_pct: round2(s.vacancy),
        burnout_index: round2(s.burnout),
        predicted_risk_prob: round3(prob),
        actual_high_risk: s.label === 1,
      };
    });

  const workforceClassifier: ClassifierModelReport = {
    modelId: 'workforce-burnout-risk-logistic-v2',
    title: 'Workforce Burnout Risk Indicator Classifier (Annual Q4)',
    targetDefinition: `Dual-Stress Risk Flag: Vacancy ≥ ${round2(vacThreshold)}% (train P75) AND Burnout ≥ ${round2(burnThreshold)} (train P75)`,
    cadence: 'annual_q4',
    algorithm: 'L2-Regularized Logistic Regression (One-Year-Ahead Chronological Forecast)',
    trainPeriod: `${allSurveyYears[1] ?? 2019} – ${WORK_TRAIN_END_YEAR} (Annual Q4)`,
    testPeriod: `${WORK_TRAIN_END_YEAR + 1} – ${maxSurveyYear} (strictly out-of-time)`,
    trainSamples: clfTrain.length,
    testSamples: clfTest.length,
    positiveRateTrainPct: round2((clfTrain.filter((s) => s.label === 1).length / Math.max(1, clfTrain.length)) * 100),
    positiveRateTestPct: round2((clfTest.filter((s) => s.label === 1).length / Math.max(1, clfTest.length)) * 100),
    metrics: {
      accuracy: round3(accuracy),
      precision: round3(precision),
      recall: round3(recall),
      f1: round3(f1),
      rocAuc: round3(rocAuc),
      baselineName: 'Prior-Year Persistence (ŷ_t = y_{t-1})',
      baselineAccuracy: round3(baseAcc),
      baselineF1: round3(baseF1),
      beatsBaselineOnF1,
      recommendedPredictor: beatsBaselineOnF1
        ? `Logistic Risk Classifier (F1 ${round3(f1)}, ROC-AUC ${round3(rocAuc)})`
        : `Prior-Year Persistence Baseline preferred for hard F1 threshold (${round3(baseF1)} vs ${round3(f1)}); Logistic retained for calibrated probability ranking (ROC-AUC ${round3(rocAuc)})`,
      confusionMatrix: { tp, fp, tn, fn },
    },
    featureWeights: clfFeatureNames.map((f, i) => ({
      feature: f,
      weight: round3(wClf[i]),
    })),
    topPredictedRiskRegions: test2024,
    limitations: [
      'Annual Q4 cadence limits intra-year early warning granularity.',
      'Honest governance rule: because Prior-Year Persistence matches or slightly exceeds fixed-0.5-threshold F1 on held-out 2023–2024, Logistic is NOT promoted over persistence for binary alerts; it is used for continuous risk ranking (ROC-AUC).',
      'Forecast is not a clinical diagnosis or staffing guarantee.',
    ],
  };

  // ---------- MODEL GOVERNANCE REGISTRY ----------
  const regToRegistry = (r: RegressionModelReport, version: string): ModelRegistryEntry => {
    const bestBase = Math.min(
      r.metrics.baselineTestMae,
      r.metrics.seasonalBaselineTestMae ?? Infinity,
    );
    return {
      modelId: r.modelId,
      target: r.targetMetric,
      cadence: r.cadence,
      algorithm: r.algorithm,
      trainPeriod: r.trainPeriod,
      evaluationPeriod: r.testPeriod,
      validationStrategy: 'Strict chronological holdout (zero random splitting; causal expanding lags)',
      features: r.features,
      primaryMetricName: 'Held-out Test MAE',
      modelMetricValue: r.metrics.testMae,
      baselineMetricValue: round3(bestBase),
      beatsBaseline: r.metrics.beatsBestBaseline,
      status: r.metrics.beatsBestBaseline ? 'validated_candidate' : 'baseline_preferred',
      statusExplanation: r.metrics.beatsBestBaseline
        ? `Outperforms best naive baseline on held-out MAE (${r.metrics.testMae} vs ${round3(bestBase)}). Candidate for decision-support (synthetic dataset).`
        : `Does not beat best naive baseline on held-out MAE (${r.metrics.testMae} vs ${round3(bestBase)}); baseline remains preferred.`,
      version,
      lastTrainedDate,
    };
  };

  const modelRegistry: ModelRegistryEntry[] = [
    regToRegistry(icuBuilt.report, '2.0.0'),
    regToRegistry(edBuilt.report, '1.0.0'),
    regToRegistry(waitBuilt.report, '2.0.0'),
    regToRegistry(workforceVacancyModel, '1.0.0'),
    {
      modelId: workforceClassifier.modelId,
      target: 'dual_stress_burnout_risk_flag',
      cadence: 'annual_q4',
      algorithm: workforceClassifier.algorithm,
      trainPeriod: workforceClassifier.trainPeriod,
      evaluationPeriod: workforceClassifier.testPeriod,
      validationStrategy: 'Strict chronological annual Q4 holdout; P75 thresholds fit strictly on training years',
      features: clfFeatureNames,
      primaryMetricName: 'Held-out Test F1 (ROC-AUC secondary)',
      modelMetricValue: workforceClassifier.metrics.f1,
      baselineMetricValue: workforceClassifier.metrics.baselineF1,
      beatsBaseline: workforceClassifier.metrics.beatsBaselineOnF1,
      status: workforceClassifier.metrics.beatsBaselineOnF1
        ? 'validated_candidate'
        : 'baseline_preferred',
      statusExplanation: workforceClassifier.metrics.beatsBaselineOnF1
        ? `Outperforms Prior-Year Persistence F1 (${workforceClassifier.metrics.f1} vs ${workforceClassifier.metrics.baselineF1}).`
        : `Prior-Year Persistence achieves higher binary F1 (${workforceClassifier.metrics.baselineF1} vs ${workforceClassifier.metrics.f1}); logistic classifier is not promoted over persistence for binary alarms and is retained only for probability ranking (ROC-AUC ${workforceClassifier.metrics.rocAuc}).`,
      version: '2.0.0',
      lastTrainedDate,
    },
  ];

  // ---------- Exploratory K-Means (k=4) Regional Segmentation ----------
  const latestYearPerf = Math.max(...dataset.dates.map((d) => d.year));
  const latestSysVecs = dataset.systems.map((s) => {
    const pLatest = (perfBySys.get(s.system_id) ?? []).filter(
      (r) => dataset.dateById.get(r.date_id)?.year === latestYearPerf,
    );
    const wLatest = (workBySys.get(s.system_id) ?? []).find((w) => w.survey_year === maxSurveyYear);
    const c = dataset.countryById.get(s.country_id)!;
    return {
      system_id: s.system_id,
      country_name: c.country_name,
      icu: mean(pLatest.map((r) => r.icu_occupancy_pct)),
      wait: mean(pLatest.map((r) => r.elective_wait_weeks)),
      vac: wLatest?.vacancy_rate_pct ?? 10,
      burn: wLatest?.burnout_index ?? 55,
      spend: mean(pLatest.map((r) => r.health_spend_per_capita_usd)),
    };
  });

  const kmRaw = latestSysVecs.map((v) => [v.icu, v.wait, v.vac, v.burn, v.spend]);
  const kmDims = 5;
  const kmMeans = Array.from({ length: kmDims }, (_, j) => mean(kmRaw.map((r) => r[j])));
  const kmStds = Array.from({ length: kmDims }, (_, j) => stdDev(kmRaw.map((r) => r[j]), kmMeans[j]));
  const kmZ = kmRaw.map((r) => r.map((v, j) => (v - kmMeans[j]) / kmStds[j]));
  const distSq = (a: number[], b: number[]) =>
    a.reduce((acc, v, j) => acc + (v - b[j]) * (v - b[j]), 0);

  const k = Math.min(4, Math.max(1, kmZ.length));
  const centroids: number[][] = kmZ.length > 0 ? [kmZ[0]] : [];
  while (centroids.length < k) {
    let bestIdx = 0;
    let bestDist = -1;
    for (let i = 0; i < kmZ.length; i++) {
      const minD = Math.min(...centroids.map((c) => distSq(kmZ[i], c)));
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = i;
      }
    }
    centroids.push([...kmZ[bestIdx]]);
  }

  const assignments = new Array<number>(kmZ.length).fill(0);
  for (let iter = 0; iter < 30; iter++) {
    let changed = false;
    for (let i = 0; i < kmZ.length; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = distSq(kmZ[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }
    if (!changed) break;
    for (let c = 0; c < k; c++) {
      const members = kmZ.filter((_, i) => assignments[i] === c);
      if (members.length > 0) {
        centroids[c] = Array.from({ length: kmDims }, (_, j) => mean(members.map((m) => m[j])));
      }
    }
  }

  const clusterLabels = [
    'Cluster 1 · High-Strain Backlog & Workforce Stress',
    'Cluster 2 · Elevated Capacity Pressure',
    'Cluster 3 · High-Spend Stable Resilience',
    'Cluster 4 · Resource-Constrained Lower-Spend Systems',
  ];

  const clusters: ClusterSegment[] = Array.from({ length: k }, (_, c) => {
    const mem = latestSysVecs.filter((_, i) => assignments[i] === c);
    const countryCounts = new Map<string, number>();
    for (const m of mem) countryCounts.set(m.country_name, (countryCounts.get(m.country_name) ?? 0) + 1);
    const sampleCountries = Array.from(countryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name]) => name);
    return {
      clusterId: c + 1,
      regionCount: mem.length,
      avgIcuPct: round2(mean(mem.map((m) => m.icu))),
      avgElectiveWaitWeeks: round2(mean(mem.map((m) => m.wait))),
      avgVacancyPct: round2(mean(mem.map((m) => m.vac))),
      avgBurnout: round2(mean(mem.map((m) => m.burn))),
      avgSpendUsd: Math.round(mean(mem.map((m) => m.spend))),
      sampleCountries,
    };
  })
    .sort((a, b) => b.avgBurnout + b.avgElectiveWaitWeeks - (a.avgBurnout + a.avgElectiveWaitWeeks))
    .map((c, idx) => ({
      ...c,
      clusterId: idx + 1,
      label: clusterLabels[idx] ?? `Cluster ${idx + 1}`,
    }));

  const classDistribution: Record<string, number> = {
    Recovered: 0,
    Improving: 0,
    'Persistent Backlog': 0,
    Worsening: 0,
  };
  for (const c of dataset.countries) {
    const rows = dataset.performance.filter((p) => p.country_id === c.country_id);
    const yrMean = (yr: number) =>
      mean(rows.filter((r) => dataset.dateById.get(r.date_id)?.year === yr).map((r) => r.elective_wait_weeks));
    const cls = classifyRecovery(yrMean(2019), yrMean(2023), yrMean(2024));
    classDistribution[cls] = (classDistribution[cls] ?? 0) + 1;
  }

  const payload: PredictiveSuitePayload = {
    disclosure: SYNTHETIC_SOURCE_BANNER,
    validationProtocol:
      'Strict chronological train/test splits with zero random row shuffling and zero future leakage. Quarterly hospital targets (ICU, ED 4hr, Elective Wait) and annual Q4 workforce targets (Vacancy, Burnout Risk) are modeled separately on their native cadences. Models failing to outperform naive baselines on held-out data are honestly marked baseline_preferred.',
    icuModel: icuBuilt.report,
    ed4hrModel: edBuilt.report,
    electiveWaitModel: waitBuilt.report,
    workforceVacancyModel,
    workforceClassifier,
    modelRegistry,
    clusters,
    recoveryValidation: {
      algorithm: 'Deterministic Threshold-Rule Recovery Trajectory Classifier',
      totalCountries: dataset.countries.length,
      classDistribution,
      ruleDefinition:
        'Recovered (2024/2019 ≤ 1.05), Improving (> 1.05 & YoY < -2%), Persistent Backlog (> 1.05 & YoY within ±2%), Worsening (> 1.05 & YoY > +2%).',
      limitations: [
        'With 32 country trajectories, transparent deterministic rules prevent overfitting compared with black-box classifiers.',
        '2024 values represent the final simulated calendar year.',
      ],
    },
  };

  const bundle: PredictiveRuntimeBundle = {
    payload,
    icuRidge: icuBuilt.ridge,
    edRidge: edBuilt.ridge,
    waitRidge: waitBuilt.ridge,
    vacancyRidge,
    trainEndDateId: TRAIN_END_DATE_ID,
    lastTrainedDate,
  };
  bundleCache.set(dataset, bundle);
  return bundle;
}

/**
 * Generates historical + out-of-time test + forward forecast for any selected country or health system.
 */
export function getScopedForecast(
  dataset: StarSchemaDataset,
  bundle: PredictiveRuntimeBundle,
  options: {
    target: 'icu_occupancy_pct' | 'ed_4hr_pct' | 'elective_wait_weeks' | 'vacancy_rate_pct';
    iso3?: string;
    systemId?: number;
  },
): ScopedForecastSeries {
  let systems = dataset.systems;
  let scopeLabel = `All ${dataset.countries.length} Countries (${dataset.systems.length} Systems)`;
  if (options.systemId !== undefined && dataset.systemById.has(options.systemId)) {
    const sys = dataset.systemById.get(options.systemId)!;
    const c = dataset.countryById.get(sys.country_id);
    systems = [sys];
    scopeLabel = `${sys.system_code} · ${sys.system_name} (${c?.iso3 ?? ''})`;
  } else if (options.iso3 && options.iso3.toUpperCase() !== 'ALL') {
    const c = dataset.countryByIso3.get(options.iso3.toUpperCase());
    if (c) {
      systems = dataset.systems.filter((s) => s.country_id === c.country_id);
      scopeLabel = `${c.country_name} (${c.iso3}) · ${systems.length} Systems`;
    }
  }
  const sysIds = new Set(systems.map((s) => s.system_id));
  const sortedDates = [...dataset.dates].sort((a, b) => a.date_id - b.date_id);

  if (options.target === 'vacancy_rate_pct') {
    const report = bundle.payload.workforceVacancyModel;
    const years = Array.from(new Set(dataset.workforce.map((w) => w.survey_year))).sort((a, b) => a - b);
    const maxYr = years[years.length - 1] ?? 2024;
    const trainEndYr = Math.max(years[1] ?? 2020, maxYr - 2);
    const scopedWork = dataset.workforce.filter((w) => sysIds.has(w.system_id));
    const bySys = new Map<number, WorkforceRow[]>();
    for (const w of scopedWork) {
      if (!bySys.has(w.system_id)) bySys.set(w.system_id, []);
      bySys.get(w.system_id)!.push(w);
    }
    for (const arr of bySys.values()) arr.sort((a, b) => a.survey_year - b.survey_year);

    const points: ScopedForecastSeries['points'] = years.map((yr) => {
      const rows = scopedWork.filter((w) => w.survey_year === yr);
      const act = rows.length > 0 ? round2(mean(rows.map((r) => r.vacancy_rate_pct))) : null;
      const preds: number[] = [];
      for (const arr of bySys.values()) {
        const idx = arr.findIndex((r) => r.survey_year === yr);
        if (idx >= 1) {
          const prev = arr[idx - 1];
          const hist = arr.slice(0, idx).map((x) => x.vacancy_rate_pct);
          const p = bundle.vacancyRidge.predictRaw([
            prev.vacancy_rate_pct,
            prev.burnout_index,
            prev.nurses_per_1000,
            prev.international_recruit_pct,
            75,
            mean(hist),
          ]);
          preds.push(Math.max(0, Math.min(60, p)));
        }
      }
      return {
        period: `${yr} Q4`,
        split: yr <= trainEndYr ? 'historical' : 'test',
        actual: act,
        predicted: preds.length > 0 ? round2(mean(preds)) : null,
        lower80: null,
        upper80: null,
      };
    });

    const rmse = Math.max(0.3, report.metrics.testRmse);
    let lastPred = points[points.length - 1]?.actual ?? 10;
    ['2025 Q4', '2026 Q4'].forEach((label, h) => {
      const nextVals: number[] = [];
      for (const arr of bySys.values()) {
        if (arr.length === 0) continue;
        const last = arr[arr.length - 1];
        const baseVal = h === 0 ? last.vacancy_rate_pct : lastPred;
        nextVals.push(
          Math.max(
            0,
            Math.min(
              60,
              bundle.vacancyRidge.predictRaw([
                baseVal,
                last.burnout_index,
                last.nurses_per_1000,
                last.international_recruit_pct,
                75,
                mean(arr.map((x) => x.vacancy_rate_pct)),
              ]),
            ),
          ),
        );
      }
      const pVal = nextVals.length > 0 ? mean(nextVals) : lastPred;
      lastPred = pVal;
      const band = 1.2816 * rmse * Math.sqrt(h + 1);
      points.push({
        period: label,
        split: 'forecast',
        actual: null,
        predicted: round2(pVal),
        lower80: round2(Math.max(0, pVal - band)),
        upper80: round2(Math.min(100, pVal + band)),
      });
    });

    return {
      scopeLabel,
      target: 'vacancy_rate_pct',
      unit: '%',
      modelId: report.modelId,
      modelUsed: report.metrics.recommendedPredictor,
      cautionNote:
        'Annual Q4 forecast with empirical 80% error bands from held-out test RMSE. Forecasts are operational projections, not guarantees.',
      points,
    };
  }

  // Quarterly models
  const scopedPerf = dataset.performance.filter((p) => sysIds.has(p.system_id));
  const bySys = new Map<number, PerformanceRow[]>();
  for (const p of scopedPerf) {
    if (!bySys.has(p.system_id)) bySys.set(p.system_id, []);
    bySys.get(p.system_id)!.push(p);
  }
  for (const arr of bySys.values()) arr.sort((a, b) => a.date_id - b.date_id);

  const cfg =
    options.target === 'icu_occupancy_pct'
      ? {
          report: bundle.payload.icuModel,
          ridge: bundle.icuRidge,
          unit: '%',
          min: 15,
          max: 100,
          getY: (r: PerformanceRow) => r.icu_occupancy_pct,
          getFeats: (arr: PerformanceRow[], i: number) => [
            arr[i - 1].icu_occupancy_pct,
            arr[i - 2].icu_occupancy_pct,
            arr[i - 1].respiratory_illness_pct,
            arr[i - 1].beds_per_1000,
            arr[i - 1].avg_length_of_stay_days,
            causalMean(arr.map((x) => x.icu_occupancy_pct), i),
          ],
          getNextFeats: (l1: number, l2: number, last: PerformanceRow, mu: number) => [
            l1,
            l2,
            last.respiratory_illness_pct,
            last.beds_per_1000,
            last.avg_length_of_stay_days,
            mu,
          ],
        }
      : options.target === 'ed_4hr_pct'
      ? {
          report: bundle.payload.ed4hrModel,
          ridge: bundle.edRidge,
          unit: '%',
          min: 10,
          max: 100,
          getY: (r: PerformanceRow) => r.ed_4hr_pct,
          getFeats: (arr: PerformanceRow[], i: number) => [
            arr[i - 1].ed_4hr_pct,
            arr[i - 2].ed_4hr_pct,
            arr[i - 1].icu_occupancy_pct,
            arr[i - 1].respiratory_illness_pct,
            arr[i - 1].beds_per_1000,
            causalMean(arr.map((x) => x.ed_4hr_pct), i),
          ],
          getNextFeats: (l1: number, l2: number, last: PerformanceRow, mu: number) => [
            l1,
            l2,
            last.icu_occupancy_pct,
            last.respiratory_illness_pct,
            last.beds_per_1000,
            mu,
          ],
        }
      : {
          report: bundle.payload.electiveWaitModel,
          ridge: bundle.waitRidge,
          unit: 'weeks',
          min: 0.5,
          max: 120,
          getY: (r: PerformanceRow) => r.elective_wait_weeks,
          getFeats: (arr: PerformanceRow[], i: number) => [
            arr[i - 1].elective_wait_weeks,
            arr[i - 2].elective_wait_weeks,
            arr[i - 1].icu_occupancy_pct,
            arr[i - 1].ed_4hr_pct,
            arr[i - 1].beds_per_1000,
            arr[i - 1].health_spend_per_capita_usd,
            causalMean(arr.map((x) => x.elective_wait_weeks), i),
          ],
          getNextFeats: (l1: number, l2: number, last: PerformanceRow, mu: number) => [
            l1,
            l2,
            last.icu_occupancy_pct,
            last.ed_4hr_pct,
            last.beds_per_1000,
            last.health_spend_per_capita_usd,
            mu,
          ],
        };

  const points: ScopedForecastSeries['points'] = sortedDates.map((d) => {
    const qRows = scopedPerf.filter((p) => p.date_id === d.date_id);
    const act = qRows.length > 0 ? round2(mean(qRows.map(cfg.getY))) : null;
    const preds: number[] = [];
    for (const arr of bySys.values()) {
      const idx = arr.findIndex((r) => r.date_id === d.date_id);
      if (idx >= 2) {
        const p = cfg.ridge.predictRaw(cfg.getFeats(arr, idx));
        preds.push(Math.max(cfg.min, Math.min(cfg.max, p)));
      }
    }
    return {
      period: d.year_quarter,
      split: d.date_id <= bundle.trainEndDateId ? 'historical' : 'test',
      actual: act,
      predicted: preds.length > 0 ? round2(mean(preds)) : null,
      lower80: null,
      upper80: null,
    };
  });

  // 4-quarter recursive forecast
  const states = new Map<
    number,
    { l1: number; l2: number; last: PerformanceRow; sum: number; count: number }
  >();
  for (const [sysId, arr] of bySys.entries()) {
    if (arr.length >= 2) {
      const vals = arr.map(cfg.getY);
      states.set(sysId, {
        l1: vals[vals.length - 1],
        l2: vals[vals.length - 2],
        last: arr[arr.length - 1],
        sum: vals.reduce((a, b) => a + b, 0),
        count: vals.length,
      });
    }
  }
  const rmseScale =
    systems.length === 1
      ? Math.max(0.25, cfg.report.metrics.testRmse)
      : Math.max(0.25, cfg.report.metrics.testRmse / Math.sqrt(Math.min(systems.length, 12)));

  ['2025 Q1', '2025 Q2', '2025 Q3', '2025 Q4'].forEach((yq, h) => {
    const preds: number[] = [];
    for (const st of states.values()) {
      const next = Math.max(
        cfg.min,
        Math.min(cfg.max, cfg.ridge.predictRaw(cfg.getNextFeats(st.l1, st.l2, st.last, st.sum / st.count))),
      );
      preds.push(next);
      st.l2 = st.l1;
      st.l1 = next;
      st.sum += next;
      st.count += 1;
    }
    const mPred = preds.length > 0 ? mean(preds) : 0;
    const band = 1.2816 * rmseScale * Math.sqrt(h + 1);
    points.push({
      period: yq,
      split: 'forecast',
      actual: null,
      predicted: round2(mPred),
      lower80: round2(Math.max(cfg.min, mPred - band)),
      upper80: round2(Math.min(cfg.max, mPred + band)),
    });
  });

  return {
    scopeLabel,
    target: options.target,
    unit: cfg.unit,
    modelId: cfg.report.modelId,
    modelUsed: cfg.report.metrics.recommendedPredictor,
    cautionNote:
      'Operational projection based on synthetic historical lags; not a certainty or clinical diagnosis. 80% bands derive from held-out test RMSE.',
    points,
  };
}
