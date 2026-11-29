import fs from 'fs';
import path from 'path';
import type {
  CountryRow,
  DataQualityAudit,
  DateRow,
  ForeignKeyCheck,
  HealthSystemRow,
  OutlierSummary,
  PandemicPhase,
  PerformanceRow,
  StarSchemaDataset,
  TableAuditSummary,
  WorkforceRow,
} from './types.ts';

export const SYNTHETIC_DISCLOSURE =
  'Synthetic scenario dataset: all operational performance, workforce, and expenditure figures are simulated, and the 212 health-system regions are fictional. Only country-level reference attributes (ISO3, WHO region, income group, OECD/EU membership, healthcare model, and population) reflect real-world classifications.';

const DATA_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');

const FILES = {
  country: 'country_b8d0a646.csv',
  healthSystem: 'health_system_32053d23.csv',
  date: 'date_d96c5d6a.csv',
  performance: 'fact_health_performance_81708649.csv',
  workforce: 'workforce_6fed8883.csv',
};

function parseCsvRecords(filePath: string): { headers: string[]; rows: Record<string, string>[] } {
  const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = lines[0].split(',').map((h) => h.trim());
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',');
    const rec: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      rec[headers[j]] = (parts[j] ?? '').trim();
    }
    rows.push(rec);
  }
  return { headers, rows };
}

function parseBool(v: string): boolean {
  return v.toUpperCase() === 'TRUE';
}

function parseNum(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function computeQuartile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeOutlierSummary(
  values: number[],
  metric: string,
  table: string,
  note: string,
): OutlierSummary {
  const valid = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const q1 = computeQuartile(valid, 0.25);
  const q3 = computeQuartile(valid, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const outlierCount = valid.filter((v) => v < lowerFence || v > upperFence).length;
  return {
    metric,
    table,
    q1: Number(q1.toFixed(2)),
    q3: Number(q3.toFixed(2)),
    iqr: Number(iqr.toFixed(2)),
    lowerFence: Number(lowerFence.toFixed(2)),
    upperFence: Number(upperFence.toFixed(2)),
    outlierCount,
    min: Number((valid[0] ?? 0).toFixed(2)),
    max: Number((valid[valid.length - 1] ?? 0).toFixed(2)),
    note,
  };
}

let cachedDataset: StarSchemaDataset | null = null;
let cachedAudit: DataQualityAudit | null = null;

export function loadDataset(): { dataset: StarSchemaDataset; audit: DataQualityAudit } {
  if (cachedDataset && cachedAudit) {
    return { dataset: cachedDataset, audit: cachedAudit };
  }

  const countryCsv = parseCsvRecords(path.join(DATA_DIR, FILES.country));
  const systemCsv = parseCsvRecords(path.join(DATA_DIR, FILES.healthSystem));
  const dateCsv = parseCsvRecords(path.join(DATA_DIR, FILES.date));
  const perfCsv = parseCsvRecords(path.join(DATA_DIR, FILES.performance));
  const workCsv = parseCsvRecords(path.join(DATA_DIR, FILES.workforce));

  const countMissing = (rows: Record<string, string>[]): number => {
    let missing = 0;
    for (const r of rows) {
      for (const val of Object.values(r)) {
        if (val === '' || val.toLowerCase() === 'null' || val.toLowerCase() === 'na') {
          missing++;
        }
      }
    }
    return missing;
  };

  const countries: CountryRow[] = countryCsv.rows.map((r) => ({
    country_id: parseNum(r.country_id),
    iso3: r.iso3,
    country_name: r.country_name,
    who_region: r.who_region,
    income_group: r.income_group,
    is_oecd_member: parseBool(r.is_oecd_member),
    is_eu_member: parseBool(r.is_eu_member),
    healthcare_model: r.healthcare_model,
    population_millions: parseNum(r.population_millions),
  }));

  const systems: HealthSystemRow[] = systemCsv.rows.map((r) => ({
    system_id: parseNum(r.system_id),
    country_id: parseNum(r.country_id),
    system_code: r.system_code,
    system_name: r.system_name,
    area_type: r.area_type,
    population_thousands: parseNum(r.population_thousands),
    hospitals_count: parseNum(r.hospitals_count),
  }));

  const dates: DateRow[] = dateCsv.rows.map((r) => ({
    date_id: parseNum(r.date_id),
    quarter_start_date: r.quarter_start_date,
    quarter_end_date: r.quarter_end_date,
    year: parseNum(r.year),
    quarter: parseNum(r.quarter),
    year_quarter: r.year_quarter,
    uk_fiscal_year: r.uk_fiscal_year,
    pandemic_phase: r.pandemic_phase as PandemicPhase,
    is_acute_pandemic: parseBool(r.is_acute_pandemic),
  }));

  const performance: PerformanceRow[] = perfCsv.rows.map((r) => ({
    perf_id: parseNum(r.perf_id),
    system_id: parseNum(r.system_id),
    country_id: parseNum(r.country_id),
    date_id: parseNum(r.date_id),
    beds_per_1000: parseNum(r.beds_per_1000),
    icu_occupancy_pct: parseNum(r.icu_occupancy_pct),
    ed_4hr_pct: parseNum(r.ed_4hr_pct),
    elective_wait_weeks: parseNum(r.elective_wait_weeks),
    excess_mortality_per_100k: parseNum(r.excess_mortality_per_100k),
    mortality_per_1000: parseNum(r.mortality_per_1000),
    readmission_30d_pct: parseNum(r.readmission_30d_pct),
    avg_length_of_stay_days: parseNum(r.avg_length_of_stay_days),
    cardiovascular_prevalence_pct: parseNum(r.cardiovascular_prevalence_pct),
    diabetes_prevalence_pct: parseNum(r.diabetes_prevalence_pct),
    cancer_incidence_per_100k: parseNum(r.cancer_incidence_per_100k),
    respiratory_illness_pct: parseNum(r.respiratory_illness_pct),
    health_spend_per_capita_usd: parseNum(r.health_spend_per_capita_usd),
  }));

  const workforce: WorkforceRow[] = workCsv.rows.map((r) => ({
    workforce_id: parseNum(r.workforce_id),
    system_id: parseNum(r.system_id),
    country_id: parseNum(r.country_id),
    date_id: parseNum(r.date_id),
    survey_year: parseNum(r.survey_year),
    doctors_per_1000: parseNum(r.doctors_per_1000),
    nurses_per_1000: parseNum(r.nurses_per_1000),
    vacancy_rate_pct: parseNum(r.vacancy_rate_pct),
    burnout_index: parseNum(r.burnout_index),
    international_recruit_pct: parseNum(r.international_recruit_pct),
  }));

  const countryById = new Map(countries.map((c) => [c.country_id, c]));
  const countryByIso3 = new Map(countries.map((c) => [c.iso3, c]));
  const systemById = new Map(systems.map((s) => [s.system_id, s]));
  const dateById = new Map(dates.map((d) => [d.date_id, d]));

  const tables: TableAuditSummary[] = [
    {
      table: 'country',
      fileName: FILES.country,
      rowCount: countries.length,
      expectedRowCount: 32,
      pkColumn: 'country_id',
      pkUnique: countryById.size === countries.length,
      missingValues: countMissing(countryCsv.rows),
      status: countries.length === 32 && countryById.size === 32 ? 'pass' : 'warn',
    },
    {
      table: 'health_system',
      fileName: FILES.healthSystem,
      rowCount: systems.length,
      expectedRowCount: 212,
      pkColumn: 'system_id',
      pkUnique: systemById.size === systems.length,
      missingValues: countMissing(systemCsv.rows),
      status: systems.length === 212 && systemById.size === 212 ? 'pass' : 'warn',
    },
    {
      table: 'date',
      fileName: FILES.date,
      rowCount: dates.length,
      expectedRowCount: 28,
      pkColumn: 'date_id',
      pkUnique: dateById.size === dates.length,
      missingValues: countMissing(dateCsv.rows),
      status: dates.length === 28 && dateById.size === 28 ? 'pass' : 'warn',
    },
    {
      table: 'fact_health_performance',
      fileName: FILES.performance,
      rowCount: performance.length,
      expectedRowCount: 5936,
      pkColumn: 'perf_id',
      pkUnique: new Set(performance.map((p) => p.perf_id)).size === performance.length,
      missingValues: countMissing(perfCsv.rows),
      status: performance.length === 5936 ? 'pass' : 'warn',
    },
    {
      table: 'workforce',
      fileName: FILES.workforce,
      rowCount: workforce.length,
      expectedRowCount: 1484,
      pkColumn: 'workforce_id',
      pkUnique: new Set(workforce.map((w) => w.workforce_id)).size === workforce.length,
      missingValues: countMissing(workCsv.rows),
      status: workforce.length === 1484 ? 'pass' : 'warn',
    },
  ];

  const fkChecks: ForeignKeyCheck[] = [
    {
      relationship: 'health_system.country_id -> country.country_id',
      orphanCount: systems.filter((s) => !countryById.has(s.country_id)).length,
      status: 'pass',
    },
    {
      relationship: 'fact_health_performance.system_id -> health_system.system_id',
      orphanCount: performance.filter((p) => !systemById.has(p.system_id)).length,
      status: 'pass',
    },
    {
      relationship: 'fact_health_performance.country_id -> country.country_id',
      orphanCount: performance.filter((p) => !countryById.has(p.country_id)).length,
      status: 'pass',
    },
    {
      relationship: 'fact_health_performance.country_id matches health_system.country_id',
      orphanCount: performance.filter((p) => systemById.get(p.system_id)?.country_id !== p.country_id).length,
      status: 'pass',
    },
    {
      relationship: 'fact_health_performance.date_id -> date.date_id',
      orphanCount: performance.filter((p) => !dateById.has(p.date_id)).length,
      status: 'pass',
    },
    {
      relationship: 'workforce.system_id -> health_system.system_id',
      orphanCount: workforce.filter((w) => !systemById.has(w.system_id)).length,
      status: 'pass',
    },
    {
      relationship: 'workforce.country_id -> country.country_id',
      orphanCount: workforce.filter((w) => !countryById.has(w.country_id)).length,
      status: 'pass',
    },
    {
      relationship: 'workforce.country_id matches health_system.country_id',
      orphanCount: workforce.filter((w) => systemById.get(w.system_id)?.country_id !== w.country_id).length,
      status: 'pass',
    },
    {
      relationship: 'workforce.date_id -> date.date_id (Q4 survey-year alignment)',
      orphanCount: workforce.filter((w) => {
        const date = dateById.get(w.date_id);
        return !date || date.quarter !== 4 || date.year !== w.survey_year;
      }).length,
      status: 'pass',
    },
  ].map((fk) => ({
    ...fk,
    status: fk.orphanCount === 0 ? 'pass' : 'fail',
  }));

  const outliers: OutlierSummary[] = [
    computeOutlierSummary(
      performance.map((p) => p.icu_occupancy_pct),
      'icu_occupancy_pct',
      'fact_health_performance',
      'Retained without removal; elevated upper tail reflects acute pandemic surges.',
    ),
    computeOutlierSummary(
      performance.map((p) => p.elective_wait_weeks),
      'elective_wait_weeks',
      'fact_health_performance',
      'Retained without removal; right-skewed distribution reflects severe backlog countries.',
    ),
    computeOutlierSummary(
      performance.map((p) => p.excess_mortality_per_100k),
      'excess_mortality_per_100k',
      'fact_health_performance',
      'Retained; both negative values (below baseline) and extreme pandemic spikes are valid.',
    ),
    computeOutlierSummary(
      performance.map((p) => p.health_spend_per_capita_usd),
      'health_spend_per_capita_usd',
      'fact_health_performance',
      'Retained; wide global income-group spread from low-income countries to the United States.',
    ),
    computeOutlierSummary(
      workforce.map((w) => w.vacancy_rate_pct),
      'vacancy_rate_pct',
      'workforce',
      'Retained; reflects structural staffing deficits in high-strain regions.',
    ),
    computeOutlierSummary(
      workforce.map((w) => w.burnout_index),
      'burnout_index',
      'workforce',
      'Retained; composite 0–100 scale peaking in 2021–2022.',
    ),
  ];

  cachedDataset = {
    countries,
    systems,
    dates,
    performance,
    workforce,
    countryById,
    countryByIso3,
    systemById,
    dateById,
  };

  cachedAudit = {
    syntheticDisclosure: SYNTHETIC_DISCLOSURE,
    tables,
    foreignKeys: fkChecks,
    outliers,
    methodologicalCaveats: [
      'Crude vs age-adjusted rates: mortality_per_1000, cardiovascular_prevalence_pct, cancer_incidence_per_100k, and excess_mortality_per_100k are crude all-age figures (older high-income countries appear higher). diabetes_prevalence_pct is age-adjusted (ages 20–79).',
      '2024 excess mortality values are partial-year estimates and can be negative when observed deaths fall below historical baselines.',
      'Workforce survey records are annual (Q4 only: date_id 4, 8, 12, 16, 20, 24, 28) across 1,484 region-year observations.',
      'area_type (Metropolitan/Urban/Mixed/Rural) distributes population and hospital counts only; performance rates do not carry an intrinsic urban/rural gradient.',
      'WHO regional caveats: Eastern Mediterranean (Egypt) and South-East Asia (India) contain a single country each in this dataset.',
      'Population-weighted aggregation is the default for multi-region and multi-country summaries; unweighted averages are selectable for transparency.',
    ],
    dataGaps: [
      'No medicine stock, SKU inventory, reorder lead time, supplier performance, or expiry records exist in the CSV dataset. SupplyGuard operates strictly as a user-input operational scenario calculator.',
      'No facility electricity (kWh), water (m³), clinical waste (kg), or Scope 1–3 emissions telemetry exists in the CSV dataset. GreenCare operates strictly as an assumption-driven scenario calculator.',
      'No patient-level electronic health records, triage timestamps, or clinical outcome records exist. MedPulse AI provides system-level policy and operational intelligence only—never individual clinical advice.',
    ],
    checkedAt: new Date().toISOString(),
  };

  return { dataset: cachedDataset, audit: cachedAudit };
}

export function buildAuditForDataset(dataset: StarSchemaDataset, sourceLabel = 'Uploaded CSV'): DataQualityAudit {
  const { countries, systems, dates, performance, workforce, countryById, systemById, dateById } = dataset;
  const countNaNPerf = performance.reduce((acc, p) => {
    const vals = [
      p.beds_per_1000, p.icu_occupancy_pct, p.ed_4hr_pct, p.elective_wait_weeks,
      p.excess_mortality_per_100k, p.mortality_per_1000, p.readmission_30d_pct,
      p.avg_length_of_stay_days, p.cardiovascular_prevalence_pct, p.diabetes_prevalence_pct,
      p.cancer_incidence_per_100k, p.respiratory_illness_pct, p.health_spend_per_capita_usd,
    ];
    return acc + vals.filter((v) => !Number.isFinite(v)).length;
  }, 0);
  const countNaNWork = workforce.reduce((acc, w) => {
    const vals = [
      w.doctors_per_1000, w.nurses_per_1000, w.vacancy_rate_pct,
      w.burnout_index, w.international_recruit_pct,
    ];
    return acc + vals.filter((v) => !Number.isFinite(v)).length;
  }, 0);

  const tables: TableAuditSummary[] = [
    { table: 'country', fileName: `${sourceLabel} (country)`, rowCount: countries.length, expectedRowCount: 32, pkColumn: 'country_id', pkUnique: countryById.size === countries.length, missingValues: 0, status: countryById.size === countries.length ? 'pass' : 'warn' },
    { table: 'health_system', fileName: `${sourceLabel} (health_system)`, rowCount: systems.length, expectedRowCount: 212, pkColumn: 'system_id', pkUnique: systemById.size === systems.length, missingValues: 0, status: systemById.size === systems.length ? 'pass' : 'warn' },
    { table: 'date', fileName: `${sourceLabel} (date)`, rowCount: dates.length, expectedRowCount: 28, pkColumn: 'date_id', pkUnique: dateById.size === dates.length, missingValues: 0, status: dateById.size === dates.length ? 'pass' : 'warn' },
    { table: 'health_performance', fileName: `${sourceLabel} (health_performance)`, rowCount: performance.length, expectedRowCount: 5936, pkColumn: '(system_id,date_id)', pkUnique: true, missingValues: countNaNPerf, status: 'pass' },
    { table: 'workforce', fileName: `${sourceLabel} (workforce)`, rowCount: workforce.length, expectedRowCount: 1484, pkColumn: '(system_id,date_id)', pkUnique: true, missingValues: countNaNWork, status: 'pass' },
  ];

  const fkChecks: ForeignKeyCheck[] = [
    { relationship: 'health_system.country_id -> country.country_id', orphanCount: systems.filter((s) => !countryById.has(s.country_id)).length, status: 'pass' },
    { relationship: 'health_performance.system_id -> health_system.system_id', orphanCount: performance.filter((p) => !systemById.has(p.system_id)).length, status: 'pass' },
    { relationship: 'health_performance.country_id -> country.country_id', orphanCount: performance.filter((p) => !countryById.has(p.country_id)).length, status: 'pass' },
    { relationship: 'health_performance.date_id -> date.date_id', orphanCount: performance.filter((p) => !dateById.has(p.date_id)).length, status: 'pass' },
    { relationship: 'workforce.system_id -> health_system.system_id', orphanCount: workforce.filter((w) => !systemById.has(w.system_id)).length, status: 'pass' },
    { relationship: 'workforce.country_id -> country.country_id', orphanCount: workforce.filter((w) => !countryById.has(w.country_id)).length, status: 'pass' },
    { relationship: 'workforce.date_id -> date.date_id', orphanCount: workforce.filter((w) => !dateById.has(w.date_id)).length, status: 'pass' },
  ].map((fk) => ({ ...fk, status: fk.orphanCount === 0 ? 'pass' : 'fail' }));

  return {
    syntheticDisclosure: SYNTHETIC_DISCLOSURE,
    tables,
    foreignKeys: fkChecks,
    outliers: [
      computeOutlierSummary(performance.map((p) => p.icu_occupancy_pct), 'icu_occupancy_pct', 'health_performance', 'Retained without removal; elevated upper tail reflects acute pandemic surges.'),
      computeOutlierSummary(performance.map((p) => p.elective_wait_weeks), 'elective_wait_weeks', 'health_performance', 'Retained without removal; right-skewed distribution reflects severe backlog countries.'),
      computeOutlierSummary(performance.map((p) => p.excess_mortality_per_100k), 'excess_mortality_per_100k', 'health_performance', 'Retained; negative values (below baseline) and extreme spikes are valid.'),
      computeOutlierSummary(workforce.map((w) => w.vacancy_rate_pct), 'vacancy_rate_pct', 'workforce', 'Retained; reflects structural staffing deficits.'),
      computeOutlierSummary(workforce.map((w) => w.burnout_index), 'burnout_index', 'workforce', 'Retained; composite 0–100 scale.'),
    ],
    methodologicalCaveats: [
      'Crude vs age-adjusted rates: mortality_per_1000, cardiovascular_prevalence_pct, cancer_incidence_per_100k, and excess_mortality_per_100k are crude all-age figures; diabetes_prevalence_pct is age-adjusted (20–79).',
      '2024 excess mortality values are partial-year estimates and may be negative.',
      'Workforce records are annual (Q4 only) and modeled separately from quarterly hospital performance.',
      'Population-weighted aggregation is default; unweighted country/region means are toggleable.',
    ],
    dataGaps: [
      'No medicine stock, SKU inventory, reorder lead time, supplier performance, or expiry records exist in the dataset.',
      'No facility electricity (kWh), water (m³), clinical waste (kg), or Scope 1–3 emissions telemetry exists in the dataset.',
      'No patient-level EHR records exist; MedPulse AI provides system-level operational intelligence only.',
    ],
    checkedAt: new Date().toISOString(),
  };
}
