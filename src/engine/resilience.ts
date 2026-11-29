import { SYNTHETIC_SOURCE_BANNER } from './dataDictionary.ts';
import type {
  AnalyticsFilter,
  PandemicPhase,
  PerformanceRow,
  StarSchemaDataset,
  WorkforceRow,
} from './types.ts';

export interface ResilienceWeights {
  urgentCare: number; // ed_4hr_pct
  electiveBacklog: number; // elective_wait_weeks (inverted)
  criticalCare: number; // readmission_30d_pct (inverted; quality proxy)
  workforceStability: number; // vacancy_rate_pct + burnout_index (inverted)
}

export const DEFAULT_RESILIENCE_WEIGHTS: ResilienceWeights = {
  urgentCare: 25,
  electiveBacklog: 25,
  criticalCare: 25,
  workforceStability: 25,
};

export interface CountryResilienceScore {
  iso3: string;
  country_name: string;
  who_region: string;
  income_group: string;
  healthcare_model: string;
  overallScore: number;
  equalWeightScore: number;
  rank: number;
  equalWeightRank: number;
  rankShift: number;
  pillars: {
    urgentCare: number | null;
    electiveBacklog: number | null;
    criticalCare: number | null;
    workforceStability: number | null;
  };
  rawMetrics2024: {
    ed4hrPct: number | null;
    electiveWaitWeeks: number | null;
    icuOccupancyPct: number | null;
    readmission30dPct: number | null;
    vacancyRatePct: number | null;
    burnoutIndex: number | null;
  };
  trajectoryByPhase: Record<PandemicPhase, number | null>;
  deltaPreToPost: number | null;
  missingPillarsCount: number;
}

export interface ResilienceScorePayload {
  indicatorLabel: string;
  disclosure: string;
  methodologyNote: string;
  excludedMetricsRationale: string;
  missingDataRule: string;
  appliedWeightsPct: ResilienceWeights;
  normalizationBounds: {
    ed4hrPct: [number, number];
    electiveWaitWeeks: [number, number];
    readmission30dPct: [number, number];
    vacancyRatePct: [number, number];
    burnoutIndex: [number, number];
  };
  annualGlobalTrajectory: Array<{
    year: number;
    overallScore: number;
    urgentCare: number;
    electiveBacklog: number;
    criticalCare: number;
    workforceStability: number;
  }>;
  phaseGlobalSummary: Array<{
    phase: PandemicPhase;
    overallScore: number;
    urgentCare: number;
    electiveBacklog: number;
    criticalCare: number;
    workforceStability: number;
  }>;
  countries: CountryResilienceScore[];
  sensitivitySummary: {
    maxAbsRankShift: number;
    meanAbsRankShift: number;
    top5OverlapWithEqualWeight: number;
    interpretation: string;
  };
}

function round1(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(1)) : 0;
}

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normScore(value: number | null, bounds: [number, number], higherIsBetter: boolean): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const [minVal, maxVal] = bounds;
  if (maxVal - minVal < 1e-9) return 50;
  const ratio = clamp((value - minVal) / (maxVal - minVal), 0, 1);
  return round1((higherIsBetter ? ratio : 1 - ratio) * 100);
}

function weightedMean(items: Array<{ value: number; weight: number }>): number | null {
  let num = 0;
  let den = 0;
  for (const item of items) {
    if (!Number.isFinite(item.value) || !Number.isFinite(item.weight) || item.weight <= 0) continue;
    num += item.value * item.weight;
    den += item.weight;
  }
  return den > 0 ? num / den : null;
}

export function normalizeWeights(raw?: Partial<ResilienceWeights>): ResilienceWeights {
  const u = Math.max(0, Number(raw?.urgentCare ?? DEFAULT_RESILIENCE_WEIGHTS.urgentCare) || 0);
  const e = Math.max(0, Number(raw?.electiveBacklog ?? DEFAULT_RESILIENCE_WEIGHTS.electiveBacklog) || 0);
  const c = Math.max(0, Number(raw?.criticalCare ?? DEFAULT_RESILIENCE_WEIGHTS.criticalCare) || 0);
  const w = Math.max(0, Number(raw?.workforceStability ?? DEFAULT_RESILIENCE_WEIGHTS.workforceStability) || 0);
  const sum = u + e + c + w;
  if (sum <= 0) return { ...DEFAULT_RESILIENCE_WEIGHTS };
  return {
    urgentCare: round1((u / sum) * 100),
    electiveBacklog: round1((e / sum) * 100),
    criticalCare: round1((c / sum) * 100),
    workforceStability: round1((w / sum) * 100),
  };
}

function combinePillars(
  pillars: {
    urgentCare: number | null;
    electiveBacklog: number | null;
    criticalCare: number | null;
    workforceStability: number | null;
  },
  weights: ResilienceWeights,
): { score: number; missingCount: number } {
  const entries: Array<{ val: number | null; weight: number }> = [
    { val: pillars.urgentCare, weight: weights.urgentCare },
    { val: pillars.electiveBacklog, weight: weights.electiveBacklog },
    { val: pillars.criticalCare, weight: weights.criticalCare },
    { val: pillars.workforceStability, weight: weights.workforceStability },
  ];
  let weightedSum = 0;
  let activeWeight = 0;
  let missingCount = 0;
  for (const e of entries) {
    if (e.val === null) {
      missingCount++;
      continue;
    }
    weightedSum += e.val * e.weight;
    activeWeight += e.weight;
  }
  if (activeWeight <= 0) return { score: 0, missingCount };
  return { score: round1(weightedSum / activeWeight), missingCount };
}

function computeBounds(values: number[]): [number, number] {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return [0, 100];
  let min = valid[0];
  let max = valid[0];
  for (const v of valid) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [round2(min), round2(max)];
}

export function computeResilienceScores(
  dataset: StarSchemaDataset,
  filter: AnalyticsFilter = {},
  customWeights?: Partial<ResilienceWeights>,
): ResilienceScorePayload {
  const weights = normalizeWeights(customWeights);
  const usePopWeight = (filter.aggregationMode ?? 'population_weighted') === 'population_weighted';

  // Fixed reference normalization bounds computed across full panel so scores remain comparable over time (2018-2024).
  // ICU occupancy is deliberately excluded: low and high occupancy can both be undesirable, and the supplied data
  // cannot establish a clinically valid target band. Occupancy remains visible as an observed pressure indicator.
  const bounds = {
    ed4hrPct: computeBounds(dataset.performance.map((r) => r.ed_4hr_pct)),
    electiveWaitWeeks: computeBounds(dataset.performance.map((r) => r.elective_wait_weeks)),
    readmission30dPct: computeBounds(dataset.performance.map((r) => r.readmission_30d_pct)),
    vacancyRatePct: computeBounds(dataset.workforce.map((r) => r.vacancy_rate_pct)),
    burnoutIndex: computeBounds(dataset.workforce.map((r) => r.burnout_index)),
  };

  const matchingCountries = dataset.countries.filter((c) => {
    if (filter.countryIds?.length && !filter.countryIds.includes(c.country_id)) return false;
    if (filter.whoRegions?.length && !filter.whoRegions.includes(c.who_region)) return false;
    if (filter.incomeGroups?.length && !filter.incomeGroups.includes(c.income_group)) return false;
    if (filter.healthcareModels?.length && !filter.healthcareModels.includes(c.healthcare_model)) return false;
    if (filter.oecdOnly && !c.is_oecd_member) return false;
    if (filter.euOnly && !c.is_eu_member) return false;
    return true;
  });
  const countryIdSet = new Set(matchingCountries.map((c) => c.country_id));

  const matchingSystemIds = new Set(
    dataset.systems
      .filter((s) => {
        if (!countryIdSet.has(s.country_id)) return false;
        if (filter.areaTypes?.length && !filter.areaTypes.includes(s.area_type)) return false;
        return true;
      })
      .map((s) => s.system_id),
  );

  const perfWeight = (r: PerformanceRow) =>
    usePopWeight ? dataset.systemById.get(r.system_id)?.population_thousands ?? 1 : 1;
  const workWeight = (r: WorkforceRow) =>
    usePopWeight ? dataset.systemById.get(r.system_id)?.population_thousands ?? 1 : 1;

  const evaluateRows = (perfRows: PerformanceRow[], workRows: WorkforceRow[]) => {
    const ed = weightedMean(perfRows.map((r) => ({ value: r.ed_4hr_pct, weight: perfWeight(r) })));
    const wait = weightedMean(perfRows.map((r) => ({ value: r.elective_wait_weeks, weight: perfWeight(r) })));
    const icu = weightedMean(perfRows.map((r) => ({ value: r.icu_occupancy_pct, weight: perfWeight(r) })));
    const readm = weightedMean(perfRows.map((r) => ({ value: r.readmission_30d_pct, weight: perfWeight(r) })));
    const vac = weightedMean(workRows.map((r) => ({ value: r.vacancy_rate_pct, weight: workWeight(r) })));
    const burn = weightedMean(workRows.map((r) => ({ value: r.burnout_index, weight: workWeight(r) })));

    const urgentCare = normScore(ed, bounds.ed4hrPct, true);
    const electiveBacklog = normScore(wait, bounds.electiveWaitWeeks, false);
    const readmSub = normScore(readm, bounds.readmission30dPct, false);
    const criticalCare = readmSub;

    const vacSub = normScore(vac, bounds.vacancyRatePct, false);
    const burnSub = normScore(burn, bounds.burnoutIndex, false);
    const workforceStability =
      vacSub !== null && burnSub !== null
        ? round1((vacSub + burnSub) / 2)
        : vacSub ?? burnSub;

    return {
      raw: {
        ed4hrPct: ed !== null ? round2(ed) : null,
        electiveWaitWeeks: wait !== null ? round2(wait) : null,
        icuOccupancyPct: icu !== null ? round2(icu) : null,
        readmission30dPct: readm !== null ? round2(readm) : null,
        vacancyRatePct: vac !== null ? round2(vac) : null,
        burnoutIndex: burn !== null ? round2(burn) : null,
      },
      pillars: {
        urgentCare,
        electiveBacklog,
        criticalCare,
        workforceStability,
      },
    };
  };

  const latestYear = Math.max(...dataset.dates.map((d) => d.year));
  const phases: PandemicPhase[] = ['Pre-Pandemic', 'Acute Pandemic', 'Recovery', 'Post-Pandemic'];

  const scopedPerf = dataset.performance.filter((r) => matchingSystemIds.has(r.system_id));
  const scopedWork = dataset.workforce.filter((r) => matchingSystemIds.has(r.system_id));

  // Country-level latest-year + phase-by-phase resilience
  const rawCountryRows = matchingCountries.map((country) => {
    const cPerf = scopedPerf.filter((r) => r.country_id === country.country_id);
    const cWork = scopedWork.filter((r) => r.country_id === country.country_id);

    const latestPerf = cPerf.filter((r) => dataset.dateById.get(r.date_id)?.year === latestYear);
    const latestWork = cWork.filter((r) => r.survey_year === latestYear);
    const latestEval = evaluateRows(latestPerf, latestWork);
    const weighted = combinePillars(latestEval.pillars, weights);
    const equal = combinePillars(latestEval.pillars, DEFAULT_RESILIENCE_WEIGHTS);

    const trajectoryByPhase: Record<PandemicPhase, number | null> = {
      'Pre-Pandemic': null,
      'Acute Pandemic': null,
      Recovery: null,
      'Post-Pandemic': null,
    };

    for (const phase of phases) {
      const pPerf = cPerf.filter((r) => dataset.dateById.get(r.date_id)?.pandemic_phase === phase);
      const pWork = cWork.filter((r) => dataset.dateById.get(r.date_id)?.pandemic_phase === phase);
      if (pPerf.length > 0 || pWork.length > 0) {
        const ev = evaluateRows(pPerf, pWork);
        trajectoryByPhase[phase] = combinePillars(ev.pillars, weights).score;
      }
    }

    const preScore = trajectoryByPhase['Pre-Pandemic'];
    const postScore = trajectoryByPhase['Post-Pandemic'];

    return {
      iso3: country.iso3,
      country_name: country.country_name,
      who_region: country.who_region,
      income_group: country.income_group,
      healthcare_model: country.healthcare_model,
      overallScore: weighted.score,
      equalWeightScore: equal.score,
      pillars: latestEval.pillars,
      rawMetrics2024: latestEval.raw,
      trajectoryByPhase,
      deltaPreToPost: preScore !== null && postScore !== null ? round1(postScore - preScore) : null,
      missingPillarsCount: weighted.missingCount,
    };
  });

  // Compute equal-weight ranks for sensitivity comparison
  const equalSorted = [...rawCountryRows].sort((a, b) => b.equalWeightScore - a.equalWeightScore);
  const equalRankByIso = new Map<string, number>();
  equalSorted.forEach((c, idx) => equalRankByIso.set(c.iso3, idx + 1));

  // Sort by user-weighted score
  const weightedSorted = [...rawCountryRows].sort((a, b) => b.overallScore - a.overallScore);
  const countries: CountryResilienceScore[] = weightedSorted.map((c, idx) => {
    const rank = idx + 1;
    const equalWeightRank = equalRankByIso.get(c.iso3) ?? rank;
    return {
      ...c,
      rank,
      equalWeightRank,
      rankShift: equalWeightRank - rank, // positive = moved UP under custom weights
    };
  });

  // Sensitivity metrics
  const absShifts = countries.map((c) => Math.abs(c.rankShift));
  const maxAbsRankShift = absShifts.length > 0 ? Math.max(...absShifts) : 0;
  const meanAbsRankShift =
    absShifts.length > 0 ? round2(absShifts.reduce((a, b) => a + b, 0) / absShifts.length) : 0;
  const top5Equal = new Set(equalSorted.slice(0, 5).map((c) => c.iso3));
  const top5OverlapWithEqualWeight = countries
    .slice(0, 5)
    .filter((c) => top5Equal.has(c.iso3)).length;

  const isDefaultWeight =
    Math.abs(weights.urgentCare - 25) < 0.2 &&
    Math.abs(weights.electiveBacklog - 25) < 0.2 &&
    Math.abs(weights.criticalCare - 25) < 0.2 &&
    Math.abs(weights.workforceStability - 25) < 0.2;

  const sensitivityInterpretation = isDefaultWeight
    ? 'Baseline equal weights (25% per pillar) active. Adjust any pillar weight to inspect rank stability and sensitivity.'
    : maxAbsRankShift <= 2
    ? `High rank stability: changing pillar weights produced a max shift of ${maxAbsRankShift} position(s) (mean ${meanAbsRankShift}), with ${top5OverlapWithEqualWeight}/5 overlap in the top 5.`
    : `Moderate-to-high sensitivity: changing pillar weights shifted rankings by up to ${maxAbsRankShift} positions (mean ${meanAbsRankShift}), with ${top5OverlapWithEqualWeight}/5 top-5 overlap — confirming that priorities materially affect relative standings.`;

  // Annual trajectory across 2018-2024
  const years = Array.from(new Set(dataset.dates.map((d) => d.year))).sort((a, b) => a - b);
  const annualGlobalTrajectory = years.map((year) => {
    const yPerf = scopedPerf.filter((r) => dataset.dateById.get(r.date_id)?.year === year);
    const yWork = scopedWork.filter((r) => r.survey_year === year);
    const ev = evaluateRows(yPerf, yWork);
    const comb = combinePillars(ev.pillars, weights);
    return {
      year,
      overallScore: comb.score,
      urgentCare: ev.pillars.urgentCare ?? 0,
      electiveBacklog: ev.pillars.electiveBacklog ?? 0,
      criticalCare: ev.pillars.criticalCare ?? 0,
      workforceStability: ev.pillars.workforceStability ?? 0,
    };
  });

  // Phase summary
  const phaseGlobalSummary = phases.map((phase) => {
    const pPerf = scopedPerf.filter((r) => dataset.dateById.get(r.date_id)?.pandemic_phase === phase);
    const pWork = scopedWork.filter((r) => dataset.dateById.get(r.date_id)?.pandemic_phase === phase);
    const ev = evaluateRows(pPerf, pWork);
    const comb = combinePillars(ev.pillars, weights);
    return {
      phase,
      overallScore: comb.score,
      urgentCare: ev.pillars.urgentCare ?? 0,
      electiveBacklog: ev.pillars.electiveBacklog ?? 0,
      criticalCare: ev.pillars.criticalCare ?? 0,
      workforceStability: ev.pillars.workforceStability ?? 0,
    };
  });

  return {
    indicatorLabel:
      'MEDPULSE Healthcare Resilience Score — Analytical Indicator (developed by MEDPULSE AI; NOT an official WHO, OECD, or international index)',
    disclosure: SYNTHETIC_SOURCE_BANNER,
    methodologyNote:
      'Composite 0–100 score built from 4 operational pillars using fixed full-panel min-max bounds (2018–2024): (1) Urgent Care Access (ED 4hr %, higher is better), (2) Elective Backlog Resilience (wait weeks, lower is better), (3) Acute-Care Quality Proxy (30-day readmission %, lower is better), and (4) Workforce Stability (vacancy and burnout, lower is better). ICU occupancy remains visible as an observed pressure metric but is excluded from scoring because both very low and very high values can be problematic and this synthetic dataset provides no defensible universal target band. The readmission-only pillar is a limited quality proxy, not a direct measure of ICU capability.',
    excludedMetricsRationale:
      'Crude all-cause mortality (not age-adjusted), recorded cancer incidence (confounded by screening/registry capacity), physical beds (not equivalent to staffed beds), and health spending (an input rather than a resilience outcome) are intentionally excluded to prevent double-counting and demographic/detection bias.',
    missingDataRule:
      'If any pillar is unavailable for a filtered period (e.g., Q1–Q3 window lacking annual Q4 workforce data), remaining active pillar weights are renormalized proportionally to 100% — missing pillars are never imputed as zero.',
    appliedWeightsPct: weights,
    normalizationBounds: bounds,
    annualGlobalTrajectory,
    phaseGlobalSummary,
    countries,
    sensitivitySummary: {
      maxAbsRankShift,
      meanAbsRankShift,
      top5OverlapWithEqualWeight,
      interpretation: sensitivityInterpretation,
    },
  };
}
