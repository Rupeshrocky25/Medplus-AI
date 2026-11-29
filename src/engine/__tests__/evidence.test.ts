import { describe, expect, it } from 'vitest';
import { loadDataset } from '../dataLoader.ts';
import { buildEvidenceIntelligence } from '../evidenceEngine.ts';
import {
  correlation,
  mean,
  median,
  percentagePointChange,
  periodComparison,
  ranking,
  relativePercentChange,
  sum,
  trendSlope,
  weightedMean,
} from '../stats.ts';

describe('Phase 2 — Statistical Primitives & Healthcare Evidence Engine', () => {
  describe('Reusable Statistical Primitives (hand-verified & edge cases)', () => {
    it('computes sum, mean, median, and ignores null/undefined/NaN safely', () => {
      expect(sum([10, null, 20, undefined, Number.NaN, 30])).toBe(60);
      expect(mean([10, null, 20, 30])).toBe(20);
      expect(mean([null, undefined])).toBeNull();
      expect(median([10, 40, 20, 30])).toBe(25);
      expect(median([5, 1, 9])).toBe(5);
    });

    it('distinguishes simple mean from population-weighted mean for unequal populations', () => {
      const simple = mean([1000, 5000]);
      const weighted = weightedMean([
        { value: 1000, weight: 1 },
        { value: 5000, weight: 99 },
      ]);
      expect(simple).toBe(3000);
      expect(weighted).toBeCloseTo(4960, 6);
    });

    it('guards relative percent change on zero and negative baselines (e.g. excess mortality)', () => {
      const zeroBase = relativePercentChange(0, 12);
      expect(zeroBase.defined).toBe(false);
      expect(zeroBase.valuePct).toBeNull();
      expect(zeroBase.reason).toBeTruthy();

      const negBase = relativePercentChange(-2.5, 45.0);
      expect(negBase.defined).toBe(false);
      expect(negBase.valuePct).toBeNull();
      expect(negBase.reason).toBeTruthy();

      const posBase = relativePercentChange(50, 65);
      expect(posBase.defined).toBe(true);
      expect(posBase.valuePct).toBeCloseTo(30, 6);
      expect(percentagePointChange(50, 65)).toBe(15);
    });

    it('computes exact Pearson r, Spearman rho, p-value, ranking, period comparison, and trend slope', () => {
      const corr = correlation([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
      expect(corr.sampleSize).toBe(5);
      expect(corr.pearsonR).toBeCloseTo(1, 4);
      expect(corr.spearmanRho).toBeCloseTo(1, 4);

      const ranked = ranking(
        [
          { id: 'A', val: 80 },
          { id: 'B', val: 95 },
          { id: 'C', val: 60 },
        ],
        (x) => x.val,
        'desc',
      );
      expect(ranked[0].item.id).toBe('B');
      expect(ranked[0].rank).toBe(1);

      const cmp = periodComparison([-1.0, -2.0], [30.0, 40.0], 'per 100k');
      expect(cmp.beforeMean).toBeCloseTo(-1.5, 3);
      expect(cmp.afterMean).toBeCloseTo(35.0, 3);
      expect(cmp.relativeChange.defined).toBe(false);
      expect(cmp.relativeChange.valuePct).toBeNull();

      const slope = trendSlope([
        { x: 0, y: 10 },
        { x: 1, y: 12 },
        { x: 2, y: 14 },
      ]);
      expect(slope.slopePerStep).toBeCloseTo(2, 4);
      expect(slope.r2).toBeCloseTo(1, 4);
    });
  });

  describe('Full A–F Evidence Engine on Validated Hackathon Dataset', () => {
    const { dataset } = loadDataset();
    const evidence = buildEvidenceIntelligence(dataset, {
      aggregationMode: 'population_weighted',
    });

    it('A. Capacity & Critical Care: ICU acute surge, ED 4hr trough, and staffed-capacity explanation', () => {
      expect(evidence.capacityAndCriticalCare.icuPreVsAcuteByCountry.length).toBe(32);
      expect(evidence.capacityAndCriticalCare.edQuarterlyTrend.length).toBe(28);
      expect(evidence.capacityAndCriticalCare.edTrough.valuePct).not.toBeNull();
      expect(evidence.capacityAndCriticalCare.edTrough.valuePct!).toBeLessThan(80);
      expect(evidence.capacityAndCriticalCare.staffedCapacityExplanation.toLowerCase()).toContain(
        'staffed',
      );
    });

    it('B. Elective Backlog: 2019 vs 2021 counts, Nordic+Germany post-2021, UK vs EU annual', () => {
      const s = evidence.electiveBacklog.year2019Vs2021Summary;
      expect(s.countriesIncreased + s.countriesDecreased + s.countriesUnchanged).toBe(32);
      expect(s.countriesIncreased).toBeGreaterThan(20);
      expect(evidence.electiveBacklog.nordicGermanyPost2021Quarterly.length).toBeGreaterThan(8);
      expect(evidence.electiveBacklog.ukVsEuAnnual.length).toBe(7);
    });

    it('C. Spending: reports both simple EU country mean and population-weighted EU mean explicitly', () => {
      expect(evidence.spending.ukVsEuAnnual.length).toBe(7);
      const latest = evidence.spending.ukVsEuAnnual[evidence.spending.ukVsEuAnnual.length - 1];
      expect(latest.year).toBe(2024);
      expect(latest.ukSpendUsd!).toBeGreaterThan(0);
      expect(latest.euSimpleCountryMeanUsd!).toBeGreaterThan(0);
      expect(latest.euPopWeightedMeanUsd!).toBeGreaterThan(0);
      expect(evidence.spending.aggregationDisclosure.toLowerCase()).toContain('simple');
    });

    it('D. Disease Burden: includes WHO trends and recorded-vs-true cancer incidence caveat', () => {
      expect(evidence.healthOutcomes.cvdByWhoRegionAnnual.length).toBeGreaterThan(0);
      expect(evidence.healthOutcomes.diabetesByWhoRegionAnnual.length).toBeGreaterThan(0);
      expect(evidence.healthOutcomes.cancerIncidenceByIncomeGroup.length).toBe(4);
      expect(evidence.healthOutcomes.cancerIncidenceCaveat.toLowerCase()).toContain('screening');
    });

    it('E. Workforce: annual Q4 cadence, verified vacancy-burnout correlation, UK post-2022 comparison', () => {
      expect(evidence.workforce.annualBurnoutTrend.length).toBe(7);
      expect(evidence.workforce.vacancyBurnoutCorrelation.sampleSize).toBe(1484);
      expect(evidence.workforce.vacancyBurnoutCorrelation.pearsonR!).toBeGreaterThan(0.5);
      expect(evidence.workforce.ukVsEuVacancyAnnual.length).toBe(7);
      expect(evidence.workforce.ukPost2022BurnoutVsHighIncome.uk2022Burnout).not.toBeNull();
    });

    it('F. Pandemic Phases & Evidence Registry: suppressed % change on negative excess mortality baseline & disclosure present', () => {
      expect(evidence.pandemicImpact.phaseComparisons.length).toBeGreaterThanOrEqual(5);
      const excessMetric = evidence.pandemicImpact.phaseComparisons.find(
        (m) => m.metric === 'excess_mortality_per_100k',
      );
      expect(excessMetric).toBeDefined();
      expect(excessMetric!.preToAcuteRelative.defined).toBe(false);
      expect(excessMetric!.preToAcuteRelative.valuePct).toBeNull();
      expect(evidence.evidenceRegistry.length).toBeGreaterThanOrEqual(7);
      expect(evidence.disclosure.toLowerCase()).toContain('synthetic');
    });
  });
});
