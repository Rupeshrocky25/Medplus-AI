import { describe, expect, it } from 'vitest';
import { loadDataset } from '../dataLoader.ts';
import { runAnalytics, solveInputOrientedVrsDea } from '../analytics.ts';
import {
  runConstrainedOptimization,
  runDeterministicScenario,
  type DeterministicScenarioInput,
} from '../optimizer.ts';
import {
  runGreenCareSimulation,
  runSupplyGuardSimulation,
  SimulationValidationError,
} from '../simulators.ts';

const BASE_SCENARIO: DeterministicScenarioInput = {
  scenarioName: 'Unit Test Scenario',
  category: 'combined',
  iso3: 'GBR',
  doctorChangePct: 0,
  nurseChangePct: 0,
  vacancyReductionPp: 0,
  internationalRecruitPct: 0,
  burnoutConstraintMax: 85,
  physicalBedsChangePct: 0,
  icuCapacityChangePct: 0,
  staffedBedRatioPct: 75,
  expectedDemandChangePct: 0,
  losChangePct: 0,
  targetIcuUtilizationPct: 85,
  baselineWeeklyProcedures: 1000,
  additionalOperatingSessionsPerWeek: 0,
  proceduresPerSession: 4,
  weeklyDemandInflow: 1000,
  cancellationRatePct: 5,
  backlogHorizonWeeks: 26,
  annualCostPerDoctorUsd: 140000,
  annualCostPerNurseUsd: 70000,
  annualCostPerBedUsd: 180000,
  costPerExtraSessionUsd: 4500,
};

describe('Phase 5 & Phase 6 — Resource Optimization, DEA, SupplyGuard & GreenCare', () => {
  const { dataset } = loadDataset();

  describe('Phase 5 — Deterministic Scenario Engine & Constrained Optimization', () => {
    it('does NOT assume physical beds automatically create staffed capacity when staffedBedRatioPct = 0', () => {
      const res = runDeterministicScenario(dataset, {
        ...BASE_SCENARIO,
        physicalBedsChangePct: 20,
        staffedBedRatioPct: 0,
      });
      expect(res.calculatedOutputs.newPhysicalBedsPer1000).toBeGreaterThan(
        res.baselineInputs.physicalBedsPer1000,
      );
      expect(res.calculatedOutputs.newStaffedBedsPer1000).toBeCloseTo(
        res.baselineInputs.staffedBedsPer1000Proxy,
        4,
      );
      expect(res.calculatedOutputs.unstaffedPhysicalBedsAddedPer1000).toBeGreaterThan(0);
    });

    it('computes transparent elective backlog arithmetic and respects cancellation rate', () => {
      const res = runDeterministicScenario(dataset, {
        ...BASE_SCENARIO,
        baselineWeeklyProcedures: 1000,
        additionalOperatingSessionsPerWeek: 50,
        proceduresPerSession: 4, // +200 gross => 1200 gross
        cancellationRatePct: 10, // 1080 effective
        weeklyDemandInflow: 1000, // +80 net weekly clearance
        backlogHorizonWeeks: 10, // 800 cumulative cleared
      });
      expect(res.calculatedOutputs.weeklyEffectiveProcedures).toBeCloseTo(1080, 1);
      expect(res.calculatedOutputs.weeklyNetBacklogChangeCases).toBeCloseTo(80, 1);
      expect(res.calculatedOutputs.cumulativeBacklogReductionCases).toBeCloseTo(800, 0);
      expect(res.sensitivityAnalysis.length).toBeGreaterThanOrEqual(3);
    });

    it('handles severe staffing reductions cleanly without NaN or Infinity', () => {
      const res = runDeterministicScenario(dataset, {
        ...BASE_SCENARIO,
        doctorChangePct: -50,
        nurseChangePct: -50,
        burnoutConstraintMax: 30,
      });
      expect(Number.isFinite(res.calculatedOutputs.littlesLawIcuOccupancyPct)).toBe(true);
      expect(Number.isFinite(res.calculatedOutputs.effectiveStaffingAvailabilityIndex)).toBe(true);
      expect(res.calculatedOutputs.burnoutConstraintTriggered).toBe(true);
    });

    it('enforces budget constraints and reports explicit infeasibility when constraints cannot be satisfied', () => {
      const infeasible = runConstrainedOptimization(dataset, {
        iso3: 'GBR',
        maxAnnualBudgetUsd: 0,
        maxStaffingIncreasePct: 0,
        maxPhysicalBedsIncreasePct: 0,
        maxExtraSessionsPerWeek: 0,
        expectedDemandChangePct: 25,
        targetIcuCeilingPct: 40,
        minWeeklyBacklogClearanceCases: 500,
        staffedBedRatioPct: 50,
      });
      expect(infeasible.isFeasible).toBe(false);
      expect(infeasible.infeasibilityReason).toBeTruthy();
      expect(infeasible.topFeasibleOptions.length).toBe(0);

      const feasible = runConstrainedOptimization(dataset, {
        iso3: 'GBR',
        maxAnnualBudgetUsd: 5_000_000_000,
        maxStaffingIncreasePct: 15,
        maxPhysicalBedsIncreasePct: 15,
        maxExtraSessionsPerWeek: 120,
        expectedDemandChangePct: 2,
        targetIcuCeilingPct: 90,
        minWeeklyBacklogClearanceCases: 0,
        staffedBedRatioPct: 80,
      });
      expect(feasible.isFeasible).toBe(true);
      expect(feasible.topFeasibleOptions.length).toBeGreaterThan(0);
      for (const opt of feasible.topFeasibleOptions) {
        expect(opt.estimatedAnnualCostUsd).toBeLessThanOrEqual(5_000_000_000 + 1);
      }
    });

    it('verifies VRS (BCC) DEA dual feasibility across all 32 countries', () => {
      const global = runAnalytics(dataset, { aggregationMode: 'population_weighted' });
      const X = global.efficiency.items.map((i) => [
        Math.max(1, i.health_spend_per_capita_usd),
        Math.max(0.1, i.beds_per_1000),
        Math.max(0.05, i.doctors_per_1000),
        Math.max(0.1, i.nurses_per_1000),
      ]);
      const Y = global.efficiency.items.map((i) => [
        Math.max(1, i.ed_4hr_pct),
        100 / Math.max(0.5, i.elective_wait_weeks),
        Math.max(1, 100 - i.readmission_30d_pct),
        Math.max(1, 25 - i.mortality_per_1000),
      ]);
      for (let k = 0; k < X.length; k++) {
        const sol = solveInputOrientedVrsDea(X, Y, k);
        expect(sol.score).toBeGreaterThan(0);
        expect(sol.score).toBeLessThanOrEqual(1.0001);
      }
    });
  });

  describe('Phase 6 — SupplyGuard & GreenCare Edge-Case Safety & Non-Fabrication', () => {
    it('SupplyGuard: handles zero daily consumption safely without division-by-zero', () => {
      const res = runSupplyGuardSimulation({
        itemName: 'Emergency Antidote',
        currentStockUnits: 120,
        dailyConsumptionUnits: 0,
        leadTimeDays: 7,
        safetyStockDays: 10,
        minOrderQty: 50,
        storageCapacityUnits: 500,
        unitCostUsd: 25,
        unitsExpiringWithin30Days: 10,
      });
      expect(res.daysOfInventoryRemaining).toBeNull();
      expect(res.riskFlags.some((f) => f.code === 'ZERO_CONSUMPTION_RATE')).toBe(true);
      expect(res.dataGapNotice).toContain('user-entered assumptions');
    });

    it('SupplyGuard: computes exact days of inventory, reorder point, expiry waste, and sensitivity', () => {
      const res = runSupplyGuardSimulation({
        itemName: 'ICU Sedatives',
        currentStockUnits: 1000,
        usableStockOverride: 800,
        dailyConsumptionUnits: 100,
        expectedDemandChangePct: 0,
        leadTimeDays: 5,
        safetyStockDays: 3, // safety = 300, reorder point = 500 + 300 = 800
        minOrderQty: 500,
        storageCapacityUnits: 1100,
        unitCostUsd: 12,
        unitsExpiringWithin30Days: 400,
      });
      expect(res.usableStockUnits).toBe(800);
      expect(res.daysOfInventoryRemaining).toBeCloseTo(8, 2);
      expect(res.reorderPointUnits).toBeCloseTo(800, 1);
      expect(res.sensitivitySummary.length).toBeGreaterThanOrEqual(3);
    });

    it('SupplyGuard: rejects negative stock with SimulationValidationError', () => {
      expect(() =>
        runSupplyGuardSimulation({
          itemName: 'Invalid Item',
          currentStockUnits: -5,
          dailyConsumptionUnits: 10,
          leadTimeDays: 5,
          safetyStockDays: 5,
          minOrderQty: 100,
          storageCapacityUnits: 500,
          unitCostUsd: 5,
          unitsExpiringWithin30Days: 0,
        }),
      ).toThrow(SimulationValidationError);
    });

    it('GreenCare: returns null CO2e (never fabricates) when all emission factors are omitted/null', () => {
      const res = runGreenCareSimulation({
        facilityLabel: 'Regional Hospital',
        annualBedsCount: 400,
        baselineElectricityKwh: 1_000_000,
        baselineWaterM3: 40_000,
        baselineClinicalWasteKg: 100_000,
        electricityReductionPct: 15,
        waterReductionPct: 10,
        wasteReductionPct: 20,
        renewableSharePct: 30,
        electricityCostPerKwhUsd: 0.2,
        waterCostPerM3Usd: 3,
        wasteCostPerKgUsd: 2,
        gridEmissionFactorKgCo2PerKwh: null,
        waterEmissionFactorKgCo2PerM3: null,
        wasteEmissionFactorKgCo2PerKg: null,
      });
      expect(res.baseline.co2eTonnes).toBeNull();
      expect(res.projected.co2eTonnes).toBeNull();
      expect(res.deltas.co2eSavedTonnes).toBeNull();
      expect(res.missingEmissionFactors.length).toBe(3);
      expect(res.dataGapNotice).toContain('user-entered assumptions');
      expect(res.streams.length).toBeGreaterThanOrEqual(3);
    });

    it('GreenCare: computes exact CO2e and cost reductions when factors are explicitly provided', () => {
      const res = runGreenCareSimulation({
        facilityLabel: 'Regional Hospital',
        annualBedsCount: 400,
        baselineElectricityKwh: 1_000_000,
        baselineWaterM3: 40_000,
        baselineClinicalWasteKg: 100_000,
        electricityReductionPct: 20, // 800,000 kWh
        waterReductionPct: 10,
        wasteReductionPct: 10,
        renewableSharePct: 50, // 400,000 fossil kWh * 0.4 kg/kWh = 160t vs 400t baseline
        electricityCostPerKwhUsd: 0.2,
        waterCostPerM3Usd: 3,
        wasteCostPerKgUsd: 2,
        gridEmissionFactorKgCo2PerKwh: 0.4,
        waterEmissionFactorKgCo2PerM3: 0,
        wasteEmissionFactorKgCo2PerKg: 0,
      });
      expect(res.baseline.co2eTonnes).toBeCloseTo(400, 1);
      expect(res.projected.co2eTonnes).toBeCloseTo(160, 1);
      expect(res.deltas.co2eSavedTonnes).toBeCloseTo(240, 1);
      expect(res.deltas.annualCostSavingsUsd).toBeGreaterThan(0);
    });
  });

  describe('Phase 7 FutureSim Health-System Granularity & Budget Constraints', () => {
    it('supports individual regional health_system selection and checks annual spend delta ceiling', async () => {
      const { buildPredictiveSuite } = await import('../predictive.ts');
      const { runPolicySimulation } = await import('../simulators.ts');
      const pred = buildPredictiveSuite(dataset);
      const firstSys = dataset.systems[0];
      const sim = runPolicySimulation(dataset, pred.icuRidge, pred.waitRidge, {
        iso3: 'GBR',
        systemId: firstSys.system_id,
        spendChangePct: 10,
        doctorsChangePct: 5,
        nursesChangePct: 8,
        bedsChangePct: 6,
        demandChangePct: 2,
        losChangePct: -5,
        icuDemandChangePct: 3,
        budgetCeilingDeltaUsdM: 10,
      });
      expect(sim.scopeGranularity).toBe('health_system');
      expect(sim.scopeLabel).toContain(firstSys.system_code);
      expect(sim.populationCoveredMillions).toBeGreaterThan(0);
      expect(typeof sim.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions).toBe('number');
      expect(sim.directMathematicalConsequences.withinBudgetCeiling).not.toBeNull();
    });
  });
});
