import { describe, expect, it } from 'vitest';
import { loadDataset } from '../dataLoader.ts';
import { buildPredictiveSuite, getScopedForecast } from '../predictive.ts';

describe('Phase 4 — Predictive Healthcare Intelligence & Governance', () => {
  const { dataset } = loadDataset();
  const bundle = buildPredictiveSuite(dataset);
  const { payload } = bundle;

  it('trains and evaluates all 5 prediction targets with strict chronological splits', () => {
    expect(payload.icuModel.trainPeriod).toContain('2018 Q3');
    expect(payload.icuModel.testPeriod).toContain('2023 Q3');
    expect(payload.ed4hrModel.targetMetric).toBe('ed_4hr_pct');
    expect(payload.electiveWaitModel.targetMetric).toBe('elective_wait_weeks');
    expect(payload.workforceVacancyModel.targetMetric).toBe('vacancy_rate_pct');
    expect(payload.workforceClassifier.targetDefinition.toLowerCase()).toContain('burnout');
  });

  it('separates annual Q4 workforce forecasts from quarterly operational forecasts', () => {
    expect(payload.icuModel.cadence).toBe('quarterly');
    expect(payload.ed4hrModel.cadence).toBe('quarterly');
    expect(payload.electiveWaitModel.cadence).toBe('quarterly');
    expect(payload.workforceVacancyModel.cadence).toBe('annual_q4');
    expect(payload.workforceClassifier.cadence).toBe('annual_q4');
    // Annual Q4 workforce regression uses lagged year-over-year Q4 transitions (212 * 6)
    expect(
      payload.workforceVacancyModel.trainSamples + payload.workforceVacancyModel.testSamples,
    ).toBe(212 * 6);
  });

  it('prevents target leakage and drops initial lag-history rows rather than peeking forward', () => {
    expect(payload.validationProtocol.toLowerCase()).toContain('chronological');
    // Quarterly models have 212 * 26 usable samples (dropping first 2 quarters due to t-1, t-2 lags)
    expect(payload.icuModel.trainSamples + payload.icuModel.testSamples).toBe(212 * 26);
    expect(payload.ed4hrModel.trainSamples + payload.ed4hrModel.testSamples).toBe(212 * 26);
    expect(payload.electiveWaitModel.trainSamples + payload.electiveWaitModel.testSamples).toBe(
      212 * 26,
    );
  });

  it('compares every regression target against Last-Observation and Seasonal-Naive baselines and applies honest promotion governance', () => {
    const targets = [
      payload.icuModel,
      payload.ed4hrModel,
      payload.electiveWaitModel,
      payload.workforceVacancyModel,
    ];
    for (const m of targets) {
      expect(Number.isFinite(m.metrics.testMae)).toBe(true);
      expect(Number.isFinite(m.metrics.baselineTestMae)).toBe(true);
      if (m.cadence === 'quarterly') {
        expect(Number.isFinite(m.metrics.seasonalBaselineTestMae)).toBe(true);
      }
      const bestBaseline =
        m.metrics.seasonalBaselineTestMae !== undefined
          ? Math.min(m.metrics.baselineTestMae, m.metrics.seasonalBaselineTestMae)
          : m.metrics.baselineTestMae;
      expect(m.metrics.beatsBestBaseline).toBe(m.metrics.testMae < bestBaseline);
    }
    expect(payload.modelRegistry.length).toBe(5);
    for (const entry of payload.modelRegistry) {
      expect(['validated_candidate', 'baseline_preferred']).toContain(entry.status);
    }
  });

  it('produces deterministic, repeatable metrics across repeated invocations', () => {
    const secondRun = buildPredictiveSuite(dataset);
    expect(secondRun.payload.icuModel.metrics.testMae).toBe(payload.icuModel.metrics.testMae);
    expect(secondRun.payload.ed4hrModel.metrics.testR2).toBe(payload.ed4hrModel.metrics.testR2);
    expect(secondRun.payload.workforceClassifier.metrics.rocAuc).toBe(
      payload.workforceClassifier.metrics.rocAuc,
    );
  });

  it('generates valid scoped country and health-system forecasts with prediction intervals and horizon labels', () => {
    const gbrIcu = getScopedForecast(dataset, bundle, {
      target: 'icu_occupancy_pct',
      iso3: 'GBR',
    });
    expect(gbrIcu.points.length).toBeGreaterThan(28);
    expect(gbrIcu.points.some((p) => p.split === 'forecast')).toBe(true);
    const firstForecast = gbrIcu.points.find((p) => p.split === 'forecast')!;
    expect(firstForecast.lower80).not.toBeNull();
    expect(firstForecast.upper80).not.toBeNull();
    expect(firstForecast.upper80!).toBeGreaterThanOrEqual(firstForecast.lower80!);

    const sysVacancy = getScopedForecast(dataset, bundle, {
      target: 'vacancy_rate_pct',
      systemId: dataset.systems[0].system_id,
    });
    expect(sysVacancy.target).toBe('vacancy_rate_pct');
    expect(sysVacancy.points.some((p) => p.split === 'forecast')).toBe(true);
  });
});
