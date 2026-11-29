import { SYNTHETIC_DISCLOSURE } from './dataLoader.ts';
import type {
  AnalyticsFilter,
  AnalyticsPayload,
  CountrySnapshot,
  EfficiencyAnalysis,
  EfficiencyBenchmarkItem,
  ElectiveBacklogAnalysis,
  KpiSummary,
  PandemicPhase,
  PandemicShockAnalysis,
  PerformanceRow,
  RegionDetailRow,
  StarSchemaDataset,
  WorkforceAnalysis,
  WorkforceRow,
} from './types.ts';

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function round3(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(3)) : 0;
}

function weightedMean(items: Array<{ value: number; weight: number }>): number {
  let num = 0;
  let den = 0;
  for (const it of items) {
    if (Number.isFinite(it.value) && Number.isFinite(it.weight) && it.weight > 0) {
      num += it.value * it.weight;
      den += it.weight;
    }
  }
  return den > 0 ? num / den : 0;
}

function simpleMean(values: number[]): number {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return 0;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function percentile(values: number[], p: number): number {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

// Average-rank assignment for Spearman correlation
function rankValues(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

export function computePearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = simpleMean(xs);
  const my = simpleMean(ys);
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den === 0 ? 0 : num / den;
}

export function computeSpearman(xs: number[], ys: number[]): number {
  return computePearson(rankValues(xs), rankValues(ys));
}

// Regularized incomplete beta / Student-t two-tailed p-value for correlation
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (zm + i);
  }
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-12;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function computeCorrelationPValue(r: number, n: number): number {
  if (n <= 2) return 1;
  const clamped = Math.max(-0.999999999, Math.min(0.999999999, r));
  const df = n - 2;
  const t = Math.abs(clamped) * Math.sqrt(df / (1 - clamped * clamped));
  const x = df / (df + t * t);
  return regularizedIncompleteBeta(df / 2, 0.5, x);
}

// Input-oriented VRS (BCC) DEA Solver via Dual Multiplier Simplex with Bland's Anti-Cycling Rule
// Maximize sum_r Y[k][r] * u_r + u0_pos - u0_neg
// s.t.     sum_i X[k][i] * v_i <= 1
//          sum_r Y[j][r] * u_r - sum_i X[j][i] * v_i + u0_pos - u0_neg <= 0   (j = 0..n-1)
//          v_i >= 0, u_r >= 0, u0_pos >= 0, u0_neg >= 0
// Variable Returns to Scale (convexity sum lambda_j = 1) prevents distortion when outputs are bounded percentages.
export function solveInputOrientedVrsDea(
  inputs: number[][],
  outputs: number[][],
  k: number,
): { score: number; v: number[]; u: number[]; u0: number } {
  const n = inputs.length;
  const m = inputs[0].length;
  const s = outputs[0].length;

  const inScale = Array.from({ length: m }, (_, i) => {
    const avg = simpleMean(inputs.map((row) => row[i]));
    return avg > 0 ? avg : 1;
  });
  const outScale = Array.from({ length: s }, (_, r) => {
    const avg = simpleMean(outputs.map((row) => row[r]));
    return avg > 0 ? avg : 1;
  });

  const X = inputs.map((row) => row.map((v, i) => v / inScale[i]));
  const Y = outputs.map((row) => row.map((v, r) => v / outScale[r]));

  // Decision vars: [v_0..v_{m-1}, u_0..u_{s-1}, u0_pos, u0_neg]
  const numVars = m + s + 2;
  const u0PosCol = m + s;
  const u0NegCol = m + s + 1;
  const numRows = 1 + n;
  const totalCols = numVars + numRows + 1;

  const tableau: number[][] = Array.from({ length: numRows + 1 }, () =>
    new Array<number>(totalCols).fill(0),
  );
  const basis: number[] = Array.from({ length: numRows }, (_, r) => numVars + r);

  // Row 0: sum_i X[k][i] * v_i + slack_0 = 1
  for (let i = 0; i < m; i++) {
    tableau[0][i] = X[k][i];
  }
  tableau[0][numVars] = 1;
  tableau[0][totalCols - 1] = 1;

  // Rows 1..n: -sum_i X[j][i] * v_i + sum_r Y[j][r] * u_r + u0_pos - u0_neg + slack_{j+1} = 0
  for (let j = 0; j < n; j++) {
    const row = tableau[j + 1];
    for (let i = 0; i < m; i++) row[i] = -X[j][i];
    for (let r = 0; r < s; r++) row[m + r] = Y[j][r];
    row[u0PosCol] = 1;
    row[u0NegCol] = -1;
    row[numVars + 1 + j] = 1;
    row[totalCols - 1] = 0;
  }

  // Objective row: Maximize sum_r Y[k][r] * u_r + u0_pos - u0_neg
  const objRow = tableau[numRows];
  for (let r = 0; r < s; r++) objRow[m + r] = -Y[k][r];
  objRow[u0PosCol] = -1;
  objRow[u0NegCol] = 1;

  const eps = 1e-10;
  const maxIter = 1200;
  for (let iter = 0; iter < maxIter; iter++) {
    // Strict Bland's Rule for entering column: smallest column index with reduced cost < -eps
    let pivotCol = -1;
    for (let c = 0; c < totalCols - 1; c++) {
      if (objRow[c] < -eps) {
        pivotCol = c;
        break;
      }
    }
    if (pivotCol === -1) break;

    // Strict Bland's Rule for leaving row: min ratio, ties broken by smallest basic variable index
    let pivotRow = -1;
    let bestRatio = Infinity;
    for (let r = 0; r < numRows; r++) {
      const a = tableau[r][pivotCol];
      if (a > eps) {
        const ratio = tableau[r][totalCols - 1] / a;
        if (
          ratio < bestRatio - eps ||
          (Math.abs(ratio - bestRatio) <= eps &&
            (pivotRow === -1 || basis[r] < basis[pivotRow]))
        ) {
          bestRatio = ratio;
          pivotRow = r;
        }
      }
    }
    if (pivotRow === -1) break;

    const pivotVal = tableau[pivotRow][pivotCol];
    for (let c = 0; c < totalCols; c++) tableau[pivotRow][c] /= pivotVal;
    for (let r = 0; r <= numRows; r++) {
      if (r === pivotRow) continue;
      const factor = tableau[r][pivotCol];
      if (Math.abs(factor) > eps) {
        for (let c = 0; c < totalCols; c++) {
          tableau[r][c] -= factor * tableau[pivotRow][c];
        }
      }
    }
    basis[pivotRow] = pivotCol;
  }

  const sol = new Array<number>(numVars).fill(0);
  for (let r = 0; r < numRows; r++) {
    if (basis[r] < numVars) sol[basis[r]] = Math.max(0, tableau[r][totalCols - 1]);
  }
  const v = sol.slice(0, m).map((val, i) => val / inScale[i]);
  const u = sol.slice(m, m + s).map((val, r) => val / outScale[r]);
  const u0 = sol[u0PosCol] - sol[u0NegCol];
  const rawScore = tableau[numRows][totalCols - 1];
  const score = Math.max(0, Math.min(1, Number.isFinite(rawScore) ? rawScore : 0));
  return { score, v, u, u0 };
}

export function classifyRecovery(
  wait2019: number,
  wait2023: number,
  wait2024: number,
): 'Recovered' | 'Improving' | 'Persistent Backlog' | 'Worsening' {
  const ratio = wait2019 > 0 ? wait2024 / wait2019 : 1;
  const yoy = wait2023 > 0 ? (wait2024 - wait2023) / wait2023 : 0;
  if (ratio <= 1.05) return 'Recovered';
  if (yoy < -0.02) return 'Improving';
  if (yoy > 0.02) return 'Worsening';
  return 'Persistent Backlog';
}

export function runAnalytics(dataset: StarSchemaDataset, filter: AnalyticsFilter = {}): AnalyticsPayload {
  const aggMode = filter.aggregationMode ?? 'population_weighted';
  const usePopWeight = aggMode === 'population_weighted';

  const matchingCountryIds = new Set(
    dataset.countries
      .filter((c) => {
        if (filter.countryIds && filter.countryIds.length > 0 && !filter.countryIds.includes(c.country_id)) {
          return false;
        }
        if (filter.whoRegions && filter.whoRegions.length > 0 && !filter.whoRegions.includes(c.who_region)) {
          return false;
        }
        if (filter.incomeGroups && filter.incomeGroups.length > 0 && !filter.incomeGroups.includes(c.income_group)) {
          return false;
        }
        if (
          filter.healthcareModels &&
          filter.healthcareModels.length > 0 &&
          !filter.healthcareModels.includes(c.healthcare_model)
        ) {
          return false;
        }
        if (filter.oecdOnly && !c.is_oecd_member) return false;
        if (filter.euOnly && !c.is_eu_member) return false;
        return true;
      })
      .map((c) => c.country_id),
  );

  const matchingDateIds = new Set(
    dataset.dates
      .filter((d) => {
        if (filter.pandemicPhases && filter.pandemicPhases.length > 0 && !filter.pandemicPhases.includes(d.pandemic_phase)) {
          return false;
        }
        if (filter.startDateId && d.date_id < filter.startDateId) return false;
        if (filter.endDateId && d.date_id > filter.endDateId) return false;
        return true;
      })
      .map((d) => d.date_id),
  );

  const filteredSystems = dataset.systems.filter((s) => {
    if (!matchingCountryIds.has(s.country_id)) return false;
    if (filter.areaTypes && filter.areaTypes.length > 0 && !filter.areaTypes.includes(s.area_type)) {
      return false;
    }
    return true;
  });
  const matchingSystemIds = new Set(filteredSystems.map((s) => s.system_id));

  const filteredPerf = dataset.performance.filter(
    (p) => matchingSystemIds.has(p.system_id) && matchingDateIds.has(p.date_id),
  );
  const filteredWork = dataset.workforce.filter(
    (w) => matchingSystemIds.has(w.system_id) && matchingDateIds.has(w.date_id),
  );

  const perfWeight = (p: PerformanceRow) =>
    usePopWeight ? dataset.systemById.get(p.system_id)?.population_thousands ?? 1 : 1;
  const workWeight = (w: WorkforceRow) =>
    usePopWeight ? dataset.systemById.get(w.system_id)?.population_thousands ?? 1 : 1;

  const avgPerf = (rows: PerformanceRow[], pick: (r: PerformanceRow) => number): number =>
    weightedMean(rows.map((r) => ({ value: pick(r), weight: perfWeight(r) })));

  const avgWork = (rows: WorkforceRow[], pick: (r: WorkforceRow) => number): number =>
    weightedMean(rows.map((r) => ({ value: pick(r), weight: workWeight(r) })));

  // 1. KPI Summary
  const hasWorkforceDataInWindow = filteredWork.length > 0;
  const kpis: KpiSummary = {
    countriesIncluded: matchingCountryIds.size,
    regionsIncluded: filteredSystems.length,
    quartersIncluded: matchingDateIds.size,
    observationsCount: filteredPerf.length,
    avgIcuOccupancyPct: round2(avgPerf(filteredPerf, (r) => r.icu_occupancy_pct)),
    avgEd4hrPct: round2(avgPerf(filteredPerf, (r) => r.ed_4hr_pct)),
    avgElectiveWaitWeeks: round2(avgPerf(filteredPerf, (r) => r.elective_wait_weeks)),
    avgExcessMortalityPer100k: round2(avgPerf(filteredPerf, (r) => r.excess_mortality_per_100k)),
    avgBedsPer1000: round2(avgPerf(filteredPerf, (r) => r.beds_per_1000)),
    avgSpendPerCapitaUsd: Math.round(avgPerf(filteredPerf, (r) => r.health_spend_per_capita_usd)),
    avgVacancyRatePct: hasWorkforceDataInWindow
      ? round2(avgWork(filteredWork, (r) => r.vacancy_rate_pct))
      : null,
    avgBurnoutIndex: hasWorkforceDataInWindow
      ? round2(avgWork(filteredWork, (r) => r.burnout_index))
      : null,
    hasWorkforceDataInWindow,
    aggregationMethod: usePopWeight
      ? 'Population-weighted regional mean (health_system.population_thousands; note India+China = 57.8% of 32-country population)'
      : 'Unweighted arithmetic mean across filtered region-quarter rows',
  };

  // Pre-group full dataset by country (for backlog & efficiency benchmark across selected countries)
  const perfByCountry = new Map<number, PerformanceRow[]>();
  const perfAllByCountry = new Map<number, PerformanceRow[]>();
  for (const p of dataset.performance) {
    if (!perfAllByCountry.has(p.country_id)) perfAllByCountry.set(p.country_id, []);
    perfAllByCountry.get(p.country_id)!.push(p);
    if (matchingCountryIds.has(p.country_id) && matchingDateIds.has(p.date_id)) {
      if (!perfByCountry.has(p.country_id)) perfByCountry.set(p.country_id, []);
      perfByCountry.get(p.country_id)!.push(p);
    }
  }

  const workByCountry = new Map<number, WorkforceRow[]>();
  const workAllByCountry = new Map<number, WorkforceRow[]>();
  for (const w of dataset.workforce) {
    if (!workAllByCountry.has(w.country_id)) workAllByCountry.set(w.country_id, []);
    workAllByCountry.get(w.country_id)!.push(w);
    if (matchingCountryIds.has(w.country_id) && matchingDateIds.has(w.date_id)) {
      if (!workByCountry.has(w.country_id)) workByCountry.set(w.country_id, []);
      workByCountry.get(w.country_id)!.push(w);
    }
  }

  // 2. DEA Efficiency Analysis (computed on all matching countries with available perf + workforce data)
  const effCountries = dataset.countries.filter(
    (c) => matchingCountryIds.has(c.country_id) && (perfByCountry.get(c.country_id)?.length ?? 0) > 0,
  );

  const effRaw = effCountries.map((c) => {
    const pRows = perfByCountry.get(c.country_id) ?? [];
    const wRows = workByCountry.get(c.country_id) ?? workAllByCountry.get(c.country_id) ?? [];
    return {
      c,
      spend: avgPerf(pRows, (r) => r.health_spend_per_capita_usd),
      beds: avgPerf(pRows, (r) => r.beds_per_1000),
      doctors: avgWork(wRows, (r) => r.doctors_per_1000),
      nurses: avgWork(wRows, (r) => r.nurses_per_1000),
      ed4hr: avgPerf(pRows, (r) => r.ed_4hr_pct),
      wait: avgPerf(pRows, (r) => r.elective_wait_weeks),
      readm: avgPerf(pRows, (r) => r.readmission_30d_pct),
      mort: avgPerf(pRows, (r) => r.mortality_per_1000),
    };
  });

  const deaInputs = effRaw.map((r) => [
    Math.max(1, r.spend),
    Math.max(0.1, r.beds),
    Math.max(0.05, r.doctors),
    Math.max(0.1, r.nurses),
  ]);
  const deaOutputs = effRaw.map((r) => [
    Math.max(1, r.ed4hr),
    100 / Math.max(0.5, r.wait),
    Math.max(1, 100 - r.readm),
    Math.max(1, 25 - r.mort),
  ]);

  const edMin = Math.min(...effRaw.map((r) => r.ed4hr), 0);
  const edMax = Math.max(...effRaw.map((r) => r.ed4hr), 100);
  const waitMin = Math.min(...effRaw.map((r) => r.wait), 0);
  const waitMax = Math.max(...effRaw.map((r) => r.wait), 1);
  const readmMin = Math.min(...effRaw.map((r) => r.readm), 0);
  const readmMax = Math.max(...effRaw.map((r) => r.readm), 1);
  const mortMin = Math.min(...effRaw.map((r) => r.mort), 0);
  const mortMax = Math.max(...effRaw.map((r) => r.mort), 1);

  const normUp = (v: number, lo: number, hi: number) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);
  const normDown = (v: number, lo: number, hi: number) => (hi > lo ? (hi - v) / (hi - lo) : 0.5);

  const deaScoreByCountryId = new Map<number, number>();
  const efficiencyItems: EfficiencyBenchmarkItem[] = effRaw.map((r, idx) => {
    const score = effRaw.length >= 2 ? solveInputOrientedVrsDea(deaInputs, deaOutputs, idx).score : 1;
    // Peer-group VRS DEA within the same World Bank income tier
    const peerIndices = effRaw
      .map((item, j) => (item.c.income_group === r.c.income_group ? j : -1))
      .filter((j) => j >= 0);
    const peerScore =
      peerIndices.length >= 2
        ? solveInputOrientedVrsDea(
            peerIndices.map((j) => deaInputs[j]),
            peerIndices.map((j) => deaOutputs[j]),
            peerIndices.indexOf(idx),
          ).score
        : 1;

    deaScoreByCountryId.set(r.c.country_id, score);
    const composite =
      25 * normUp(r.ed4hr, edMin, edMax) +
      25 * normDown(r.wait, waitMin, waitMax) +
      25 * normDown(r.readm, readmMin, readmMax) +
      25 * normDown(r.mort, mortMin, mortMax);
    return {
      iso3: r.c.iso3,
      country_name: r.c.country_name,
      income_group: r.c.income_group,
      healthcare_model: r.c.healthcare_model,
      health_spend_per_capita_usd: Math.round(r.spend),
      beds_per_1000: round2(r.beds),
      doctors_per_1000: round2(r.doctors),
      nurses_per_1000: round2(r.nurses),
      ed_4hr_pct: round2(r.ed4hr),
      elective_wait_weeks: round2(r.wait),
      readmission_30d_pct: round2(r.readm),
      mortality_per_1000: round2(r.mort),
      dea_score: round3(score),
      peer_dea_score: round3(peerScore),
      composite_outcome_index: round2(composite),
      is_frontier: score >= 0.995,
    };
  });

  efficiencyItems.sort((a, b) => b.dea_score - a.dea_score);

  const efficiency: EfficiencyAnalysis = {
    methodology:
      'Input-oriented Variable Returns to Scale (BCC / VRS) Data Envelopment Analysis solved via exact Linear Programming Simplex with Bland anti-cycling rule, plus within-income-group peer VRS scores. VRS convexity (∑λ = 1) is mathematically required because clinical outputs (ED 4-hr %, readmission %, mortality) are bounded ratios rather than linearly scalable physical volumes.',
    inputsUsed: [
      'health_spend_per_capita_usd',
      'beds_per_1000',
      'doctors_per_1000',
      'nurses_per_1000',
    ],
    outputsUsed: [
      'ed_4hr_pct (higher is better)',
      '100 / elective_wait_weeks (shorter wait is better)',
      '100 - readmission_30d_pct (lower readmission is better)',
      '25 - mortality_per_1000 (lower crude mortality is better; caveat: not age-standardised)',
    ],
    excludedMetricsNote:
      'ICU occupancy (%) is explicitly excluded from monotonic DEA outputs/inputs because neither 0% (underutilized capacity) nor 100% (dangerous saturation) represents optimal clinical performance. Crude mortality favours younger populations—always compare peer_dea_score within identical income groups.',
    frontierCountries: efficiencyItems.filter((i) => i.is_frontier).map((i) => i.country_name),
    items: efficiencyItems,
  };

  // 3. Elective Backlog & Recovery Engine (uses full timeline for matched countries so 2019 vs 2021 vs 2024 is always exact)
  const countryWaitShifts: ElectiveBacklogAnalysis['countryWaitShifts'] = [];
  const recoveryByCountryId = new Map<
    number,
    {
      recovery_class: 'Recovered' | 'Improving' | 'Persistent Backlog' | 'Worsening';
      wait_change_2019_to_2021_pct: number;
      wait_ratio_2024_vs_2019: number;
    }
  >();

  for (const c of dataset.countries) {
    if (!matchingCountryIds.has(c.country_id)) continue;
    const allRows = perfAllByCountry.get(c.country_id) ?? [];
    const byYear = (yr: number) =>
      avgPerf(
        allRows.filter((r) => dataset.dateById.get(r.date_id)?.year === yr),
        (r) => r.elective_wait_weeks,
      );
    const w2019 = byYear(2019);
    const w2021 = byYear(2021);
    const w2023 = byYear(2023);
    const w2024 = byYear(2024);
    const deltaWeeks = w2021 - w2019;
    const deltaPct = w2019 > 0 ? (deltaWeeks / w2019) * 100 : 0;
    const ratio24 = w2019 > 0 ? w2024 / w2019 : 1;
    const yoy24 = w2023 > 0 ? ((w2024 - w2023) / w2023) * 100 : 0;
    const recClass = classifyRecovery(w2019, w2023, w2024);

    recoveryByCountryId.set(c.country_id, {
      recovery_class: recClass,
      wait_change_2019_to_2021_pct: round2(deltaPct),
      wait_ratio_2024_vs_2019: round3(ratio24),
    });

    countryWaitShifts.push({
      iso3: c.iso3,
      country_name: c.country_name,
      who_region: c.who_region,
      income_group: c.income_group,
      wait_2019: round2(w2019),
      wait_2021: round2(w2021),
      wait_2024: round2(w2024),
      delta_2019_2021_weeks: round2(deltaWeeks),
      delta_2019_2021_pct: round2(deltaPct),
      ratio_2024_vs_2019: round3(ratio24),
      yoy_2023_2024_pct: round2(yoy24),
      recovery_class: recClass,
    });
  }
  countryWaitShifts.sort((a, b) => b.delta_2019_2021_pct - a.delta_2019_2021_pct);

  const classCounts: Record<'Recovered' | 'Improving' | 'Persistent Backlog' | 'Worsening', number> = {
    Recovered: 0,
    Improving: 0,
    'Persistent Backlog': 0,
    Worsening: 0,
  };
  for (const row of countryWaitShifts) {
    classCounts[row.recovery_class]++;
  }

  // Nordic + Germany quarterly elective wait trajectory (full dataset benchmark)
  const targetIso = ['SWE', 'NOR', 'DNK', 'FIN', 'DEU'] as const;
  const isoToId = new Map<string, number>();
  for (const iso of targetIso) {
    const found = dataset.countryByIso3.get(iso);
    if (found) isoToId.set(iso, found.country_id);
  }
  const nordicGermanyQuarterly = dataset.dates.map((d) => {
    const getVal = (iso: string) => {
      const cid = isoToId.get(iso);
      if (!cid) return 0;
      const rows = (perfAllByCountry.get(cid) ?? []).filter((r) => r.date_id === d.date_id);
      return round2(avgPerf(rows, (r) => r.elective_wait_weeks));
    };
    return {
      year_quarter: d.year_quarter,
      SWE: getVal('SWE'),
      NOR: getVal('NOR'),
      DNK: getVal('DNK'),
      FIN: getVal('FIN'),
      DEU: getVal('DEU'),
    };
  });

  // UK vs EU annual elective wait comparison (always computed from full dataset for benchmark integrity)
  const ukId = dataset.countryByIso3.get('GBR')?.country_id ?? 1;
  const euIds = new Set(dataset.countries.filter((c) => c.is_eu_member).map((c) => c.country_id));
  const years = [2018, 2019, 2020, 2021, 2022, 2023, 2024];
  const ukWait2019 = avgPerf(
    (perfAllByCountry.get(ukId) ?? []).filter((r) => dataset.dateById.get(r.date_id)?.year === 2019),
    (r) => r.elective_wait_weeks,
  );
  const ukVsEuAnnual = years.map((yr) => {
    const ukRows = (perfAllByCountry.get(ukId) ?? []).filter(
      (r) => dataset.dateById.get(r.date_id)?.year === yr,
    );
    const euRows = dataset.performance.filter(
      (r) => euIds.has(r.country_id) && dataset.dateById.get(r.date_id)?.year === yr,
    );
    const ukVal = avgPerf(ukRows, (r) => r.elective_wait_weeks);
    const euVal = avgPerf(euRows, (r) => r.elective_wait_weeks);
    return {
      year: yr,
      uk_wait_weeks: round2(ukVal),
      eu_wait_weeks: round2(euVal),
      uk_vs_2019_pct: round2(ukWait2019 > 0 ? ((ukVal - ukWait2019) / ukWait2019) * 100 : 0),
      uk_minus_eu_weeks: round2(ukVal - euVal),
    };
  });

  const electiveBacklog: ElectiveBacklogAnalysis = {
    definitionSummary:
      'Recovered: 2024 wait ≤ 105% of 2019 baseline. Improving: > 105% of 2019 baseline and 2023→2024 YoY reduction > 2%. Persistent Backlog: > 105% of 2019 baseline with YoY change within ±2%. Worsening: > 105% of 2019 baseline and YoY increase > 2%.',
    countryWaitShifts,
    nordicGermanyQuarterly,
    ukVsEuAnnual,
    classCounts,
  };

  // 4. Pandemic Shock Analysis (uses matching countries across all 28 quarters for shock comparison, plus filtered quarters)
  const shockPerf = dataset.performance.filter((p) => matchingCountryIds.has(p.country_id));
  const byPhase = (phase: PandemicPhase) =>
    shockPerf.filter((p) => dataset.dateById.get(p.date_id)?.pandemic_phase === phase);

  const preRows = byPhase('Pre-Pandemic');
  const acuteRows = byPhase('Acute Pandemic');
  const postRows = byPhase('Post-Pandemic');

  const icuPreMean = avgPerf(preRows, (r) => r.icu_occupancy_pct);
  const icuAcuteMean = avgPerf(acuteRows, (r) => r.icu_occupancy_pct);
  const icuPostMean = avgPerf(postRows, (r) => r.icu_occupancy_pct);
  const icuChangePp = icuAcuteMean - icuPreMean;
  const icuRelativeChangePct = icuPreMean > 0 ? (icuChangePp / icuPreMean) * 100 : 0;

  const edPreMean = avgPerf(preRows, (r) => r.ed_4hr_pct);
  const edAcuteMean = avgPerf(acuteRows, (r) => r.ed_4hr_pct);
  const edPostMean = avgPerf(postRows, (r) => r.ed_4hr_pct);

  const respPreMean = avgPerf(preRows, (r) => r.respiratory_illness_pct);
  const respPostMean = avgPerf(postRows, (r) => r.respiratory_illness_pct);

  const quarterlySeries = dataset.dates
    .filter((d) => matchingDateIds.has(d.date_id))
    .map((d) => {
      const qRows = filteredPerf.filter((r) => r.date_id === d.date_id);
      return {
        date_id: d.date_id,
        year_quarter: d.year_quarter,
        pandemic_phase: d.pandemic_phase,
        icu_occupancy_pct: round2(avgPerf(qRows, (r) => r.icu_occupancy_pct)),
        ed_4hr_pct: round2(avgPerf(qRows, (r) => r.ed_4hr_pct)),
        respiratory_illness_pct: round2(avgPerf(qRows, (r) => r.respiratory_illness_pct)),
        excess_mortality_per_100k: round2(avgPerf(qRows, (r) => r.excess_mortality_per_100k)),
        elective_wait_weeks: round2(avgPerf(qRows, (r) => r.elective_wait_weeks)),
        health_spend_per_capita_usd: Math.round(avgPerf(qRows, (r) => r.health_spend_per_capita_usd)),
        cardiovascular_prevalence_pct: round2(avgPerf(qRows, (r) => r.cardiovascular_prevalence_pct)),
        diabetes_prevalence_pct: round2(avgPerf(qRows, (r) => r.diabetes_prevalence_pct)),
        cancer_incidence_per_100k: round2(avgPerf(qRows, (r) => r.cancer_incidence_per_100k)),
        avg_length_of_stay_days: round2(avgPerf(qRows, (r) => r.avg_length_of_stay_days)),
        readmission_30d_pct: round2(avgPerf(qRows, (r) => r.readmission_30d_pct)),
        mortality_per_1000: round2(avgPerf(qRows, (r) => r.mortality_per_1000)),
      };
    });

  // Compute trough ED and peak respiratory over all 28 quarters for matched countries
  const allQuarterMetrics = dataset.dates.map((d) => {
    const qRows = shockPerf.filter((r) => r.date_id === d.date_id);
    return {
      year_quarter: d.year_quarter,
      ed: avgPerf(qRows, (r) => r.ed_4hr_pct),
      resp: avgPerf(qRows, (r) => r.respiratory_illness_pct),
    };
  });
  const edTrough = allQuarterMetrics.reduce(
    (best, cur) => (cur.ed < best.ed ? cur : best),
    allQuarterMetrics[0] ?? { year_quarter: 'N/A', ed: 0, resp: 0 },
  );
  const respPeak = allQuarterMetrics.reduce(
    (best, cur) => (cur.resp > best.resp ? cur : best),
    allQuarterMetrics[0] ?? { year_quarter: 'N/A', ed: 0, resp: 0 },
  );

  const post2023Rows = shockPerf.filter((p) => dataset.dateById.get(p.date_id)?.year === 2023);
  const post2024Rows = shockPerf.filter((p) => dataset.dateById.get(p.date_id)?.year === 2024);
  const negExcessCount = shockPerf.filter((p) => p.excess_mortality_per_100k < 0).length;

  const countryIcuShockRanking = dataset.countries
    .filter((c) => matchingCountryIds.has(c.country_id))
    .map((c) => {
      const cRows = perfAllByCountry.get(c.country_id) ?? [];
      const cPre = cRows.filter((r) => dataset.dateById.get(r.date_id)?.pandemic_phase === 'Pre-Pandemic');
      const cAcute = cRows.filter((r) => dataset.dateById.get(r.date_id)?.pandemic_phase === 'Acute Pandemic');
      const preMean = avgPerf(cPre, (r) => r.icu_occupancy_pct);
      const acuteMean = avgPerf(cAcute, (r) => r.icu_occupancy_pct);
      // Regional spread during acute pandemic
      const bySys = new Map<number, number[]>();
      for (const r of cAcute) {
        if (!bySys.has(r.system_id)) bySys.set(r.system_id, []);
        bySys.get(r.system_id)!.push(r.icu_occupancy_pct);
      }
      const sysMeans = Array.from(bySys.values()).map(simpleMean);
      const spread = sysMeans.length > 1 ? Math.max(...sysMeans) - Math.min(...sysMeans) : 0;
      const deltaPp = acuteMean - preMean;
      return {
        iso3: c.iso3,
        country_name: c.country_name,
        pre_icu: round2(preMean),
        acute_icu: round2(acuteMean),
        delta_pp: round2(deltaPp),
        relative_pct: round2(preMean > 0 ? (deltaPp / preMean) * 100 : 0),
        regional_spread_pp: round2(spread),
      };
    })
    .sort((a, b) => b.delta_pp - a.delta_pp);

  const pandemicShock: PandemicShockAnalysis = {
    icuPreMean: round2(icuPreMean),
    icuAcuteMean: round2(icuAcuteMean),
    icuPostMean: round2(icuPostMean),
    icuChangePp: round2(icuChangePp),
    icuRelativeChangePct: round2(icuRelativeChangePct),
    edPreMean: round2(edPreMean),
    edAcuteMean: round2(edAcuteMean),
    edPostMean: round2(edPostMean),
    edTroughQuarter: edTrough.year_quarter,
    edTroughValue: round2(edTrough.ed),
    edDeltaFromPreToPostPp: round2(edPostMean - edPreMean),
    respiratoryPreMean: round2(respPreMean),
    respiratoryPeakQuarter: respPeak.year_quarter,
    respiratoryPeakValue: round2(respPeak.resp),
    respiratoryPostMean: round2(respPostMean),
    respiratoryReturnedToBaseline: Math.abs(respPostMean - respPreMean) <= 0.35,
    excessMortalityAcuteMean: round2(avgPerf(acuteRows, (r) => r.excess_mortality_per_100k)),
    excessMortalityPost2023Mean: round2(avgPerf(post2023Rows, (r) => r.excess_mortality_per_100k)),
    excessMortality2024PartialMean: round2(avgPerf(post2024Rows, (r) => r.excess_mortality_per_100k)),
    negativeExcessMortalitySharePct: round2(
      shockPerf.length > 0 ? (negExcessCount / shockPerf.length) * 100 : 0,
    ),
    quarterlySeries,
    countryIcuShockRanking,
    caveats: [
      '2024 excess_mortality_per_100k figures are partial-year estimates and should not be compared directly as full-year totals.',
      'Negative excess mortality values indicate quarterly mortality fell below the historical baseline (not data errors).',
      'mortality_per_1000, cardiovascular_prevalence_pct, and cancer_incidence_per_100k are crude all-age rates; diabetes_prevalence_pct is age-adjusted (20–79).',
    ],
  };

  // 5. Workforce Intelligence (uses filtered countries across all 7 years + exact 1,484 or filtered n correlation)
  const workMatching = dataset.workforce.filter((w) => matchingCountryIds.has(w.country_id));
  const annualTrend = years.map((yr) => {
    const rows = workMatching.filter((w) => w.survey_year === yr);
    return {
      year: yr,
      burnout_index: round2(avgWork(rows, (r) => r.burnout_index)),
      vacancy_rate_pct: round2(avgWork(rows, (r) => r.vacancy_rate_pct)),
      doctors_per_1000: round2(avgWork(rows, (r) => r.doctors_per_1000)),
      nurses_per_1000: round2(avgWork(rows, (r) => r.nurses_per_1000)),
      international_recruit_pct: round2(avgWork(rows, (r) => r.international_recruit_pct)),
    };
  });

  const peakBurnout = annualTrend.reduce(
    (best, cur) => (cur.burnout_index > best.burnout_index ? cur : best),
    annualTrend[0] ?? { year: 2022, burnout_index: 0 },
  );

  // Correlation on filtered workforce observations (when unfiltered, n = 1,484 exact region-year pairs)
  const corrRows = filteredWork.length > 2 ? filteredWork : workMatching;
  const vacArr = corrRows.map((r) => r.vacancy_rate_pct);
  const burnArr = corrRows.map((r) => r.burnout_index);
  const pearsonR = computePearson(vacArr, burnArr);
  const spearmanRho = computeSpearman(vacArr, burnArr);
  const pVal = computeCorrelationPValue(pearsonR, corrRows.length);
  const pValDisplay = pVal < 0.0001 ? 'p < 0.0001' : `p = ${pVal.toFixed(4)}`;

  const highIncomeIds = new Set(
    dataset.countries.filter((c) => c.income_group === 'High income').map((c) => c.country_id),
  );
  const ukVsEuWorkAnnual = years.map((yr) => {
    const ukW = dataset.workforce.filter((w) => w.country_id === ukId && w.survey_year === yr);
    const euW = dataset.workforce.filter((w) => euIds.has(w.country_id) && w.survey_year === yr);
    const hiW = dataset.workforce.filter((w) => highIncomeIds.has(w.country_id) && w.survey_year === yr);
    return {
      year: yr,
      uk_vacancy_pct: round2(avgWork(ukW, (r) => r.vacancy_rate_pct)),
      eu_vacancy_pct: round2(avgWork(euW, (r) => r.vacancy_rate_pct)),
      uk_burnout: round2(avgWork(ukW, (r) => r.burnout_index)),
      eu_burnout: round2(avgWork(euW, (r) => r.burnout_index)),
      high_income_burnout: round2(avgWork(hiW, (r) => r.burnout_index)),
    };
  });

  const row2022 = ukVsEuWorkAnnual.find((r) => r.year === 2022);
  const row2024 = ukVsEuWorkAnnual.find((r) => r.year === 2024);
  const ukPost2022BurnoutChange = round2((row2024?.uk_burnout ?? 0) - (row2022?.uk_burnout ?? 0));
  const highIncomePost2022BurnoutChange = round2(
    (row2024?.high_income_burnout ?? 0) - (row2022?.high_income_burnout ?? 0),
  );

  // Scatter points (keep up to 450 deterministic stratified points for responsive browser rendering while stats use 100% of rows)
  const scatterStride = Math.max(1, Math.floor(corrRows.length / 420));
  const scatterSample = corrRows
    .filter((_, idx) => idx % scatterStride === 0)
    .map((w) => {
      const sys = dataset.systemById.get(w.system_id);
      const c = dataset.countryById.get(w.country_id);
      return {
        system_code: sys?.system_code ?? `SYS-${w.system_id}`,
        country_name: c?.country_name ?? 'Unknown',
        iso3: c?.iso3 ?? 'UNK',
        income_group: c?.income_group ?? 'Unknown',
        survey_year: w.survey_year,
        vacancy_rate_pct: round2(w.vacancy_rate_pct),
        burnout_index: round2(w.burnout_index),
        doctors_per_1000: round2(w.doctors_per_1000),
        nurses_per_1000: round2(w.nurses_per_1000),
      };
    });

  // 6. Regional Detail Rows (all 212 or filtered fictional regions)
  const latestYear = Math.max(...(filteredWork.map((w) => w.survey_year).length ? filteredWork.map((w) => w.survey_year) : [2024]));
  const latestWorkBySys = new Map<number, WorkforceRow>();
  for (const w of dataset.workforce) {
    if (w.survey_year === latestYear) latestWorkBySys.set(w.system_id, w);
  }
  const latestVacP75 = percentile(
    Array.from(latestWorkBySys.values()).map((w) => w.vacancy_rate_pct),
    0.75,
  );
  const latestBurnP75 = percentile(
    Array.from(latestWorkBySys.values()).map((w) => w.burnout_index),
    0.75,
  );

  const perfBySys = new Map<number, PerformanceRow[]>();
  for (const p of filteredPerf) {
    if (!perfBySys.has(p.system_id)) perfBySys.set(p.system_id, []);
    perfBySys.get(p.system_id)!.push(p);
  }
  const workBySys = new Map<number, WorkforceRow[]>();
  for (const w of filteredWork) {
    if (!workBySys.has(w.system_id)) workBySys.set(w.system_id, []);
    workBySys.get(w.system_id)!.push(w);
  }

  const regions: RegionDetailRow[] = filteredSystems.map((s) => {
    const c = dataset.countryById.get(s.country_id)!;
    const pRows = perfBySys.get(s.system_id) ?? [];
    const wRows = workBySys.get(s.system_id) ?? [latestWorkBySys.get(s.system_id)].filter(Boolean) as WorkforceRow[];
    const lw = latestWorkBySys.get(s.system_id);
    const vac = simpleMean(wRows.map((r) => r.vacancy_rate_pct));
    const burn = simpleMean(wRows.map((r) => r.burnout_index));
    return {
      system_id: s.system_id,
      system_code: s.system_code,
      system_name: s.system_name,
      country_id: s.country_id,
      iso3: c.iso3,
      country_name: c.country_name,
      area_type: s.area_type,
      population_thousands: s.population_thousands,
      hospitals_count: s.hospitals_count,
      icu_occupancy_pct: round2(simpleMean(pRows.map((r) => r.icu_occupancy_pct))),
      ed_4hr_pct: round2(simpleMean(pRows.map((r) => r.ed_4hr_pct))),
      elective_wait_weeks: round2(simpleMean(pRows.map((r) => r.elective_wait_weeks))),
      beds_per_1000: round2(simpleMean(pRows.map((r) => r.beds_per_1000))),
      health_spend_per_capita_usd: Math.round(simpleMean(pRows.map((r) => r.health_spend_per_capita_usd))),
      doctors_per_1000: round2(simpleMean(wRows.map((r) => r.doctors_per_1000))),
      nurses_per_1000: round2(simpleMean(wRows.map((r) => r.nurses_per_1000))),
      vacancy_rate_pct: round2(vac),
      burnout_index: round2(burn),
      high_risk_flag:
        (lw?.vacancy_rate_pct ?? vac) >= latestVacP75 && (lw?.burnout_index ?? burn) >= latestBurnP75,
    };
  });

  const highRiskRegionsLatest = regions
    .filter((r) => r.high_risk_flag)
    .sort((a, b) => b.burnout_index + b.vacancy_rate_pct - (a.burnout_index + a.vacancy_rate_pct))
    .slice(0, 25);

  const workforce: WorkforceAnalysis = {
    totalRegionYearPairs: corrRows.length,
    annualTrend,
    peakBurnoutYear: peakBurnout.year,
    peakBurnoutValue: peakBurnout.burnout_index,
    pearsonR: round3(pearsonR),
    spearmanRho: round3(spearmanRho),
    pValueDisplay: pValDisplay,
    pValueNumeric: pVal,
    sampleSize: corrRows.length,
    correlationCaveat:
      'Association measured across annual Q4 region-year observations. Correlation does not prove direct causation—shared pandemic demand shocks and funding constraints influence both vacancies and burnout simultaneously.',
    ukVsEuAnnual: ukVsEuWorkAnnual,
    ukPost2022BurnoutChange,
    highIncomePost2022BurnoutChange,
    scatterSample,
    highRiskRegionsLatest,
  };

  // 7. Country Snapshots (32 or filtered countries)
  const countries: CountrySnapshot[] = dataset.countries
    .filter((c) => matchingCountryIds.has(c.country_id))
    .map((c) => {
      const pRows = perfByCountry.get(c.country_id) ?? [];
      const wRows = workByCountry.get(c.country_id) ?? workAllByCountry.get(c.country_id) ?? [];
      const cSys = dataset.systems.filter((s) => s.country_id === c.country_id);
      const rec = recoveryByCountryId.get(c.country_id) ?? {
        recovery_class: 'Persistent Backlog' as const,
        wait_change_2019_to_2021_pct: 0,
        wait_ratio_2024_vs_2019: 1,
      };
      return {
        country_id: c.country_id,
        iso3: c.iso3,
        country_name: c.country_name,
        who_region: c.who_region,
        income_group: c.income_group,
        healthcare_model: c.healthcare_model,
        is_oecd_member: c.is_oecd_member,
        is_eu_member: c.is_eu_member,
        population_millions: c.population_millions,
        regions_count: cSys.length,
        hospitals_total: cSys.reduce((acc, s) => acc + s.hospitals_count, 0),
        icu_occupancy_pct: round2(avgPerf(pRows, (r) => r.icu_occupancy_pct)),
        ed_4hr_pct: round2(avgPerf(pRows, (r) => r.ed_4hr_pct)),
        elective_wait_weeks: round2(avgPerf(pRows, (r) => r.elective_wait_weeks)),
        excess_mortality_per_100k: round2(avgPerf(pRows, (r) => r.excess_mortality_per_100k)),
        mortality_per_1000: round2(avgPerf(pRows, (r) => r.mortality_per_1000)),
        readmission_30d_pct: round2(avgPerf(pRows, (r) => r.readmission_30d_pct)),
        beds_per_1000: round2(avgPerf(pRows, (r) => r.beds_per_1000)),
        avg_length_of_stay_days: round2(avgPerf(pRows, (r) => r.avg_length_of_stay_days)),
        respiratory_illness_pct: round2(avgPerf(pRows, (r) => r.respiratory_illness_pct)),
        cardiovascular_prevalence_pct: round2(avgPerf(pRows, (r) => r.cardiovascular_prevalence_pct)),
        diabetes_prevalence_pct: round2(avgPerf(pRows, (r) => r.diabetes_prevalence_pct)),
        cancer_incidence_per_100k: round2(avgPerf(pRows, (r) => r.cancer_incidence_per_100k)),
        health_spend_per_capita_usd: Math.round(avgPerf(pRows, (r) => r.health_spend_per_capita_usd)),
        doctors_per_1000: round2(avgWork(wRows, (r) => r.doctors_per_1000)),
        nurses_per_1000: round2(avgWork(wRows, (r) => r.nurses_per_1000)),
        vacancy_rate_pct: round2(avgWork(wRows, (r) => r.vacancy_rate_pct)),
        burnout_index: round2(avgWork(wRows, (r) => r.burnout_index)),
        international_recruit_pct: round2(avgWork(wRows, (r) => r.international_recruit_pct)),
        efficiency_score: round3(deaScoreByCountryId.get(c.country_id) ?? 0),
        recovery_class: rec.recovery_class,
        wait_change_2019_to_2021_pct: rec.wait_change_2019_to_2021_pct,
        wait_ratio_2024_vs_2019: rec.wait_ratio_2024_vs_2019,
      };
    });

  return {
    disclosure: SYNTHETIC_DISCLOSURE,
    appliedFilter: { ...filter, aggregationMode: aggMode },
    kpis,
    countries,
    regions,
    pandemicShock,
    electiveBacklog,
    workforce,
    efficiency,
  };
}
