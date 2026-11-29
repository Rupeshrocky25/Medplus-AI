import { describe, expect, it } from 'vitest';
import { loadDataset } from '../dataLoader.ts';
import {
  computeResilienceScores,
  DEFAULT_RESILIENCE_WEIGHTS,
  normalizeWeights,
} from '../resilience.ts';

describe('MEDPULSE Healthcare Resilience Score Engine', () => {
  const { dataset } = loadDataset();

  it('produces 0-100 scores for all 32 countries with explicit non-WHO analytical label', () => {
    const res = computeResilienceScores(dataset);
    expect(res.indicatorLabel).toContain('NOT an official WHO');
    expect(res.countries.length).toBe(32);
    for (const c of res.countries) {
      expect(c.overallScore).toBeGreaterThanOrEqual(0);
      expect(c.overallScore).toBeLessThanOrEqual(100);
      expect(c.rank).toBeGreaterThanOrEqual(1);
      expect(c.rank).toBeLessThanOrEqual(32);
    }
    expect(res.annualGlobalTrajectory.length).toBe(7);
    expect(res.phaseGlobalSummary.length).toBe(4);
  });

  it('shows resilience degradation during Acute Pandemic compared to Pre-Pandemic', () => {
    const res = computeResilienceScores(dataset);
    const pre = res.phaseGlobalSummary.find((p) => p.phase === 'Pre-Pandemic');
    const acute = res.phaseGlobalSummary.find((p) => p.phase === 'Acute Pandemic');
    expect(pre).toBeDefined();
    expect(acute).toBeDefined();
    expect(acute!.overallScore).toBeLessThan(pre!.overallScore);
  });

  it('normalizes arbitrary pillar weights cleanly to 100% and computes rank sensitivity', () => {
    const norm = normalizeWeights({ urgentCare: 60, electiveBacklog: 20, criticalCare: 10, workforceStability: 10 });
    expect(norm.urgentCare + norm.electiveBacklog + norm.criticalCare + norm.workforceStability).toBeCloseTo(100, 1);

    const eqRes = computeResilienceScores(dataset, {}, DEFAULT_RESILIENCE_WEIGHTS);
    expect(eqRes.sensitivitySummary.maxAbsRankShift).toBe(0);

    const skewedRes = computeResilienceScores(dataset, {}, {
      urgentCare: 60,
      electiveBacklog: 10,
      criticalCare: 15,
      workforceStability: 15,
    });
    expect(skewedRes.appliedWeightsPct.urgentCare).toBe(60);
    expect(skewedRes.sensitivitySummary.maxAbsRankShift).toBeGreaterThanOrEqual(1);
  });

  it('renormalizes active weights cleanly instead of imputing zero when a pillar is missing', () => {
    // Filter to a dataset slice with empty workforce rows to verify graceful weight renormalization
    const noWorkforceDataset = { ...dataset, workforce: [] };
    const res = computeResilienceScores(noWorkforceDataset);
    expect(res.countries.length).toBe(32);
    for (const c of res.countries) {
      expect(c.pillars.workforceStability).toBeNull();
      expect(c.missingPillarsCount).toBe(1);
      expect(c.overallScore).toBeGreaterThan(0);
    }
  });

  it('does not reward low ICU occupancy or punish high occupancy without a validated target range', () => {
    const baseline = computeResilienceScores(dataset);
    const extremeOccupancyDataset = {
      ...dataset,
      performance: dataset.performance.map((row) => ({
        ...row,
        icu_occupancy_pct: row.icu_occupancy_pct < 50 ? 0 : 100,
      })),
    };
    const changed = computeResilienceScores(extremeOccupancyDataset);
    expect(changed.countries.map((c) => c.overallScore)).toEqual(baseline.countries.map((c) => c.overallScore));
    expect(changed.methodologyNote).toContain('excluded from scoring');
    expect(changed.methodologyNote).toContain('no defensible universal target band');
  });
});
