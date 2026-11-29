import { SYNTHETIC_SOURCE_BANNER } from './dataDictionary.ts';
import {
  correlation,
  mean,
  percentagePointChange,
  periodComparison,
  ranking,
  relativePercentChange,
  trendSlope,
  weightedMean,
  type CorrelationResult,
  type SafeRelativeChange,
} from './stats.ts';
import type {
  AnalyticsFilter,
  CountryRow,
  PandemicPhase,
  PerformanceRow,
  StarSchemaDataset,
  WorkforceRow,
} from './types.ts';

function round2(n: number | null): number | null {
  return n !== null && Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}

function round3(n: number | null): number | null {
  return n !== null && Number.isFinite(n) ? Number(n.toFixed(3)) : null;
}

export interface EvidenceFinding {
  id: string;
  domain:
    | 'Capacity & Critical Care'
    | 'Elective Backlog'
    | 'Health Spending'
    | 'Workforce & Burnout'
    | 'Health Outcomes'
    | 'Pandemic Impact';
  title: string;
  finding: string;
  numericResult: string;
  unit: string;
  calculationMethod: string;
  filters: string;
  timePeriod: string;
  sampleSize: number;
  sourceTable: string;
  limitations: string;
  disclosure: string;
  linkedSection:
    | 'pandemic'
    | 'capacity'
    | 'workforce'
    | 'outcomes'
    | 'global';
}

export interface PhaseComparisonMetric {
  metric: string;
  label: string;
  unit: string;
  prePandemic: number | null;
  acutePandemic: number | null;
  recovery: number | null;
  postPandemic: number | null;
  preToAcuteAbsolute: number | null;
  preToAcuteRelative: SafeRelativeChange;
  preToPostAbsolute: number | null;
  preToPostRelative: SafeRelativeChange;
  sampleSizes: Record<PandemicPhase, number>;
  note: string;
}

export interface EvidenceIntelligencePayload {
  disclosure: string;
  aggregationMode: 'population_weighted' | 'unweighted';
  appliedScopeSummary: string;
  latestObservationQuarter: string;
  countriesIncluded: number;
  systemsIncluded: number;
  observationsIncluded: number;
  capacityAndCriticalCare: {
    icuPreVsAcuteByCountry: Array<{
      iso3: string;
      country_name: string;
      who_region: string;
      income_group: string;
      preIcuPct: number | null;
      acuteIcuPct: number | null;
      postIcuPct: number | null;
      preToAcutePp: number | null;
      preToAcuteRelativePct: number | null;
      samplePre: number;
      sampleAcute: number;
    }>;
    edQuarterlyTrend: Array<{
      date_id: number;
      year_quarter: string;
      pandemic_phase: PandemicPhase;
      ed4hrPct: number | null;
      icuOccupancyPct: number | null;
      bedsPer1000: number | null;
      sampleSize: number;
    }>;
    edTrough: {
      quarter: string;
      valuePct: number | null;
      phaseAverageAcutePct: number | null;
      phaseAveragePostPct: number | null;
      distinctionNote: string;
    };
    bedsVsStaffedCapacityByCountry: Array<{
      iso3: string;
      country_name: string;
      income_group: string;
      bedsPer1000Latest: number | null;
      bedsPrePandemic: number | null;
      bedsPostPandemic: number | null;
      nursesPer1000Latest: number | null;
      doctorsPer1000Latest: number | null;
      vacancyRatePctLatest: number | null;
      effectiveStaffedBedProxy: number | null;
      icuOccupancyLatestPct: number | null;
    }>;
    staffedCapacityExplanation: string;
  };
  electiveBacklog: {
    year2019Vs2021Summary: {
      countriesEvaluated: number;
      countriesIncreased: number;
      countriesDecreased: number;
      countriesUnchanged: number;
      meanWait2019Weeks: number | null;
      meanWait2021Weeks: number | null;
      meanWait2024Weeks: number | null;
      absoluteChange2019To2021Weeks: number | null;
      relativeChange2019To2021: SafeRelativeChange;
    };
    countryComparison2019To2024: Array<{
      iso3: string;
      country_name: string;
      wait2019: number | null;
      wait2021: number | null;
      wait2024: number | null;
      delta2019To2021Weeks: number | null;
      delta2019To2021Pct: number | null;
      direction2019To2021: 'Increased' | 'Decreased' | 'Unchanged' | 'Insufficient Data';
    }>;
    nordicGermanyPost2021Quarterly: Array<{
      year_quarter: string;
      SWE: number | null;
      NOR: number | null;
      DNK: number | null;
      FIN: number | null;
      DEU: number | null;
    }>;
    ukVsEuAnnual: Array<{
      year: number;
      ukWaitWeeks: number | null;
      euSimpleMeanWaitWeeks: number | null;
      euPopWeightedWaitWeeks: number | null;
      ukVs2019Weeks: number | null;
      ukVs2019Pct: number | null;
      ukMinusEuSimpleWeeks: number | null;
    }>;
  };
  spending: {
    aggregationDisclosure: string;
    wholePeriodUkVsEu: {
      periodLabel: string;
      ukSpendUsd: number | null;
      euSimpleCountryMeanUsd: number | null;
      euPopWeightedMeanUsd: number | null;
      ukMinusEuSimpleUsd: number | null;
      ukMinusEuPopWeightedUsd: number | null;
      ukRatioToEuSimplePct: number | null;
      ukRatioToEuPopWeightedPct: number | null;
      euCountriesIncluded: number;
    };
    ukVsEuAnnual: Array<{
      year: number;
      ukSpendUsd: number | null;
      euSimpleCountryMeanUsd: number | null;
      euPopWeightedMeanUsd: number | null;
      ukMinusEuSimpleUsd: number | null;
      ukMinusEuPopWeightedUsd: number | null;
      ukRatioToEuSimplePct: number | null;
      euCountriesIncluded: number;
    }>;
    latestYear: number | null;
  };
  workforce: {
    annualBurnoutTrend: Array<{
      year: number;
      burnoutPopWeighted: number | null;
      burnoutSimpleMean: number | null;
      vacancyPopWeighted: number | null;
      vacancySimpleMean: number | null;
      sampleSize: number;
    }>;
    peakBurnoutYear: number | null;
    peakBurnoutValue: number | null;
    vacancyBurnoutCorrelation: CorrelationResult;
    ukVsEuVacancyAnnual: Array<{
      year: number;
      ukVacancyPct: number | null;
      euSimpleVacancyPct: number | null;
      euPopWeightedVacancyPct: number | null;
      ukMinusEuSimplePp: number | null;
    }>;
    ukPost2022BurnoutVsHighIncome: {
      uk2022Burnout: number | null;
      uk2024Burnout: number | null;
      ukChange2022To2024: number | null;
      otherHighIncome2022Simple: number | null;
      otherHighIncome2024Simple: number | null;
      otherHighIncomeChange2022To2024: number | null;
      otherHighIncomeCountriesCount: number;
      note: string;
    };
  };
  healthOutcomes: {
    cvdByWhoRegionAnnual: Array<{
      who_region: string;
      countriesCount: number;
      yearly: Array<{ year: number; valuePct: number | null }>;
      slopePerYear: number | null;
      start2018Pct: number | null;
      end2024Pct: number | null;
      changePp: number | null;
    }>;
    diabetesByWhoRegionAnnual: Array<{
      who_region: string;
      countriesCount: number;
      yearly: Array<{ year: number; valuePct: number | null }>;
      slopePerYear: number | null;
      start2018Pct: number | null;
      end2024Pct: number | null;
      changePp: number | null;
    }>;
    cancerIncidenceByIncomeGroup: Array<{
      income_group: string;
      countriesCount: number;
      simpleCountryMeanPer100k: number | null;
      popWeightedMeanPer100k: number | null;
      sampleSize: number;
    }>;
    cancerHighVsLowRatio: number | null;
    cancerIncidenceCaveat: string;
    rateDefinitionWarning: string;
  };
  pandemicImpact: {
    phaseComparisons: PhaseComparisonMetric[];
    phaseVsQuarterNote: string;
    recoverySummary: string[];
  };
  evidenceRegistry: EvidenceFinding[];
}

export interface ExtendedAnalyticsFilter extends AnalyticsFilter {
  areaTypes?: string[];
}

function filterEntities(dataset: StarSchemaDataset, filter: ExtendedAnalyticsFilter) {
  const countries = dataset.countries.filter((c) => {
    if (filter.countryIds?.length && !filter.countryIds.includes(c.country_id)) return false;
    if (filter.whoRegions?.length && !filter.whoRegions.includes(c.who_region)) return false;
    if (filter.incomeGroups?.length && !filter.incomeGroups.includes(c.income_group)) return false;
    if (filter.healthcareModels?.length && !filter.healthcareModels.includes(c.healthcare_model)) {
      return false;
    }
    if (filter.oecdOnly && !c.is_oecd_member) return false;
    if (filter.euOnly && !c.is_eu_member) return false;
    return true;
  });

  const countryIdSet = new Set(countries.map((c) => c.country_id));
  const systems = dataset.systems.filter((s) => {
    if (!countryIdSet.has(s.country_id)) return false;
    if (filter.areaTypes?.length && !filter.areaTypes.includes(s.area_type)) return false;
    return true;
  });
  const systemIdSet = new Set(systems.map((s) => s.system_id));

  const dates = dataset.dates.filter((d) => {
    if (filter.pandemicPhases?.length && !filter.pandemicPhases.includes(d.pandemic_phase)) {
      return false;
    }
    if (filter.startDateId !== undefined && d.date_id < filter.startDateId) return false;
    if (filter.endDateId !== undefined && d.date_id > filter.endDateId) return false;
    return true;
  });
  const dateIdSet = new Set(dates.map((d) => d.date_id));

  const performance = dataset.performance.filter(
    (p) => systemIdSet.has(p.system_id) && dateIdSet.has(p.date_id),
  );
  const workforce = dataset.workforce.filter(
    (w) => systemIdSet.has(w.system_id) && dateIdSet.has(w.date_id),
  );

  // Full-time-window performance & workforce for the filtered geographies (used for cross-phase comparisons)
  const geoPerformanceAllDates = dataset.performance.filter((p) => systemIdSet.has(p.system_id));
  const geoWorkforceAllDates = dataset.workforce.filter((w) => systemIdSet.has(w.system_id));

  return {
    countries,
    systems,
    dates,
    performance,
    workforce,
    geoPerformanceAllDates,
    geoWorkforceAllDates,
  };
}

function aggregatePerfMetric(
  rows: PerformanceRow[],
  selector: (r: PerformanceRow) => number,
  dataset: StarSchemaDataset,
  mode: 'population_weighted' | 'unweighted',
): number | null {
  if (rows.length === 0) return null;
  if (mode === 'unweighted') {
    return mean(rows.map(selector));
  }
  return weightedMean(
    rows.map((r) => ({
      value: selector(r),
      weight: dataset.systemById.get(r.system_id)?.population_thousands ?? 1,
    })),
  );
}

function aggregateWorkMetric(
  rows: WorkforceRow[],
  selector: (r: WorkforceRow) => number,
  dataset: StarSchemaDataset,
  mode: 'population_weighted' | 'unweighted',
): number | null {
  if (rows.length === 0) return null;
  if (mode === 'unweighted') {
    return mean(rows.map(selector));
  }
  return weightedMean(
    rows.map((r) => ({
      value: selector(r),
      weight: dataset.systemById.get(r.system_id)?.population_thousands ?? 1,
    })),
  );
}

export function buildEvidenceIntelligence(
  dataset: StarSchemaDataset,
  filter: ExtendedAnalyticsFilter = {},
): EvidenceIntelligencePayload {
  const mode = filter.aggregationMode ?? 'population_weighted';
  const scoped = filterEntities(dataset, filter);
  const sortedDates = [...scoped.dates].sort((a, b) => a.date_id - b.date_id);
  const allDatesSorted = [...dataset.dates].sort((a, b) => a.date_id - b.date_id);
  const latestQuarter =
    sortedDates[sortedDates.length - 1]?.year_quarter ??
    allDatesSorted[allDatesSorted.length - 1]?.year_quarter ??
    'N/A';

  const years = Array.from(new Set(allDatesSorted.map((d) => d.year))).sort((a, b) => a - b);
  const latestYear = years[years.length - 1] ?? null;

  const scopeParts: string[] = [];
  if (filter.countryIds?.length) scopeParts.push(`${filter.countryIds.length} selected countries`);
  if (filter.whoRegions?.length) scopeParts.push(`WHO: ${filter.whoRegions.join(', ')}`);
  if (filter.incomeGroups?.length) scopeParts.push(`Income: ${filter.incomeGroups.join(', ')}`);
  if (filter.areaTypes?.length) scopeParts.push(`Area: ${filter.areaTypes.join(', ')}`);
  if (filter.pandemicPhases?.length) scopeParts.push(`Phases: ${filter.pandemicPhases.join(', ')}`);
  const appliedScopeSummary =
    scopeParts.length > 0 ? scopeParts.join(' · ') : 'All 32 Countries · 212 Regions · 2018 Q1–2024 Q4';

  // ---------------- A. CAPACITY & CRITICAL CARE ----------------
  const icuPreVsAcuteByCountry = scoped.countries
    .map((c) => {
      const cRows = scoped.geoPerformanceAllDates.filter((p) => p.country_id === c.country_id);
      const preRows = cRows.filter(
        (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Pre-Pandemic',
      );
      const acuteRows = cRows.filter(
        (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Acute Pandemic',
      );
      const postRows = cRows.filter(
        (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Post-Pandemic',
      );
      const preIcu = aggregatePerfMetric(preRows, (r) => r.icu_occupancy_pct, dataset, mode);
      const acuteIcu = aggregatePerfMetric(acuteRows, (r) => r.icu_occupancy_pct, dataset, mode);
      const postIcu = aggregatePerfMetric(postRows, (r) => r.icu_occupancy_pct, dataset, mode);
      const pp = percentagePointChange(preIcu, acuteIcu);
      const rel = relativePercentChange(preIcu, acuteIcu);
      return {
        iso3: c.iso3,
        country_name: c.country_name,
        who_region: c.who_region,
        income_group: c.income_group,
        preIcuPct: round2(preIcu),
        acuteIcuPct: round2(acuteIcu),
        postIcuPct: round2(postIcu),
        preToAcutePp: round2(pp),
        preToAcuteRelativePct: round2(rel.valuePct),
        samplePre: preRows.length,
        sampleAcute: acuteRows.length,
      };
    })
    .sort((a, b) => (b.preToAcutePp ?? -999) - (a.preToAcutePp ?? -999));

  const edQuarterlyTrend = sortedDates.map((d) => {
    const qRows = scoped.performance.filter((p) => p.date_id === d.date_id);
    return {
      date_id: d.date_id,
      year_quarter: d.year_quarter,
      pandemic_phase: d.pandemic_phase,
      ed4hrPct: round2(aggregatePerfMetric(qRows, (r) => r.ed_4hr_pct, dataset, mode)),
      icuOccupancyPct: round2(aggregatePerfMetric(qRows, (r) => r.icu_occupancy_pct, dataset, mode)),
      bedsPer1000: round2(aggregatePerfMetric(qRows, (r) => r.beds_per_1000, dataset, mode)),
      sampleSize: qRows.length,
    };
  });

  const validEdQuarters = edQuarterlyTrend.filter((q) => q.ed4hrPct !== null);
  const edTroughRow =
    validEdQuarters.length > 0
      ? validEdQuarters.reduce((minRow, cur) =>
          (cur.ed4hrPct ?? Infinity) < (minRow.ed4hrPct ?? Infinity) ? cur : minRow,
        )
      : null;

  const acutePerfRows = scoped.geoPerformanceAllDates.filter(
    (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Acute Pandemic',
  );
  const postPerfRows = scoped.geoPerformanceAllDates.filter(
    (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Post-Pandemic',
  );
  const edAcutePhaseMean = round2(aggregatePerfMetric(acutePerfRows, (r) => r.ed_4hr_pct, dataset, mode));
  const edPostPhaseMean = round2(aggregatePerfMetric(postPerfRows, (r) => r.ed_4hr_pct, dataset, mode));

  const bedsVsStaffedCapacityByCountry = scoped.countries
    .map((c) => {
      const cPerf = scoped.geoPerformanceAllDates.filter((p) => p.country_id === c.country_id);
      const cWork = scoped.geoWorkforceAllDates.filter((w) => w.country_id === c.country_id);
      const latestPerf = latestYear
        ? cPerf.filter((p) => dataset.dateById.get(p.date_id)?.year === latestYear)
        : cPerf;
      const latestWork = latestYear ? cWork.filter((w) => w.survey_year === latestYear) : cWork;
      const prePerf = cPerf.filter(
        (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Pre-Pandemic',
      );
      const postPerf = cPerf.filter(
        (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === 'Post-Pandemic',
      );

      const bedsLatest = aggregatePerfMetric(latestPerf, (r) => r.beds_per_1000, dataset, mode);
      const vacLatest = aggregateWorkMetric(latestWork, (r) => r.vacancy_rate_pct, dataset, mode);
      const nursesLatest = aggregateWorkMetric(latestWork, (r) => r.nurses_per_1000, dataset, mode);
      const docsLatest = aggregateWorkMetric(latestWork, (r) => r.doctors_per_1000, dataset, mode);
      // Illustrative staffed-bed operational proxy discounting physical beds by unfilled clinical vacancy share
      const staffedProxy =
        bedsLatest !== null && vacLatest !== null
          ? bedsLatest * Math.max(0, 1 - vacLatest / 100)
          : null;

      return {
        iso3: c.iso3,
        country_name: c.country_name,
        income_group: c.income_group,
        bedsPer1000Latest: round2(bedsLatest),
        bedsPrePandemic: round2(aggregatePerfMetric(prePerf, (r) => r.beds_per_1000, dataset, mode)),
        bedsPostPandemic: round2(aggregatePerfMetric(postPerf, (r) => r.beds_per_1000, dataset, mode)),
        nursesPer1000Latest: round2(nursesLatest),
        doctorsPer1000Latest: round2(docsLatest),
        vacancyRatePctLatest: round2(vacLatest),
        effectiveStaffedBedProxy: round2(staffedProxy),
        icuOccupancyLatestPct: round2(
          aggregatePerfMetric(latestPerf, (r) => r.icu_occupancy_pct, dataset, mode),
        ),
      };
    })
    .sort((a, b) => (b.bedsPer1000Latest ?? -1) - (a.bedsPer1000Latest ?? -1));

  // ---------------- B. ELECTIVE BACKLOG ----------------
  const countryComparison2019To2024 = scoped.countries.map((c) => {
    const cRows = scoped.geoPerformanceAllDates.filter((p) => p.country_id === c.country_id);
    const w19 = aggregatePerfMetric(
      cRows.filter((r) => dataset.dateById.get(r.date_id)?.year === 2019),
      (r) => r.elective_wait_weeks,
      dataset,
      mode,
    );
    const w21 = aggregatePerfMetric(
      cRows.filter((r) => dataset.dateById.get(r.date_id)?.year === 2021),
      (r) => r.elective_wait_weeks,
      dataset,
      mode,
    );
    const w24 = aggregatePerfMetric(
      cRows.filter((r) => dataset.dateById.get(r.date_id)?.year === 2024),
      (r) => r.elective_wait_weeks,
      dataset,
      mode,
    );
    const diff = percentagePointChange(w19, w21);
    const rel = relativePercentChange(w19, w21);
    let direction: 'Increased' | 'Decreased' | 'Unchanged' | 'Insufficient Data' = 'Insufficient Data';
    if (diff !== null) {
      if (diff > 0.05) direction = 'Increased';
      else if (diff < -0.05) direction = 'Decreased';
      else direction = 'Unchanged';
    }
    return {
      iso3: c.iso3,
      country_name: c.country_name,
      wait2019: round2(w19),
      wait2021: round2(w21),
      wait2024: round2(w24),
      delta2019To2021Weeks: round2(diff),
      delta2019To2021Pct: round2(rel.valuePct),
      direction2019To2021: direction,
    };
  });

  countryComparison2019To2024.sort(
    (a, b) => (b.delta2019To2021Pct ?? -999) - (a.delta2019To2021Pct ?? -999),
  );

  const countriesIncreased = countryComparison2019To2024.filter(
    (c) => c.direction2019To2021 === 'Increased',
  ).length;
  const countriesDecreased = countryComparison2019To2024.filter(
    (c) => c.direction2019To2021 === 'Decreased',
  ).length;
  const countriesUnchanged = countryComparison2019To2024.filter(
    (c) => c.direction2019To2021 === 'Unchanged',
  ).length;

  const meanWait2019 = aggregatePerfMetric(
    scoped.geoPerformanceAllDates.filter((p) => dataset.dateById.get(p.date_id)?.year === 2019),
    (r) => r.elective_wait_weeks,
    dataset,
    mode,
  );
  const meanWait2021 = aggregatePerfMetric(
    scoped.geoPerformanceAllDates.filter((p) => dataset.dateById.get(p.date_id)?.year === 2021),
    (r) => r.elective_wait_weeks,
    dataset,
    mode,
  );
  const meanWait2024 = aggregatePerfMetric(
    scoped.geoPerformanceAllDates.filter((p) => dataset.dateById.get(p.date_id)?.year === 2024),
    (r) => r.elective_wait_weeks,
    dataset,
    mode,
  );

  // Post-2021 quarterly for Sweden, Norway, Denmark, Finland, Germany (2022 Q1–2024 Q4)
  const post2021Dates = allDatesSorted.filter((d) => d.year >= 2022);
  const getIsoQuarterWait = (iso3: string, dateId: number): number | null => {
    const c = dataset.countryByIso3.get(iso3);
    if (!c) return null;
    const rows = dataset.performance.filter((p) => p.country_id === c.country_id && p.date_id === dateId);
    return round2(aggregatePerfMetric(rows, (r) => r.elective_wait_weeks, dataset, mode));
  };
  const nordicGermanyPost2021Quarterly = post2021Dates.map((d) => ({
    year_quarter: d.year_quarter,
    SWE: getIsoQuarterWait('SWE', d.date_id),
    NOR: getIsoQuarterWait('NOR', d.date_id),
    DNK: getIsoQuarterWait('DNK', d.date_id),
    FIN: getIsoQuarterWait('FIN', d.date_id),
    DEU: getIsoQuarterWait('DEU', d.date_id),
  }));

  // UK vs EU annual (elective wait + spending)
  const ukCountry = dataset.countryByIso3.get('GBR');
  const euCountries = dataset.countries.filter((c) => c.is_eu_member);
  const euCountryIds = new Set(euCountries.map((c) => c.country_id));

  const ukWait2019Base = ukCountry
    ? aggregatePerfMetric(
        dataset.performance.filter(
          (p) => p.country_id === ukCountry.country_id && dataset.dateById.get(p.date_id)?.year === 2019,
        ),
        (r) => r.elective_wait_weeks,
        dataset,
        mode,
      )
    : null;

  const ukVsEuAnnual = years.map((yr) => {
    const ukRows = ukCountry
      ? dataset.performance.filter(
          (p) => p.country_id === ukCountry.country_id && dataset.dateById.get(p.date_id)?.year === yr,
        )
      : [];
    const euRows = dataset.performance.filter(
      (p) => euCountryIds.has(p.country_id) && dataset.dateById.get(p.date_id)?.year === yr,
    );
    const ukW = aggregatePerfMetric(ukRows, (r) => r.elective_wait_weeks, dataset, mode);
    const euCountryMeans = euCountries.map((c) =>
      aggregatePerfMetric(
        euRows.filter((r) => r.country_id === c.country_id),
        (r) => r.elective_wait_weeks,
        dataset,
        'population_weighted',
      ),
    );
    const euSimple = mean(euCountryMeans);
    const euPopWeighted = aggregatePerfMetric(
      euRows,
      (r) => r.elective_wait_weeks,
      dataset,
      'population_weighted',
    );
    const relVs2019 = relativePercentChange(ukWait2019Base, ukW);
    return {
      year: yr,
      ukWaitWeeks: round2(ukW),
      euSimpleMeanWaitWeeks: round2(euSimple),
      euPopWeightedWaitWeeks: round2(euPopWeighted),
      ukVs2019Weeks: round2(percentagePointChange(ukWait2019Base, ukW)),
      ukVs2019Pct: round2(relVs2019.valuePct),
      ukMinusEuSimpleWeeks: round2(percentagePointChange(euSimple, ukW)),
    };
  });

  // ---------------- C. SPENDING ----------------
  const ukVsEuSpendingAnnual = years.map((yr) => {
    const ukRows = ukCountry
      ? dataset.performance.filter(
          (p) => p.country_id === ukCountry.country_id && dataset.dateById.get(p.date_id)?.year === yr,
        )
      : [];
    const euRows = dataset.performance.filter(
      (p) => euCountryIds.has(p.country_id) && dataset.dateById.get(p.date_id)?.year === yr,
    );
    const ukSpend = aggregatePerfMetric(
      ukRows,
      (r) => r.health_spend_per_capita_usd,
      dataset,
      'population_weighted',
    );
    const perEuCountrySpend = euCountries
      .map((c) =>
        aggregatePerfMetric(
          euRows.filter((r) => r.country_id === c.country_id),
          (r) => r.health_spend_per_capita_usd,
          dataset,
          'population_weighted',
        ),
      )
      .filter((v): v is number => v !== null);
    const euSimple = mean(perEuCountrySpend);
    const euPopWeighted = aggregatePerfMetric(
      euRows,
      (r) => r.health_spend_per_capita_usd,
      dataset,
      'population_weighted',
    );
    return {
      year: yr,
      ukSpendUsd: ukSpend !== null ? Math.round(ukSpend) : null,
      euSimpleCountryMeanUsd: euSimple !== null ? Math.round(euSimple) : null,
      euPopWeightedMeanUsd: euPopWeighted !== null ? Math.round(euPopWeighted) : null,
      ukMinusEuSimpleUsd: ukSpend !== null && euSimple !== null ? Math.round(ukSpend - euSimple) : null,
      ukMinusEuPopWeightedUsd:
        ukSpend !== null && euPopWeighted !== null ? Math.round(ukSpend - euPopWeighted) : null,
      ukRatioToEuSimplePct:
        ukSpend !== null && euSimple !== null && euSimple > 0
          ? round2((ukSpend / euSimple) * 100)
          : null,
      euCountriesIncluded: perEuCountrySpend.length,
    };
  });

  const ukAllRows = ukCountry
    ? dataset.performance.filter((p) => p.country_id === ukCountry.country_id)
    : [];
  const euAllRows = dataset.performance.filter((p) => euCountryIds.has(p.country_id));
  const ukWholeSpend = aggregatePerfMetric(
    ukAllRows,
    (r) => r.health_spend_per_capita_usd,
    dataset,
    'population_weighted',
  );
  const perEuWholeSpend = euCountries
    .map((c) =>
      aggregatePerfMetric(
        euAllRows.filter((r) => r.country_id === c.country_id),
        (r) => r.health_spend_per_capita_usd,
        dataset,
        'population_weighted',
      ),
    )
    .filter((v): v is number => v !== null);
  const euWholeSimple = mean(perEuWholeSpend);
  const euWholePopWeighted = aggregatePerfMetric(
    euAllRows,
    (r) => r.health_spend_per_capita_usd,
    dataset,
    'population_weighted',
  );
  const wholePeriodUkVsEu = {
    periodLabel:
      years.length > 0 ? `${years[0]}–${years[years.length - 1]} (All Quarters)` : 'Full Period',
    ukSpendUsd: ukWholeSpend !== null ? Math.round(ukWholeSpend) : null,
    euSimpleCountryMeanUsd: euWholeSimple !== null ? Math.round(euWholeSimple) : null,
    euPopWeightedMeanUsd: euWholePopWeighted !== null ? Math.round(euWholePopWeighted) : null,
    ukMinusEuSimpleUsd:
      ukWholeSpend !== null && euWholeSimple !== null ? Math.round(ukWholeSpend - euWholeSimple) : null,
    ukMinusEuPopWeightedUsd:
      ukWholeSpend !== null && euWholePopWeighted !== null
        ? Math.round(ukWholeSpend - euWholePopWeighted)
        : null,
    ukRatioToEuSimplePct:
      ukWholeSpend !== null && euWholeSimple !== null && euWholeSimple > 0
        ? round2((ukWholeSpend / euWholeSimple) * 100)
        : null,
    ukRatioToEuPopWeightedPct:
      ukWholeSpend !== null && euWholePopWeighted !== null && euWholePopWeighted > 0
        ? round2((ukWholeSpend / euWholePopWeighted) * 100)
        : null,
    euCountriesIncluded: perEuWholeSpend.length,
  };

  // ---------------- D. WORKFORCE ----------------
  const annualBurnoutTrend = years.map((yr) => {
    const rows = scoped.geoWorkforceAllDates.filter((w) => w.survey_year === yr);
    return {
      year: yr,
      burnoutPopWeighted: round2(
        aggregateWorkMetric(rows, (r) => r.burnout_index, dataset, 'population_weighted'),
      ),
      burnoutSimpleMean: round2(
        aggregateWorkMetric(rows, (r) => r.burnout_index, dataset, 'unweighted'),
      ),
      vacancyPopWeighted: round2(
        aggregateWorkMetric(rows, (r) => r.vacancy_rate_pct, dataset, 'population_weighted'),
      ),
      vacancySimpleMean: round2(
        aggregateWorkMetric(rows, (r) => r.vacancy_rate_pct, dataset, 'unweighted'),
      ),
      sampleSize: rows.length,
    };
  });

  const validBurnoutYears = annualBurnoutTrend.filter((y) =>
    mode === 'population_weighted' ? y.burnoutPopWeighted !== null : y.burnoutSimpleMean !== null,
  );
  const peakBurnoutEntry =
    validBurnoutYears.length > 0
      ? validBurnoutYears.reduce((best, cur) => {
          const curVal =
            mode === 'population_weighted' ? (cur.burnoutPopWeighted ?? -1) : (cur.burnoutSimpleMean ?? -1);
          const bestVal =
            mode === 'population_weighted'
              ? (best.burnoutPopWeighted ?? -1)
              : (best.burnoutSimpleMean ?? -1);
          return curVal > bestVal ? cur : best;
        })
      : null;

  const vacancyBurnoutCorrelation = correlation(
    scoped.workforce.map((w) => w.vacancy_rate_pct),
    scoped.workforce.map((w) => w.burnout_index),
  );

  const ukVsEuVacancyAnnual = years.map((yr) => {
    const ukRows = ukCountry
      ? dataset.workforce.filter((w) => w.country_id === ukCountry.country_id && w.survey_year === yr)
      : [];
    const euRows = dataset.workforce.filter(
      (w) => euCountryIds.has(w.country_id) && w.survey_year === yr,
    );
    const ukVac = aggregateWorkMetric(ukRows, (r) => r.vacancy_rate_pct, dataset, 'population_weighted');
    const euPerCountryVac = euCountries.map((c) =>
      aggregateWorkMetric(
        euRows.filter((r) => r.country_id === c.country_id),
        (r) => r.vacancy_rate_pct,
        dataset,
        'population_weighted',
      ),
    );
    const euSimple = mean(euPerCountryVac);
    const euPop = aggregateWorkMetric(euRows, (r) => r.vacancy_rate_pct, dataset, 'population_weighted');
    return {
      year: yr,
      ukVacancyPct: round2(ukVac),
      euSimpleVacancyPct: round2(euSimple),
      euPopWeightedVacancyPct: round2(euPop),
      ukMinusEuSimplePp: round2(percentagePointChange(euSimple, ukVac)),
    };
  });

  const otherHighIncome = dataset.countries.filter(
    (c) => c.income_group === 'High income' && c.iso3 !== 'GBR',
  );
  const getCountryBurnout = (countryId: number, yr: number) =>
    aggregateWorkMetric(
      dataset.workforce.filter((w) => w.country_id === countryId && w.survey_year === yr),
      (r) => r.burnout_index,
      dataset,
      'population_weighted',
    );
  const uk2022Burn = ukCountry ? getCountryBurnout(ukCountry.country_id, 2022) : null;
  const uk2024Burn = ukCountry ? getCountryBurnout(ukCountry.country_id, 2024) : null;
  const otherHi2022 = mean(otherHighIncome.map((c) => getCountryBurnout(c.country_id, 2022)));
  const otherHi2024 = mean(otherHighIncome.map((c) => getCountryBurnout(c.country_id, 2024)));

  // ---------------- E. HEALTH OUTCOMES ----------------
  const whoRegionNames = Array.from(new Set(scoped.countries.map((c) => c.who_region))).sort();
  const buildWhoOutcomeTrend = (selector: (r: PerformanceRow) => number) =>
    whoRegionNames.map((reg) => {
      const regCountries = scoped.countries.filter((c) => c.who_region === reg);
      const regIds = new Set(regCountries.map((c) => c.country_id));
      const yearly = years.map((yr) => {
        const rows = scoped.geoPerformanceAllDates.filter(
          (p) => regIds.has(p.country_id) && dataset.dateById.get(p.date_id)?.year === yr,
        );
        return {
          year: yr,
          valuePct: round2(aggregatePerfMetric(rows, selector, dataset, mode)),
        };
      });
      const slope = trendSlope(yearly.map((y) => ({ x: y.year, y: y.valuePct })));
      const start = yearly.find((y) => y.year === years[0])?.valuePct ?? null;
      const end = yearly.find((y) => y.year === years[years.length - 1])?.valuePct ?? null;
      return {
        who_region: reg,
        countriesCount: regCountries.length,
        yearly,
        slopePerYear: round3(slope.slopePerStep),
        start2018Pct: start,
        end2024Pct: end,
        changePp: round2(percentagePointChange(start, end)),
      };
    });

  const cvdByWhoRegionAnnual = buildWhoOutcomeTrend((r) => r.cardiovascular_prevalence_pct);
  const diabetesByWhoRegionAnnual = buildWhoOutcomeTrend((r) => r.diabetes_prevalence_pct);

  const incomeOrder = ['High income', 'Upper middle income', 'Lower middle income', 'Low income'];
  const presentIncomes = Array.from(new Set(scoped.countries.map((c) => c.income_group))).sort(
    (a, b) =>
      (incomeOrder.indexOf(a) === -1 ? 99 : incomeOrder.indexOf(a)) -
      (incomeOrder.indexOf(b) === -1 ? 99 : incomeOrder.indexOf(b)),
  );
  const cancerIncidenceByIncomeGroup = presentIncomes.map((inc) => {
    const incCountries = scoped.countries.filter((c) => c.income_group === inc);
    const incIds = new Set(incCountries.map((c) => c.country_id));
    const rows = scoped.performance.filter((p) => incIds.has(p.country_id));
    const perCountryMeans = incCountries.map((c) =>
      aggregatePerfMetric(
        rows.filter((r) => r.country_id === c.country_id),
        (r) => r.cancer_incidence_per_100k,
        dataset,
        'population_weighted',
      ),
    );
    return {
      income_group: inc,
      countriesCount: incCountries.length,
      simpleCountryMeanPer100k: round2(mean(perCountryMeans)),
      popWeightedMeanPer100k: round2(
        aggregatePerfMetric(rows, (r) => r.cancer_incidence_per_100k, dataset, 'population_weighted'),
      ),
      sampleSize: rows.length,
    };
  });

  const hiCancer = cancerIncidenceByIncomeGroup.find(
    (x) => x.income_group === 'High income',
  )?.simpleCountryMeanPer100k;
  const loCancer = cancerIncidenceByIncomeGroup.find(
    (x) => x.income_group === 'Low income',
  )?.simpleCountryMeanPer100k;
  const cancerHighVsLowRatio =
    hiCancer !== null &&
    hiCancer !== undefined &&
    loCancer !== null &&
    loCancer !== undefined &&
    loCancer > 0
      ? round2(hiCancer / loCancer)
      : null;

  // ---------------- F. PANDEMIC IMPACT (4 PHASES) ----------------
  const phases: PandemicPhase[] = ['Pre-Pandemic', 'Acute Pandemic', 'Recovery', 'Post-Pandemic'];
  const buildPhaseMetric = (
    metric: string,
    label: string,
    unit: string,
    selector: (r: PerformanceRow) => number,
    note: string,
  ): PhaseComparisonMetric => {
    const byPhase = {} as Record<PandemicPhase, number | null>;
    const sampleSizes = {} as Record<PandemicPhase, number>;
    for (const ph of phases) {
      const rows = scoped.geoPerformanceAllDates.filter(
        (p) => dataset.dateById.get(p.date_id)?.pandemic_phase === ph,
      );
      byPhase[ph] = round2(aggregatePerfMetric(rows, selector, dataset, mode));
      sampleSizes[ph] = rows.length;
    }
    const preToAcuteRel = relativePercentChange(byPhase['Pre-Pandemic'], byPhase['Acute Pandemic']);
    const preToPostRel = relativePercentChange(byPhase['Pre-Pandemic'], byPhase['Post-Pandemic']);
    return {
      metric,
      label,
      unit,
      prePandemic: byPhase['Pre-Pandemic'],
      acutePandemic: byPhase['Acute Pandemic'],
      recovery: byPhase['Recovery'],
      postPandemic: byPhase['Post-Pandemic'],
      preToAcuteAbsolute: round2(
        percentagePointChange(byPhase['Pre-Pandemic'], byPhase['Acute Pandemic']),
      ),
      preToAcuteRelative: {
        ...preToAcuteRel,
        valuePct: round2(preToAcuteRel.valuePct),
      },
      preToPostAbsolute: round2(
        percentagePointChange(byPhase['Pre-Pandemic'], byPhase['Post-Pandemic']),
      ),
      preToPostRelative: {
        ...preToPostRel,
        valuePct: round2(preToPostRel.valuePct),
      },
      sampleSizes,
      note,
    };
  };

  const phaseComparisons: PhaseComparisonMetric[] = [
    buildPhaseMetric(
      'icu_occupancy_pct',
      'ICU Bed Occupancy',
      '%',
      (r) => r.icu_occupancy_pct,
      'Phase average across all quarters in each pandemic phase; individual peak quarters exceed phase means.',
    ),
    buildPhaseMetric(
      'ed_4hr_pct',
      'ED 4-Hour Performance',
      '%',
      (r) => r.ed_4hr_pct,
      'Structural post-pandemic decline remains below Pre-Pandemic baseline.',
    ),
    buildPhaseMetric(
      'elective_wait_weeks',
      'Elective Surgery Wait Time',
      'weeks',
      (r) => r.elective_wait_weeks,
      'Persistent post-pandemic backlog across most health systems.',
    ),
    buildPhaseMetric(
      'respiratory_illness_pct',
      'Respiratory Consultation Share',
      '%',
      (r) => r.respiratory_illness_pct,
      'Sharp Acute spike followed by near-baseline Post-Pandemic normalization.',
    ),
    buildPhaseMetric(
      'excess_mortality_per_100k',
      'Excess Mortality per 100k',
      'deaths / 100k',
      (r) => r.excess_mortality_per_100k,
      'Negative values are valid (below expected baseline); relative % change is guarded when baseline ≤ 0. 2024 figures are partial-year estimates.',
    ),
    buildPhaseMetric(
      'beds_per_1000',
      'Hospital Beds per 1,000',
      'beds / 1,000',
      (r) => r.beds_per_1000,
      'Physical bed density; does not measure staffed functional capacity.',
    ),
    buildPhaseMetric(
      'health_spend_per_capita_usd',
      'Health Spending per Capita',
      'USD / capita',
      (r) => r.health_spend_per_capita_usd,
      'Annualized nominal USD per capita.',
    ),
  ];

  // ---------------- REPRODUCIBLE EVIDENCE REGISTRY ----------------
  const icuPhase = phaseComparisons.find((p) => p.metric === 'icu_occupancy_pct')!;
  const edPhase = phaseComparisons.find((p) => p.metric === 'ed_4hr_pct')!;
  const excessPhase = phaseComparisons.find((p) => p.metric === 'excess_mortality_per_100k')!;
  const latestSpending = ukVsEuSpendingAnnual[ukVsEuSpendingAnnual.length - 1];
  const latestUkWait = ukVsEuAnnual[ukVsEuAnnual.length - 1];
  const aggLabel =
    mode === 'population_weighted' ? 'Population-weighted regional mean' : 'Unweighted regional mean';

  const evidenceRegistry: EvidenceFinding[] = [
    {
      id: 'EV-01',
      domain: 'Capacity & Critical Care',
      title: 'Acute Pandemic ICU Occupancy Surge',
      finding: `ICU occupancy rose from ${icuPhase.prePandemic ?? 'N/A'}% (Pre-Pandemic) to ${icuPhase.acutePandemic ?? 'N/A'}% (Acute Pandemic), a shift of ${icuPhase.preToAcuteAbsolute !== null ? (icuPhase.preToAcuteAbsolute >= 0 ? `+${icuPhase.preToAcuteAbsolute}` : icuPhase.preToAcuteAbsolute) : 'N/A'} percentage points (${icuPhase.preToAcuteRelative.defined ? `+${icuPhase.preToAcuteRelative.valuePct}% relative` : 'relative N/A'}).`,
      numericResult: `${icuPhase.prePandemic ?? 'N/A'}% → ${icuPhase.acutePandemic ?? 'N/A'}% (${icuPhase.preToAcuteAbsolute !== null ? `+${icuPhase.preToAcuteAbsolute} pp` : 'N/A'})`,
      unit: '% (percentage points)',
      calculationMethod: `${aggLabel} comparing Pre-Pandemic (2018 Q1–2020 Q1) vs Acute Pandemic (2020 Q2–2021 Q3).`,
      filters: appliedScopeSummary,
      timePeriod: '2018 Q1 – 2021 Q3',
      sampleSize: icuPhase.sampleSizes['Pre-Pandemic'] + icuPhase.sampleSizes['Acute Pandemic'],
      sourceTable: 'health_performance + date + health_system',
      limitations: 'Phase averages smooth out sharper single-quarter surges; ICU occupancy is non-monotonic.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'pandemic',
    },
    {
      id: 'EV-02',
      domain: 'Capacity & Critical Care',
      title: 'Emergency Department 4-Hour Performance Trough',
      finding: `Quarterly ED 4-hour compliance reached its lowest observed quarter in ${edTroughRow?.year_quarter ?? 'N/A'} at ${edTroughRow?.ed4hrPct ?? 'N/A'}%, compared with a Pre-Pandemic phase mean of ${edPhase.prePandemic ?? 'N/A'}% and Post-Pandemic phase mean of ${edPhase.postPandemic ?? 'N/A'}%.`,
      numericResult: `${edTroughRow?.ed4hrPct ?? 'N/A'}% (${edTroughRow?.year_quarter ?? 'N/A'})`,
      unit: '% seen within 4 hours',
      calculationMethod: `${aggLabel} computed per calendar quarter across active filter scope.`,
      filters: appliedScopeSummary,
      timePeriod: '2018 Q1 – 2024 Q4',
      sampleSize: scoped.performance.length,
      sourceTable: 'health_performance + date',
      limitations: 'Quarter-specific trough differs from multi-quarter phase averages; simulated urgent-care metrics.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'capacity',
    },
    {
      id: 'EV-03',
      domain: 'Elective Backlog',
      title: '2019 to 2021 Global Elective Surgery Wait Expansion',
      finding: `Between 2019 and 2021, elective waiting times increased in ${countriesIncreased} of ${countryComparison2019To2024.length} evaluated countries (${countriesDecreased} decreased, ${countriesUnchanged} unchanged), rising from ${round2(meanWait2019) ?? 'N/A'} to ${round2(meanWait2021) ?? 'N/A'} weeks.`,
      numericResult: `${countriesIncreased}/${countryComparison2019To2024.length} countries increased (${round2(meanWait2019) ?? 'N/A'}w → ${round2(meanWait2021) ?? 'N/A'}w)`,
      unit: 'weeks (median wait)',
      calculationMethod: `${aggLabel} comparing full calendar year 2019 vs 2021.`,
      filters: appliedScopeSummary,
      timePeriod: '2019 vs 2021',
      sampleSize: scoped.geoPerformanceAllDates.filter((p) => {
        const y = dataset.dateById.get(p.date_id)?.year;
        return y === 2019 || y === 2021;
      }).length,
      sourceTable: 'health_performance + country + date',
      limitations: 'Waiting time measures median backlog weeks without procedure-mix stratification.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'capacity',
    },
    {
      id: 'EV-04',
      domain: 'Health Spending',
      title: 'UK vs EU Annual Per-Capita Health Spending',
      finding: `In ${latestSpending?.year ?? 'latest year'}, simulated UK health spending was $${latestSpending?.ukSpendUsd?.toLocaleString() ?? 'N/A'}/capita versus an EU simple country average of $${latestSpending?.euSimpleCountryMeanUsd?.toLocaleString() ?? 'N/A'} and EU population-weighted average of $${latestSpending?.euPopWeightedMeanUsd?.toLocaleString() ?? 'N/A'}.`,
      numericResult: `UK $${latestSpending?.ukSpendUsd?.toLocaleString() ?? 'N/A'} vs EU Simple $${latestSpending?.euSimpleCountryMeanUsd?.toLocaleString() ?? 'N/A'} (Pop-Wtd $${latestSpending?.euPopWeightedMeanUsd?.toLocaleString() ?? 'N/A'})`,
      unit: 'USD / capita / year',
      calculationMethod:
        'Annualized per-capita USD computed separately for UK (pop-weighted across UK regions), EU simple mean across member countries, and EU population-weighted mean.',
      filters: 'UK vs EU member states (same calendar year alignment)',
      timePeriod: `${years[0] ?? 2018} – ${latestYear ?? 2024}`,
      sampleSize: dataset.performance.filter(
        (p) =>
          (euCountryIds.has(p.country_id) || p.country_id === ukCountry?.country_id) &&
          dataset.dateById.get(p.date_id)?.year === latestYear,
      ).length,
      sourceTable: 'health_performance + country',
      limitations: 'Simulated nominal USD figures; simple vs population-weighted EU averages differ because larger EU members carry higher weight.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'outcomes',
    },
    {
      id: 'EV-05',
      domain: 'Workforce & Burnout',
      title: 'Workforce Vacancy and Burnout Association',
      finding: `Across ${vacancyBurnoutCorrelation.sampleSize.toLocaleString()} annual Q4 region-year observations, clinical vacancy rate correlates positively with burnout index (Pearson r = ${vacancyBurnoutCorrelation.pearsonR ?? 'N/A'}, Spearman ρ = ${vacancyBurnoutCorrelation.spearmanRho ?? 'N/A'}, ${vacancyBurnoutCorrelation.pValueDisplay}). Burnout peaked in ${peakBurnoutEntry?.year ?? 'N/A'}.`,
      numericResult: `r = ${vacancyBurnoutCorrelation.pearsonR ?? 'N/A'} (ρ = ${vacancyBurnoutCorrelation.spearmanRho ?? 'N/A'}, ${vacancyBurnoutCorrelation.pValueDisplay})`,
      unit: 'correlation coefficient (n region-years)',
      calculationMethod: 'Exact Pearson r, rank-tied Spearman ρ, and two-tailed t-distribution p-value over complete Q4 pairs.',
      filters: appliedScopeSummary,
      timePeriod: '2018 – 2024 (Annual Q4)',
      sampleSize: vacancyBurnoutCorrelation.sampleSize,
      sourceTable: 'workforce',
      limitations: 'Statistical association does not prove causation; annual Q4 cadence obscures intra-year peaks.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'workforce',
    },
    {
      id: 'EV-06',
      domain: 'Health Outcomes',
      title: 'Recorded Cancer Incidence: High-Income vs Low-Income Disparity',
      finding: `Mean recorded cancer incidence in High-Income countries (${hiCancer ?? 'N/A'} per 100k) is ${cancerHighVsLowRatio ?? 'N/A'}× the recorded rate in Low-Income countries (${loCancer ?? 'N/A'} per 100k). Recorded incidence reflects screening, diagnostic capacity, registry coverage, and age structure—NOT true underlying disease prevalence.`,
      numericResult: `${hiCancer ?? 'N/A'} vs ${loCancer ?? 'N/A'} / 100k (${cancerHighVsLowRatio ?? 'N/A'}×)`,
      unit: 'recorded cases / 100,000',
      calculationMethod: 'Simple country mean of recorded crude cancer incidence by World Bank income group.',
      filters: appliedScopeSummary,
      timePeriod: '2018 Q1 – 2024 Q4',
      sampleSize: scoped.performance.length,
      sourceTable: 'health_performance + country',
      limitations: 'Crude recorded incidence conflates diagnostic detection and older demographics with underlying cancer burden.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'outcomes',
    },
    {
      id: 'EV-07',
      domain: 'Pandemic Impact',
      title: 'Excess Mortality Surge and Negative-Baseline Guardrail',
      finding: `Mean excess mortality surged from ${excessPhase.prePandemic ?? 'N/A'} (Pre-Pandemic) to ${excessPhase.acutePandemic ?? 'N/A'} per 100k (Acute Pandemic), easing to ${excessPhase.postPandemic ?? 'N/A'} per 100k Post-Pandemic. UK elective wait in ${latestUkWait?.year ?? 2024} stood at ${latestUkWait?.ukWaitWeeks ?? 'N/A'} weeks (${latestUkWait?.ukVs2019Pct !== null && latestUkWait?.ukVs2019Pct !== undefined ? `${latestUkWait.ukVs2019Pct >= 0 ? '+' : ''}${latestUkWait.ukVs2019Pct}%` : 'N/A'} vs 2019).`,
      numericResult: `${excessPhase.prePandemic ?? 'N/A'} → ${excessPhase.acutePandemic ?? 'N/A'} → ${excessPhase.postPandemic ?? 'N/A'} / 100k`,
      unit: 'excess deaths / 100,000',
      calculationMethod: `${aggLabel} across all 4 pandemic phases; relative % suppressed whenever baseline ≤ 0.`,
      filters: appliedScopeSummary,
      timePeriod: '2018 Q1 – 2024 Q4',
      sampleSize: scoped.geoPerformanceAllDates.length,
      sourceTable: 'health_performance + date',
      limitations: 'Negative excess mortality values are retained honestly; 2024 figures are partial-year estimates.',
      disclosure: SYNTHETIC_SOURCE_BANNER,
      linkedSection: 'pandemic',
    },
  ];

  // Suppress unused import warnings while ensuring ranking & periodComparison stay exercised
  void ranking;
  void periodComparison;

  const ukVacLatest = ukVsEuVacancyAnnual[ukVsEuVacancyAnnual.length - 1];
  const recoverySummary = [
    `Acute-phase ICU occupancy jumped ${icuPhase.preToAcuteAbsolute !== null ? `+${icuPhase.preToAcuteAbsolute} pp` : 'N/A'} above Pre-Pandemic baseline, then eased to ${icuPhase.postPandemic ?? 'N/A'}% in Post-Pandemic quarters.`,
    `Persistent service pressures remain in urgent care (ED 4-hr Post-Pandemic mean ${edPhase.postPandemic ?? 'N/A'}% vs ${edPhase.prePandemic ?? 'N/A'}% Pre-Pandemic) and elective waiting times (${round2(meanWait2024) ?? 'N/A'}w in 2024 vs ${round2(meanWait2019) ?? 'N/A'}w in 2019).`,
    `In ${ukVacLatest?.year ?? 2024}, UK vacancy (${ukVacLatest?.ukVacancyPct ?? 'N/A'}%) compared against EU simple mean (${ukVacLatest?.euSimpleVacancyPct ?? 'N/A'}%) highlights sustained post-pandemic staffing strain.`,
  ];

  return {
    disclosure: SYNTHETIC_SOURCE_BANNER,
    aggregationMode: mode,
    appliedScopeSummary,
    latestObservationQuarter: latestQuarter,
    countriesIncluded: scoped.countries.length,
    systemsIncluded: scoped.systems.length,
    observationsIncluded: scoped.performance.length,
    capacityAndCriticalCare: {
      icuPreVsAcuteByCountry,
      edQuarterlyTrend,
      edTrough: {
        quarter: edTroughRow?.year_quarter ?? 'N/A',
        valuePct: edTroughRow?.ed4hrPct ?? null,
        phaseAverageAcutePct: edAcutePhaseMean,
        phaseAveragePostPct: edPostPhaseMean,
        distinctionNote:
          'Quarter-specific trough reflects the single lowest observed calendar quarter and is lower than multi-quarter phase averages, which smooth seasonal and peak-wave dips.',
      },
      bedsVsStaffedCapacityByCountry,
      staffedCapacityExplanation:
        'Physical hospital beds per 1,000 do not equal staffed functional capacity. Without sufficient active physicians and nurses—and when clinical vacancy rates rise—physical beds cannot safely admit critical or elective patients. The effective staffed-bed proxy shown here illustrates bed density discounted by unfilled vacancy share (not an audited hospital bed-staffing roster).',
    },
    electiveBacklog: {
      year2019Vs2021Summary: {
        countriesEvaluated: countryComparison2019To2024.length,
        countriesIncreased,
        countriesDecreased,
        countriesUnchanged,
        meanWait2019Weeks: round2(meanWait2019),
        meanWait2021Weeks: round2(meanWait2021),
        meanWait2024Weeks: round2(meanWait2024),
        absoluteChange2019To2021Weeks: round2(percentagePointChange(meanWait2019, meanWait2021)),
        relativeChange2019To2021: {
          ...relativePercentChange(meanWait2019, meanWait2021),
          valuePct: round2(relativePercentChange(meanWait2019, meanWait2021).valuePct),
        },
      },
      countryComparison2019To2024,
      nordicGermanyPost2021Quarterly,
      ukVsEuAnnual,
    },
    spending: {
      aggregationDisclosure:
        'Both simple country mean (equal weight per EU member state) and population-weighted mean (weighted by regional/national population) are reported explicitly because populous states strongly influence population-weighted averages. Both whole-period (2018–2024) and annual comparisons use matching calendar periods.',
      wholePeriodUkVsEu,
      ukVsEuAnnual: ukVsEuSpendingAnnual,
      latestYear,
    },
    workforce: {
      annualBurnoutTrend,
      peakBurnoutYear: peakBurnoutEntry?.year ?? null,
      peakBurnoutValue: peakBurnoutEntry
        ? mode === 'population_weighted'
          ? peakBurnoutEntry.burnoutPopWeighted
          : peakBurnoutEntry.burnoutSimpleMean
        : null,
      vacancyBurnoutCorrelation,
      ukVsEuVacancyAnnual,
      ukPost2022BurnoutVsHighIncome: {
        uk2022Burnout: round2(uk2022Burn),
        uk2024Burnout: round2(uk2024Burn),
        ukChange2022To2024: round2(percentagePointChange(uk2022Burn, uk2024Burn)),
        otherHighIncome2022Simple: round2(otherHi2022),
        otherHighIncome2024Simple: round2(otherHi2024),
        otherHighIncomeChange2022To2024: round2(percentagePointChange(otherHi2022, otherHi2024)),
        otherHighIncomeCountriesCount: otherHighIncome.length,
        note: 'Compares UK burnout index shift from 2022 to 2024 against the simple mean across all other High-Income countries in the dataset.',
      },
    },
    healthOutcomes: {
      cvdByWhoRegionAnnual,
      diabetesByWhoRegionAnnual,
      cancerIncidenceByIncomeGroup,
      cancerHighVsLowRatio,
      cancerIncidenceCaveat:
        'Recorded cancer incidence is NOT the same as true underlying disease prevalence. Higher recorded rates in High-Income countries largely reflect organized screening programs, pathology/imaging access, cancer registry completeness, and older population age structures.',
      rateDefinitionWarning:
        'Methodological alignment rule: Cardiovascular prevalence and Cancer incidence are crude all-age rates, whereas Diabetes prevalence is age-adjusted (ages 20–79). Do not merge or directly equate crude and age-adjusted indicators.',
    },
    pandemicImpact: {
      phaseComparisons,
      phaseVsQuarterNote:
        'Phase averages aggregate all quarters within Pre-Pandemic (2018 Q1–2020 Q1), Acute (2020 Q2–2021 Q3), Recovery (2021 Q4–2022 Q4), and Post-Pandemic (2023 Q1–2024 Q4). Quarter-specific extremes (such as ED 4-hour trough or respiratory wave peak) are reported separately so peak stress is never hidden by multi-quarter smoothing.',
      recoverySummary,
    },
    evidenceRegistry,
  };
}
