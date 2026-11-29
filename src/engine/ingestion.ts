import Papa from 'papaparse';
import { z } from 'zod';
import { TABLE_DOCS } from './dataDictionary.ts';
import type {
  CountryRow,
  DateRow,
  HealthSystemRow,
  PandemicPhase,
  PerformanceRow,
  StarSchemaDataset,
  WorkforceRow,
} from './types.ts';

export type TableKey = 'country' | 'date' | 'health_system' | 'health_performance' | 'workforce';

export interface ValidationIssue {
  table: TableKey | 'relationships';
  rowNumber?: number;
  column?: string;
  code:
    | 'MISSING_TABLE'
    | 'MISSING_COLUMN'
    | 'DUPLICATE_PK'
    | 'DUPLICATE_COMPOSITE_KEY'
    | 'MISSING_REQUIRED_VALUE'
    | 'INVALID_TYPE'
    | 'INVALID_DATE'
    | 'INVALID_RANGE'
    | 'INVALID_FK'
    | 'COUNTRY_MISMATCH'
    | 'ROW_COUNT_MISMATCH';
  severity: 'error' | 'warning';
  message: string;
}

export interface TableValidationReport {
  table: TableKey;
  fileName: string;
  rowCount: number;
  expectedRowCount: number;
  columnCount: number;
  detectedColumns: string[];
  missingRequiredColumns: string[];
  missingValueCounts: Record<string, number>;
  duplicatePrimaryKeys: number;
  invalidRangeRows: number;
  valid: boolean;
  previewRows: Record<string, string>[];
  issues: ValidationIssue[];
}

export interface DatasetValidationSummary {
  complete: boolean;
  validForActivation: boolean;
  stagedTables: TableKey[];
  missingTables: TableKey[];
  tableReports: Record<TableKey, TableValidationReport | null>;
  relationshipIssues: ValidationIssue[];
  totalErrors: number;
  totalWarnings: number;
  validatedAt: string;
}

// Strict parsing helpers preserving missing optional measurements as NaN (never silently replaced with 0)
const boolFromCsv = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  const s = String(val ?? '').trim().toUpperCase();
  if (s === 'TRUE' || s === '1') return true;
  if (s === 'FALSE' || s === '0') return false;
  return val;
}, z.boolean());

const intFromCsv = z.preprocess((val) => {
  const s = String(val ?? '').trim();
  if (s === '') return undefined;
  const n = Number(s);
  return Number.isInteger(n) ? n : val;
}, z.number().int());

const requiredNumFromCsv = (min: number, max: number) =>
  z.preprocess((val) => {
    const s = String(val ?? '').trim();
    if (s === '') return undefined;
    const n = Number(s);
    return Number.isFinite(n) ? n : val;
  }, z.number().min(min).max(max));

// Optional measurement: empty string -> null (preserved as missing, NOT zero!), non-empty invalid -> validation error!
const optionalMetricFromCsv = (min: number, max: number) =>
  z.preprocess((val) => {
    const s = String(val ?? '').trim();
    if (s === '' || s.toLowerCase() === 'null' || s.toLowerCase() === 'na') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : val;
  }, z.number().min(min).max(max).nullable());

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const countryRowSchema = z.object({
  country_id: intFromCsv.refine((v) => v > 0, 'country_id must be positive'),
  iso3: z.string().trim().length(3),
  country_name: z.string().trim().min(1),
  who_region: z.string().trim().min(1),
  income_group: z.string().trim().min(1),
  is_oecd_member: boolFromCsv,
  is_eu_member: boolFromCsv,
  healthcare_model: z.string().trim().min(1),
  population_millions: requiredNumFromCsv(0.01, 5000),
});

const dateRowSchema = z.object({
  date_id: intFromCsv.refine((v) => v > 0, 'date_id must be positive'),
  quarter_start_date: z.string().trim().regex(isoDateRegex, 'Expected YYYY-MM-DD'),
  quarter_end_date: z.string().trim().regex(isoDateRegex, 'Expected YYYY-MM-DD'),
  year: intFromCsv.refine((v) => v >= 2000 && v <= 2100, 'Invalid year'),
  quarter: intFromCsv.refine((v) => v >= 1 && v <= 4, 'Quarter must be 1–4'),
  year_quarter: z.string().trim().min(6),
  uk_fiscal_year: z.string().trim().min(4),
  pandemic_phase: z.enum(['Pre-Pandemic', 'Acute Pandemic', 'Recovery', 'Post-Pandemic']),
  is_acute_pandemic: boolFromCsv,
});

const healthSystemRowSchema = z.object({
  system_id: intFromCsv.refine((v) => v > 0, 'system_id must be positive'),
  country_id: intFromCsv.refine((v) => v > 0, 'country_id must be positive'),
  system_code: z.string().trim().min(2),
  system_name: z.string().trim().min(2),
  area_type: z.string().trim().min(1),
  population_thousands: requiredNumFromCsv(1, 5_000_000),
  hospitals_count: intFromCsv.refine((v) => v >= 0 && v <= 100_000, 'Invalid hospitals_count'),
});

const healthPerformanceRowSchema = z.object({
  perf_id: z.preprocess((v) => {
    const s = String(v ?? '').trim();
    if (!s) return undefined;
    const n = Number(s);
    return Number.isInteger(n) ? n : v;
  }, z.number().int().optional()),
  system_id: intFromCsv.refine((v) => v > 0, 'system_id must be positive'),
  country_id: intFromCsv.refine((v) => v > 0, 'country_id must be positive'),
  date_id: intFromCsv.refine((v) => v > 0, 'date_id must be positive'),
  beds_per_1000: optionalMetricFromCsv(0, 50),
  icu_occupancy_pct: optionalMetricFromCsv(0, 100),
  ed_4hr_pct: optionalMetricFromCsv(0, 100),
  elective_wait_weeks: optionalMetricFromCsv(0, 300),
  // Excess mortality explicitly allows negative values!
  excess_mortality_per_100k: optionalMetricFromCsv(-500, 1500),
  mortality_per_1000: optionalMetricFromCsv(0, 100),
  readmission_30d_pct: optionalMetricFromCsv(0, 100),
  avg_length_of_stay_days: optionalMetricFromCsv(0, 180),
  cardiovascular_prevalence_pct: optionalMetricFromCsv(0, 100),
  diabetes_prevalence_pct: optionalMetricFromCsv(0, 100),
  cancer_incidence_per_100k: optionalMetricFromCsv(0, 5000),
  respiratory_illness_pct: optionalMetricFromCsv(0, 100),
  health_spend_per_capita_usd: optionalMetricFromCsv(0, 100_000),
});

const workforceRowSchema = z.object({
  workforce_id: z.preprocess((v) => {
    const s = String(v ?? '').trim();
    if (!s) return undefined;
    const n = Number(s);
    return Number.isInteger(n) ? n : v;
  }, z.number().int().optional()),
  system_id: intFromCsv.refine((v) => v > 0, 'system_id must be positive'),
  country_id: intFromCsv.refine((v) => v > 0, 'country_id must be positive'),
  date_id: intFromCsv.refine((v) => v > 0, 'date_id must be positive'),
  survey_year: intFromCsv.refine((v) => v >= 2000 && v <= 2100, 'Invalid survey_year'),
  doctors_per_1000: optionalMetricFromCsv(0, 50),
  nurses_per_1000: optionalMetricFromCsv(0, 100),
  vacancy_rate_pct: optionalMetricFromCsv(0, 100),
  burnout_index: optionalMetricFromCsv(0, 100),
  international_recruit_pct: optionalMetricFromCsv(0, 100),
});

export function parseCsvText(csvText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const parsed = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
    transform: (v) => (typeof v === 'string' ? v.trim() : v),
  });
  const headers = (parsed.meta.fields ?? []).filter((h) => h.length > 0);
  const rows = parsed.data.filter((row) =>
    Object.values(row).some((val) => String(val ?? '').trim().length > 0),
  );
  return { headers, rows };
}

export function detectTableFromHeaders(headers: string[], fileName = ''): TableKey | null {
  const set = new Set(headers.map((h) => h.trim()));
  if (set.has('iso3') && set.has('country_name') && set.has('who_region')) return 'country';
  if (set.has('quarter_start_date') && set.has('pandemic_phase')) return 'date';
  if (set.has('system_code') && set.has('hospitals_count')) return 'health_system';
  if (set.has('icu_occupancy_pct') || set.has('elective_wait_weeks') || set.has('perf_id')) {
    return 'health_performance';
  }
  if (set.has('burnout_index') || set.has('vacancy_rate_pct') || set.has('workforce_id')) {
    return 'workforce';
  }

  const lower = fileName.toLowerCase();
  if (lower.includes('country')) return 'country';
  if (lower.includes('date')) return 'date';
  if (lower.includes('health_system')) return 'health_system';
  if (lower.includes('performance')) return 'health_performance';
  if (lower.includes('workforce')) return 'workforce';
  return null;
}

export interface ParsedTableBundle {
  table: TableKey;
  report: TableValidationReport;
  normalizedRows: unknown[];
}

const EXPECTED_MAP: Record<TableKey, { expectedRows: number; requiredCols: string[] }> = {
  country: {
    expectedRows: 32,
    requiredCols: TABLE_DOCS.find((t) => t.table === 'country')!.requiredColumns,
  },
  date: {
    expectedRows: 28,
    requiredCols: TABLE_DOCS.find((t) => t.table === 'date')!.requiredColumns,
  },
  health_system: {
    expectedRows: 212,
    requiredCols: TABLE_DOCS.find((t) => t.table === 'health_system')!.requiredColumns,
  },
  health_performance: {
    expectedRows: 5936,
    requiredCols: TABLE_DOCS.find((t) => t.table === 'health_performance')!.requiredColumns,
  },
  workforce: {
    expectedRows: 1484,
    requiredCols: TABLE_DOCS.find((t) => t.table === 'workforce')!.requiredColumns,
  },
};

export function validateSingleTableCsv(
  table: TableKey,
  csvText: string,
  fileName: string,
): ParsedTableBundle {
  const { headers, rows } = parseCsvText(csvText);
  const spec = EXPECTED_MAP[table];
  const issues: ValidationIssue[] = [];
  const headerSet = new Set(headers);
  const missingRequiredColumns = spec.requiredCols.filter((c) => !headerSet.has(c));

  for (const col of missingRequiredColumns) {
    issues.push({
      table,
      column: col,
      code: 'MISSING_COLUMN',
      severity: 'error',
      message: `Required column "${col}" is missing from ${fileName}.`,
    });
  }

  if (rows.length !== spec.expectedRows) {
    issues.push({
      table,
      code: 'ROW_COUNT_MISMATCH',
      severity: 'warning',
      message: `Observed ${rows.length.toLocaleString()} rows (standard full challenge dataset expects ${spec.expectedRows.toLocaleString()}). Partial or custom datasets remain inspectable.`,
    });
  }

  const missingValueCounts: Record<string, number> = {};
  for (const h of headers) missingValueCounts[h] = 0;

  let duplicatePrimaryKeys = 0;
  let invalidRangeRows = 0;
  const seenKeys = new Set<string>();
  const normalizedRows: unknown[] = [];

  const toNumOrNaN = (v: number | null) => (v === null ? Number.NaN : v);

  rows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // 1-indexed including header row
    for (const h of headers) {
      const val = String(rawRow[h] ?? '').trim();
      if (val === '' || val.toLowerCase() === 'null' || val.toLowerCase() === 'na') {
        missingValueCounts[h] = (missingValueCounts[h] ?? 0) + 1;
      }
    }

    if (missingRequiredColumns.length > 0) return;

    if (table === 'country') {
      const parsed = countryRowSchema.safeParse(rawRow);
      if (!parsed.success) {
        invalidRangeRows++;
        for (const err of parsed.error.issues) {
          const col = String(err.path[0] ?? '');
          issues.push({
            table,
            rowNumber,
            column: col,
            code: err.message.includes('Number') || err.code === 'too_small' || err.code === 'too_big' ? 'INVALID_RANGE' : 'INVALID_TYPE',
            severity: 'error',
            message: `Row ${rowNumber} (${col}): ${err.message}`,
          });
        }
        return;
      }
      const key = String(parsed.data.country_id);
      if (seenKeys.has(key)) {
        duplicatePrimaryKeys++;
        issues.push({
          table,
          rowNumber,
          column: 'country_id',
          code: 'DUPLICATE_PK',
          severity: 'error',
          message: `Duplicate country_id ${key} at row ${rowNumber}.`,
        });
      }
      seenKeys.add(key);
      normalizedRows.push(parsed.data as CountryRow);
    } else if (table === 'date') {
      const parsed = dateRowSchema.safeParse(rawRow);
      if (!parsed.success) {
        invalidRangeRows++;
        for (const err of parsed.error.issues) {
          const col = String(err.path[0] ?? '');
          issues.push({
            table,
            rowNumber,
            column: col,
            code: col.includes('date') ? 'INVALID_DATE' : 'INVALID_RANGE',
            severity: 'error',
            message: `Row ${rowNumber} (${col}): ${err.message}`,
          });
        }
        return;
      }
      // Verify valid calendar date ordering
      const dStart = Date.parse(parsed.data.quarter_start_date);
      const dEnd = Date.parse(parsed.data.quarter_end_date);
      if (Number.isNaN(dStart) || Number.isNaN(dEnd) || dEnd < dStart) {
        invalidRangeRows++;
        issues.push({
          table,
          rowNumber,
          column: 'quarter_start_date',
          code: 'INVALID_DATE',
          severity: 'error',
          message: `Row ${rowNumber}: quarter_end_date must be a valid calendar date on or after quarter_start_date.`,
        });
        return;
      }
      const key = String(parsed.data.date_id);
      if (seenKeys.has(key)) {
        duplicatePrimaryKeys++;
        issues.push({
          table,
          rowNumber,
          column: 'date_id',
          code: 'DUPLICATE_PK',
          severity: 'error',
          message: `Duplicate date_id ${key} at row ${rowNumber}.`,
        });
      }
      seenKeys.add(key);
      normalizedRows.push(parsed.data as DateRow);
    } else if (table === 'health_system') {
      const parsed = healthSystemRowSchema.safeParse(rawRow);
      if (!parsed.success) {
        invalidRangeRows++;
        for (const err of parsed.error.issues) {
          const col = String(err.path[0] ?? '');
          issues.push({
            table,
            rowNumber,
            column: col,
            code: 'INVALID_RANGE',
            severity: 'error',
            message: `Row ${rowNumber} (${col}): ${err.message}`,
          });
        }
        return;
      }
      const key = String(parsed.data.system_id);
      if (seenKeys.has(key)) {
        duplicatePrimaryKeys++;
        issues.push({
          table,
          rowNumber,
          column: 'system_id',
          code: 'DUPLICATE_PK',
          severity: 'error',
          message: `Duplicate system_id ${key} at row ${rowNumber}.`,
        });
      }
      seenKeys.add(key);
      normalizedRows.push(parsed.data as HealthSystemRow);
    } else if (table === 'health_performance') {
      const parsed = healthPerformanceRowSchema.safeParse(rawRow);
      if (!parsed.success) {
        invalidRangeRows++;
        for (const err of parsed.error.issues) {
          const col = String(err.path[0] ?? '');
          issues.push({
            table,
            rowNumber,
            column: col,
            code: err.code === 'too_small' || err.code === 'too_big' ? 'INVALID_RANGE' : 'INVALID_TYPE',
            severity: 'error',
            message: `Row ${rowNumber} (${col}): ${err.message}`,
          });
        }
        return;
      }
      const compKey = `${parsed.data.system_id}:${parsed.data.date_id}`;
      if (seenKeys.has(compKey)) {
        duplicatePrimaryKeys++;
        issues.push({
          table,
          rowNumber,
          column: 'system_id,date_id',
          code: 'DUPLICATE_COMPOSITE_KEY',
          severity: 'error',
          message: `Duplicate (system_id=${parsed.data.system_id}, date_id=${parsed.data.date_id}) at row ${rowNumber}.`,
        });
      }
      seenKeys.add(compKey);
      const perfRow: PerformanceRow = {
        perf_id: parsed.data.perf_id ?? idx + 1,
        system_id: parsed.data.system_id,
        country_id: parsed.data.country_id,
        date_id: parsed.data.date_id,
        beds_per_1000: toNumOrNaN(parsed.data.beds_per_1000),
        icu_occupancy_pct: toNumOrNaN(parsed.data.icu_occupancy_pct),
        ed_4hr_pct: toNumOrNaN(parsed.data.ed_4hr_pct),
        elective_wait_weeks: toNumOrNaN(parsed.data.elective_wait_weeks),
        excess_mortality_per_100k: toNumOrNaN(parsed.data.excess_mortality_per_100k),
        mortality_per_1000: toNumOrNaN(parsed.data.mortality_per_1000),
        readmission_30d_pct: toNumOrNaN(parsed.data.readmission_30d_pct),
        avg_length_of_stay_days: toNumOrNaN(parsed.data.avg_length_of_stay_days),
        cardiovascular_prevalence_pct: toNumOrNaN(parsed.data.cardiovascular_prevalence_pct),
        diabetes_prevalence_pct: toNumOrNaN(parsed.data.diabetes_prevalence_pct),
        cancer_incidence_per_100k: toNumOrNaN(parsed.data.cancer_incidence_per_100k),
        respiratory_illness_pct: toNumOrNaN(parsed.data.respiratory_illness_pct),
        health_spend_per_capita_usd: toNumOrNaN(parsed.data.health_spend_per_capita_usd),
      };
      normalizedRows.push(perfRow);
    } else if (table === 'workforce') {
      const parsed = workforceRowSchema.safeParse(rawRow);
      if (!parsed.success) {
        invalidRangeRows++;
        for (const err of parsed.error.issues) {
          const col = String(err.path[0] ?? '');
          issues.push({
            table,
            rowNumber,
            column: col,
            code: err.code === 'too_small' || err.code === 'too_big' ? 'INVALID_RANGE' : 'INVALID_TYPE',
            severity: 'error',
            message: `Row ${rowNumber} (${col}): ${err.message}`,
          });
        }
        return;
      }
      const compKey = `${parsed.data.system_id}:${parsed.data.date_id}`;
      if (seenKeys.has(compKey)) {
        duplicatePrimaryKeys++;
        issues.push({
          table,
          rowNumber,
          column: 'system_id,date_id',
          code: 'DUPLICATE_COMPOSITE_KEY',
          severity: 'error',
          message: `Duplicate workforce (system_id=${parsed.data.system_id}, date_id=${parsed.data.date_id}) at row ${rowNumber}.`,
        });
      }
      seenKeys.add(compKey);
      const workRow: WorkforceRow = {
        workforce_id: parsed.data.workforce_id ?? idx + 1,
        system_id: parsed.data.system_id,
        country_id: parsed.data.country_id,
        date_id: parsed.data.date_id,
        survey_year: parsed.data.survey_year,
        doctors_per_1000: toNumOrNaN(parsed.data.doctors_per_1000),
        nurses_per_1000: toNumOrNaN(parsed.data.nurses_per_1000),
        vacancy_rate_pct: toNumOrNaN(parsed.data.vacancy_rate_pct),
        burnout_index: toNumOrNaN(parsed.data.burnout_index),
        international_recruit_pct: toNumOrNaN(parsed.data.international_recruit_pct),
      };
      normalizedRows.push(workRow);
    }
  });

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const report: TableValidationReport = {
    table,
    fileName,
    rowCount: rows.length,
    expectedRowCount: spec.expectedRows,
    columnCount: headers.length,
    detectedColumns: headers,
    missingRequiredColumns,
    missingValueCounts,
    duplicatePrimaryKeys,
    invalidRangeRows,
    valid: errorCount === 0 && rows.length > 0,
    previewRows: rows.slice(0, 8),
    issues: issues.slice(0, 50),
  };

  return { table, report, normalizedRows };
}

export function validateDatasetBundle(
  bundles: Partial<Record<TableKey, ParsedTableBundle>>,
): { summary: DatasetValidationSummary; dataset: StarSchemaDataset | null } {
  const allTables: TableKey[] = [
    'country',
    'date',
    'health_system',
    'health_performance',
    'workforce',
  ];
  const stagedTables = allTables.filter((t) => Boolean(bundles[t]));
  const missingTables = allTables.filter((t) => !bundles[t]);
  const relationshipIssues: ValidationIssue[] = [];

  for (const mt of missingTables) {
    relationshipIssues.push({
      table: 'relationships',
      code: 'MISSING_TABLE',
      severity: 'error',
      message: `Required table "${mt}" has not been uploaded yet.`,
    });
  }

  const countries = (bundles.country?.normalizedRows ?? []) as CountryRow[];
  const dates = (bundles.date?.normalizedRows ?? []) as DateRow[];
  const systems = (bundles.health_system?.normalizedRows ?? []) as HealthSystemRow[];
  const performance = (bundles.health_performance?.normalizedRows ?? []) as PerformanceRow[];
  const workforce = (bundles.workforce?.normalizedRows ?? []) as WorkforceRow[];

  const countryById = new Map(countries.map((c) => [c.country_id, c]));
  const countryByIso3 = new Map(countries.map((c) => [c.iso3, c]));
  const dateById = new Map(dates.map((d) => [d.date_id, d]));
  const systemById = new Map(systems.map((s) => [s.system_id, s]));

  // Validate all 7 relational FKs + cross-join country consistency whenever tables are present
  if (bundles.country && bundles.health_system) {
    for (const s of systems) {
      if (!countryById.has(s.country_id)) {
        relationshipIssues.push({
          table: 'relationships',
          column: 'health_system.country_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `health_system ${s.system_code} references unknown country_id=${s.country_id}.`,
        });
      }
    }
  }

  if (bundles.health_performance) {
    for (let i = 0; i < performance.length; i++) {
      const p = performance[i];
      if (bundles.health_system && !systemById.has(p.system_id)) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'health_performance.system_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `health_performance row ${i + 2} references unknown system_id=${p.system_id}.`,
        });
      }
      if (bundles.country && !countryById.has(p.country_id)) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'health_performance.country_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `health_performance row ${i + 2} references unknown country_id=${p.country_id}.`,
        });
      }
      if (bundles.date && !dateById.has(p.date_id)) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'health_performance.date_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `health_performance row ${i + 2} references unknown date_id=${p.date_id}.`,
        });
      }
      // Country consistency check across star-schema joins
      const sys = systemById.get(p.system_id);
      if (sys && sys.country_id !== p.country_id) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'country_id',
          code: 'COUNTRY_MISMATCH',
          severity: 'error',
          message: `health_performance row ${i + 2}: country_id=${p.country_id} does not match health_system ${sys.system_code} country_id=${sys.country_id}.`,
        });
      }
    }
  }

  if (bundles.workforce) {
    for (let i = 0; i < workforce.length; i++) {
      const w = workforce[i];
      if (bundles.health_system && !systemById.has(w.system_id)) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'workforce.system_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `workforce row ${i + 2} references unknown system_id=${w.system_id}.`,
        });
      }
      if (bundles.country && !countryById.has(w.country_id)) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'workforce.country_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `workforce row ${i + 2} references unknown country_id=${w.country_id}.`,
        });
      }
      if (bundles.date && !dateById.has(w.date_id)) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'workforce.date_id',
          code: 'INVALID_FK',
          severity: 'error',
          message: `workforce row ${i + 2} references unknown date_id=${w.date_id}.`,
        });
      }
      const sys = systemById.get(w.system_id);
      if (sys && sys.country_id !== w.country_id) {
        relationshipIssues.push({
          table: 'relationships',
          rowNumber: i + 2,
          column: 'country_id',
          code: 'COUNTRY_MISMATCH',
          severity: 'error',
          message: `workforce row ${i + 2}: country_id=${w.country_id} does not match health_system ${sys.system_code} country_id=${sys.country_id}.`,
        });
      }
    }
  }

  const tableReports: Record<TableKey, TableValidationReport | null> = {
    country: bundles.country?.report ?? null,
    date: bundles.date?.report ?? null,
    health_system: bundles.health_system?.report ?? null,
    health_performance: bundles.health_performance?.report ?? null,
    workforce: bundles.workforce?.report ?? null,
  };

  let totalErrors = relationshipIssues.filter((i) => i.severity === 'error').length;
  let totalWarnings = relationshipIssues.filter((i) => i.severity === 'warning').length;
  for (const t of allTables) {
    const rep = tableReports[t];
    if (rep) {
      totalErrors += rep.issues.filter((i) => i.severity === 'error').length;
      totalWarnings += rep.issues.filter((i) => i.severity === 'warning').length;
    }
  }

  const complete = missingTables.length === 0;
  const validForActivation = complete && totalErrors === 0;

  const summary: DatasetValidationSummary = {
    complete,
    validForActivation,
    stagedTables,
    missingTables,
    tableReports,
    relationshipIssues: relationshipIssues.slice(0, 60),
    totalErrors,
    totalWarnings,
    validatedAt: new Date().toISOString(),
  };

  const dataset: StarSchemaDataset | null = validForActivation
    ? {
        countries,
        systems,
        dates: dates.map((d) => ({ ...d, pandemic_phase: d.pandemic_phase as PandemicPhase })),
        performance,
        workforce,
        countryById,
        countryByIso3,
        systemById,
        dateById,
      }
    : null;

  return { summary, dataset };
}

export interface DatasetVersionRecord {
  version: number;
  label: string;
  activatedAt: string;
  source: 'bundled_default' | 'user_upload';
  counts: Record<TableKey, number>;
}

/**
 * Atomic dataset manager guaranteeing that invalid or partial staged uploads
 * NEVER corrupt the currently active validated dataset.
 */
export class DatasetStore {
  private activeDataset: StarSchemaDataset;
  private activeVersion: DatasetVersionRecord;
  private versionHistory: DatasetVersionRecord[];
  private stagedBundles: Partial<Record<TableKey, ParsedTableBundle>> = {};

  constructor(initialDataset: StarSchemaDataset, label = 'Challenge Synthetic Dataset v1 (Bundled)') {
    this.activeDataset = initialDataset;
    this.activeVersion = {
      version: 1,
      label,
      activatedAt: new Date().toISOString(),
      source: 'bundled_default',
      counts: {
        country: initialDataset.countries.length,
        date: initialDataset.dates.length,
        health_system: initialDataset.systems.length,
        health_performance: initialDataset.performance.length,
        workforce: initialDataset.workforce.length,
      },
    };
    this.versionHistory = [this.activeVersion];
  }

  getActive(): StarSchemaDataset {
    return this.activeDataset;
  }

  getVersionInfo(): { current: DatasetVersionRecord; history: DatasetVersionRecord[] } {
    return { current: this.activeVersion, history: this.versionHistory };
  }

  stageFiles(files: Array<{ fileName: string; csvText: string; tableHint?: TableKey }>): {
    identified: Array<{ fileName: string; table: TableKey | null; error?: string }>;
    validation: DatasetValidationSummary;
  } {
    const identified: Array<{ fileName: string; table: TableKey | null; error?: string }> = [];
    for (const f of files) {
      const { headers } = parseCsvText(f.csvText);
      const detected = f.tableHint ?? detectTableFromHeaders(headers, f.fileName);
      if (!detected) {
        identified.push({
          fileName: f.fileName,
          table: null,
          error: 'Could not identify table from CSV headers. Expected country, date, health_system, health_performance, or workforce columns.',
        });
        continue;
      }
      const bundle = validateSingleTableCsv(detected, f.csvText, f.fileName);
      this.stagedBundles[detected] = bundle;
      identified.push({ fileName: f.fileName, table: detected });
    }
    const { summary } = validateDatasetBundle(this.stagedBundles);
    return { identified, validation: summary };
  }

  getStagingValidation(): DatasetValidationSummary {
    return validateDatasetBundle(this.stagedBundles).summary;
  }

  clearStaging(): void {
    this.stagedBundles = {};
  }

  commitStaged(label?: string): {
    activated: boolean;
    validation: DatasetValidationSummary;
    version?: DatasetVersionRecord;
  } {
    const { summary, dataset } = validateDatasetBundle(this.stagedBundles);
    if (!summary.validForActivation || !dataset) {
      // Previous active dataset remains completely untouched!
      return { activated: false, validation: summary };
    }
    const nextVersion: DatasetVersionRecord = {
      version: this.activeVersion.version + 1,
      label: label?.trim() || `Uploaded Dataset v${this.activeVersion.version + 1}`,
      activatedAt: new Date().toISOString(),
      source: 'user_upload',
      counts: {
        country: dataset.countries.length,
        date: dataset.dates.length,
        health_system: dataset.systems.length,
        health_performance: dataset.performance.length,
        workforce: dataset.workforce.length,
      },
    };
    this.activeDataset = dataset;
    this.activeVersion = nextVersion;
    this.versionHistory = [nextVersion, ...this.versionHistory].slice(0, 10);
    this.stagedBundles = {};
    return { activated: true, validation: summary, version: nextVersion };
  }

  resetTo(defaultDataset: StarSchemaDataset): DatasetVersionRecord {
    const nextVersion: DatasetVersionRecord = {
      version: this.activeVersion.version + 1,
      label: 'Challenge Synthetic Dataset (Restored Default)',
      activatedAt: new Date().toISOString(),
      source: 'bundled_default',
      counts: {
        country: defaultDataset.countries.length,
        date: defaultDataset.dates.length,
        health_system: defaultDataset.systems.length,
        health_performance: defaultDataset.performance.length,
        workforce: defaultDataset.workforce.length,
      },
    };
    this.activeDataset = defaultDataset;
    this.activeVersion = nextVersion;
    this.versionHistory = [nextVersion, ...this.versionHistory].slice(0, 10);
    this.stagedBundles = {};
    return nextVersion;
  }
}
