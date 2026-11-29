import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDataset } from '../dataLoader.ts';
import {
  DatasetStore,
  validateDatasetBundle,
  validateSingleTableCsv,
  type TableKey,
} from '../ingestion.ts';

const CSV_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');

const TABLE_FILES: Record<TableKey, string> = {
  country: 'country_b8d0a646.csv',
  date: 'date_d96c5d6a.csv',
  health_system: 'health_system_32053d23.csv',
  health_performance: 'fact_health_performance_81708649.csv',
  workforce: 'workforce_6fed8883.csv',
};

function readBundledCsvs(): Array<{ fileName: string; csvText: string; tableHint: TableKey }> {
  return (Object.keys(TABLE_FILES) as TableKey[]).map((key) => {
    const fileName = TABLE_FILES[key];
    return {
      fileName,
      tableHint: key,
      csvText: fs.readFileSync(path.join(CSV_DIR, fileName), 'utf8'),
    };
  });
}

describe('Phase 1 — Data Ingestion, Validation & Atomic Dataset Store', () => {
  const { dataset: bundledDataset, audit: bundledAudit } = loadDataset();
  const bundledFiles = readBundledCsvs();

  it('0. Bundled data audit checks direct country keys, cross-table consistency, and Q4 year alignment', () => {
    expect(bundledAudit.foreignKeys.length).toBe(9);
    expect(bundledAudit.foreignKeys.every((check) => check.orphanCount === 0 && check.status === 'pass')).toBe(true);
  });

  it('1. Valid 5-CSV bundle passes schema, key, FK, and range validation and activates cleanly', () => {
    const store = new DatasetStore(bundledDataset);
    const stage = store.stageFiles(bundledFiles);
    expect(stage.validation.validForActivation).toBe(true);
    expect(stage.validation.totalErrors).toBe(0);
    expect(stage.validation.tableReports.country?.rowCount).toBe(32);
    expect(stage.validation.tableReports.date?.rowCount).toBe(28);
    expect(stage.validation.tableReports.health_system?.rowCount).toBe(212);
    expect(stage.validation.tableReports.health_performance?.rowCount).toBe(5936);
    expect(stage.validation.tableReports.workforce?.rowCount).toBe(1484);

    const commit = store.commitStaged('Verified Test Upload');
    expect(commit.activated).toBe(true);
    expect(commit.version?.version).toBe(2);
    expect(store.getActive().countries.length).toBe(32);
  });

  it('2. Missing required columns fail clearly with column-level diagnostic', () => {
    const badCountryCsv = 'country_id,iso3,country_name\n1,GBR,United Kingdom\n';
    const bundle = validateSingleTableCsv('country', badCountryCsv, 'country.csv');
    expect(bundle.report.valid).toBe(false);
    expect(bundle.report.missingRequiredColumns.length).toBeGreaterThan(0);
    expect(bundle.report.missingRequiredColumns).toContain('who_region');
  });

  it('3. Wrong data types fail clearly with row & column diagnostics', () => {
    const badTypeCsv = [
      'country_id,iso3,country_name,who_region,income_group,is_oecd_member,is_eu_member,healthcare_model,population_millions',
      'NOT_AN_INT,GBR,United Kingdom,EUR,High income,1,0,Beveridge,67.5',
    ].join('\n');
    const bundle = validateSingleTableCsv('country', badTypeCsv, 'country.csv');
    expect(bundle.report.valid).toBe(false);
    expect(bundle.report.issues.some((i) => i.severity === 'error')).toBe(true);
  });

  it('4. Duplicate primary keys fail clearly', () => {
    const dupPkCsv = [
      'country_id,iso3,country_name,who_region,income_group,is_oecd_member,is_eu_member,healthcare_model,population_millions',
      '1,GBR,United Kingdom,EUR,High income,1,0,Beveridge,67.5',
      '1,FRA,France,EUR,High income,1,1,Bismarck,65.2',
    ].join('\n');
    const bundle = validateSingleTableCsv('country', dupPkCsv, 'country.csv');
    expect(bundle.report.valid).toBe(false);
    expect(bundle.report.issues.some((i) => i.code === 'DUPLICATE_PK')).toBe(true);
  });

  it('5. Duplicate composite keys (system_id + date_id) fail clearly', () => {
    const perfLines = bundledFiles
      .find((f) => f.tableHint === 'health_performance')!
      .csvText.trim()
      .split('\n');
    const dupPerfCsv = [perfLines[0], perfLines[1], perfLines[1]].join('\n');
    const bundle = validateSingleTableCsv(
      'health_performance',
      dupPerfCsv,
      'health_performance.csv',
    );
    expect(bundle.report.valid).toBe(false);
    expect(bundle.report.issues.some((i) => i.code === 'DUPLICATE_COMPOSITE_KEY')).toBe(true);
  });

  it('6. Broken foreign keys fail cross-table validation', () => {
    const hsLines = bundledFiles
      .find((f) => f.tableHint === 'health_system')!
      .csvText.trim()
      .split('\n');
    const firstCols = hsLines[1].split(',');
    firstCols[1] = '9999';
    const corruptedHs = [hsLines[0], firstCols.join(','), ...hsLines.slice(2)].join('\n');

    const bundles = Object.fromEntries(
      bundledFiles.map((f) => [
        f.tableHint,
        validateSingleTableCsv(
          f.tableHint,
          f.tableHint === 'health_system' ? corruptedHs : f.csvText,
          f.fileName,
        ),
      ]),
    );
    const { summary } = validateDatasetBundle(bundles);
    expect(summary.validForActivation).toBe(false);
    expect(summary.relationshipIssues.some((i) => i.code === 'INVALID_FK')).toBe(true);
  });

  it('7. Country-id mismatch between fact row and health_system.country_id fails clearly', () => {
    const perfLines = bundledFiles
      .find((f) => f.tableHint === 'health_performance')!
      .csvText.trim()
      .split('\n');
    const headers = perfLines[0].replace(/^\uFEFF/, '').split(',');
    const countryIdx = headers.indexOf('country_id');
    const cols = perfLines[1].split(',');
    cols[countryIdx] = cols[countryIdx] === '1' ? '2' : '1';
    const mismatchedPerf = [perfLines[0], cols.join(','), ...perfLines.slice(2)].join('\n');

    const bundles = Object.fromEntries(
      bundledFiles.map((f) => [
        f.tableHint,
        validateSingleTableCsv(
          f.tableHint,
          f.tableHint === 'health_performance' ? mismatchedPerf : f.csvText,
          f.fileName,
        ),
      ]),
    );
    const { summary } = validateDatasetBundle(bundles);
    expect(summary.validForActivation).toBe(false);
    expect(summary.relationshipIssues.some((i) => i.code === 'COUNTRY_MISMATCH')).toBe(true);
  });

  it('8. Invalid numeric ranges (e.g. ICU occupancy > 100 or non-positive population) fail clearly', () => {
    const badRangeCountry = [
      'country_id,iso3,country_name,who_region,income_group,is_oecd_member,is_eu_member,healthcare_model,population_millions',
      '1,GBR,United Kingdom,EUR,High income,1,0,Beveridge,-5.0',
    ].join('\n');
    const cBundle = validateSingleTableCsv('country', badRangeCountry, 'country.csv');
    expect(cBundle.report.valid).toBe(false);

    const perfLines = bundledFiles
      .find((f) => f.tableHint === 'health_performance')!
      .csvText.trim()
      .split('\n');
    const headers = perfLines[0].replace(/^\uFEFF/, '').split(',');
    const icuIdx = headers.indexOf('icu_occupancy_pct');
    const cols = perfLines[1].split(',');
    cols[icuIdx] = '145';
    const badRangePerf = [perfLines[0], cols.join(',')].join('\n');
    const pBundle = validateSingleTableCsv(
      'health_performance',
      badRangePerf,
      'health_performance.csv',
    );
    expect(pBundle.report.valid).toBe(false);
  });

  it('9. Partial uploads stage cleanly without activating or breaking the active dataset', () => {
    const store = new DatasetStore(bundledDataset);
    const partial = store.stageFiles([bundledFiles[0], bundledFiles[1]]);
    expect(partial.validation.validForActivation).toBe(false);
    expect(partial.validation.missingTables).toEqual([
      'health_system',
      'health_performance',
      'workforce',
    ]);

    const commitAttempt = store.commitStaged('Partial');
    expect(commitAttempt.activated).toBe(false);
    expect(store.getVersionInfo().current.version).toBe(1);
    expect(store.getActive().performance.length).toBe(5936);
  });

  it('10. Invalid replacement upload fails safely without corrupting previous active valid dataset', () => {
    const store = new DatasetStore(bundledDataset);
    const badCountry = 'country_id,iso3\n1,GBR\n';
    const invalidFiles = bundledFiles.map((f) =>
      f.tableHint === 'country' ? { ...f, csvText: badCountry } : f,
    );
    store.stageFiles(invalidFiles);
    const commitAttempt = store.commitStaged('Broken Replacement');
    expect(commitAttempt.activated).toBe(false);
    expect(store.getVersionInfo().current.version).toBe(1);
    expect(store.getActive().countries.length).toBe(32);
    expect(store.getActive().workforce.length).toBe(1484);
  });
});
