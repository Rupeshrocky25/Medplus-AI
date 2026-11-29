import assert from 'node:assert/strict';
import { loadDataset } from '../dataLoader.ts';
import { runAnalytics, solveInputOrientedVrsDea } from '../analytics.ts';
import { buildPredictiveSuite } from '../predictive.ts';
import {
  runGreenCareSimulation,
  runPolicySimulation,
  runSupplyGuardSimulation,
  SimulationValidationError,
} from '../simulators.ts';

function main() {
  const { dataset, audit } = loadDataset();

  // 1. Star-schema counts and FK integrity
  assert.equal(dataset.countries.length, 32, 'Expected 32 countries');
  assert.equal(dataset.systems.length, 212, 'Expected 212 fictional regions');
  assert.equal(dataset.dates.length, 28, 'Expected 28 quarters');
  assert.equal(dataset.performance.length, 5936, 'Expected 5,936 performance rows');
  assert.equal(dataset.workforce.length, 1484, 'Expected 1,484 workforce rows');
  for (const fk of audit.foreignKeys) {
    assert.equal(fk.orphanCount, 0, `FK orphan detected: ${fk.relationship}`);
  }

  // 2. Analytics & exact statistics
  const global = runAnalytics(dataset, { aggregationMode: 'population_weighted' });
  assert.equal(global.kpis.countriesIncluded, 32);
  assert.equal(global.kpis.regionsIncluded, 212);
  assert.equal(global.kpis.observationsCount, 5936);
  assert.equal(global.kpis.hasWorkforceDataInWindow, true);
  assert.equal(global.workforce.sampleSize, 1484);
  assert.ok(global.workforce.pearsonR > 0.5 && global.workforce.pearsonR < 0.7, 'Expected verified Pearson r ~ 0.580');
  assert.ok(global.workforce.spearmanRho > 0.5 && global.workforce.spearmanRho < 0.7, 'Expected verified Spearman rho ~ 0.595');
  assert.ok(global.workforce.pValueNumeric < 0.0001, 'Expected p < 0.0001');
  assert.ok(global.pandemicShock.icuChangePp > 9, 'Expected positive ICU acute surge');

  // 3. Edge cases: Empty filter & No-Q4 quarter window
  const emptyFilter = runAnalytics(dataset, { oecdOnly: true, incomeGroups: ['Low income'] });
  assert.equal(emptyFilter.kpis.countriesIncluded, 0);
  assert.equal(emptyFilter.kpis.hasWorkforceDataInWindow, false);
  assert.equal(emptyFilter.kpis.avgVacancyRatePct, null);

  const noQ4 = runAnalytics(dataset, { startDateId: 1, endDateId: 3 });
  assert.equal(noQ4.kpis.hasWorkforceDataInWindow, false);
  assert.equal(noQ4.kpis.avgVacancyRatePct, null, 'Must return null (not 0%) when no Q4 workforce rows exist');
  assert.equal(noQ4.kpis.avgBurnoutIndex, null);

  // 4. Independent Dual-Feasibility Proof for Input-Oriented VRS (BCC) DEA across all 32 countries
  assert.equal(global.efficiency.items.length, 32);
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
    assert.ok(sol.score > 0 && sol.score <= 1.0001, `Invalid VRS DEA score for k=${k}: ${sol.score}`);
    for (const vi of sol.v) assert.ok(vi >= -1e-7, 'Dual weight v_i must be >= 0');
    for (const ur of sol.u) assert.ok(ur >= -1e-7, 'Dual weight u_r must be >= 0');
    const normIn = sol.v.reduce((acc, vi, idx) => acc + vi * X[k][idx], 0);
    assert.ok(normIn <= 1 + 1e-5, `v' X_k exceeded 1: ${normIn}`);
    for (let j = 0; j < X.length; j++) {
      const lhs =
        sol.u.reduce((acc, ur, r) => acc + ur * Y[j][r], 0) -
        sol.v.reduce((acc, vi, i) => acc + vi * X[j][i], 0) +
        sol.u0;
      assert.ok(lhs <= 1e-5, `Dual constraint violated for k=${k}, j=${j}: ${lhs}`);
    }
  }
  // Under VRS, high-income frontier leaders should also be fairly evaluated alongside lower-spend peers
  const highIncomeItems = global.efficiency.items.filter((i) => i.income_group === 'High income');
  const maxHighIncomeVrs = Math.max(...highIncomeItems.map((i) => i.dea_score));
  assert.ok(maxHighIncomeVrs >= 0.85, `Expected realistic VRS scores for high-income leaders, got max=${maxHighIncomeVrs}`);

  // 5. Leak-free causal expanding-window predictive suite
  const pred = buildPredictiveSuite(dataset);
  assert.equal(pred.payload.icuModel.trainSamples + pred.payload.icuModel.testSamples, 212 * 26);
  assert.ok(pred.payload.icuModel.metrics.testR2 > 0.4, `Unexpected ICU Test R²: ${pred.payload.icuModel.metrics.testR2}`);
  assert.ok(pred.payload.icuModel.metrics.testMae < pred.payload.icuModel.metrics.baselineTestMae, 'ICU Ridge should beat persistence MAE');
  assert.ok(pred.payload.electiveWaitModel.metrics.testR2 > 0.6, `Unexpected Wait Test R²: ${pred.payload.electiveWaitModel.metrics.testR2}`);
  assert.ok(pred.payload.workforceClassifier.metrics.rocAuc > 0.7, `Unexpected Workforce ROC-AUC: ${pred.payload.workforceClassifier.metrics.rocAuc}`);
  assert.ok(Number.isFinite(pred.payload.workforceClassifier.metrics.baselineF1), 'Classifier must include persistence baseline F1');
  const clusterTotal = pred.payload.clusters.reduce((acc, c) => acc + c.regionCount, 0);
  assert.equal(clusterTotal, 212, 'Expected K-Means clusters to cover all 212 regions');

  // 6. Simulators & edge-case validation
  const simZero = runPolicySimulation(dataset, pred.icuRidge, pred.waitRidge, {
    iso3: 'GBR',
    spendChangePct: 0,
    doctorsChangePct: 0,
    nursesChangePct: 0,
    bedsChangePct: 0,
    demandChangePct: 0,
    losChangePct: 0,
    icuDemandChangePct: 0,
  });
  assert.equal(simZero.modelBasedProjections.projectedIcuOccupancyPct, simZero.baseline.icuOccupancyPct);
  assert.equal(simZero.modelBasedProjections.projectedElectiveWaitWeeks, simZero.baseline.electiveWaitWeeks);

  const supEdge = runSupplyGuardSimulation({
    itemName: 'Zero-stock MOQ conflict',
    currentStockUnits: 0,
    dailyConsumptionUnits: 50,
    leadTimeDays: 0,
    safetyStockDays: 5,
    minOrderQty: 500,
    storageCapacityUnits: 200,
    unitCostUsd: 10,
    unitsExpiringWithin30Days: 0,
  });
  const flagCodes = supEdge.riskFlags.map((f) => f.code);
  assert.ok(flagCodes.includes('IMMEDIATE_STOCKOUT'), 'Must flag IMMEDIATE_STOCKOUT when stock = 0');
  assert.ok(flagCodes.includes('MOQ_EXCEEDS_STORAGE'), 'Must flag MOQ_EXCEEDS_STORAGE when MOQ > max receivable');

  assert.throws(
    () =>
      runSupplyGuardSimulation({
        itemName: 'Invalid',
        currentStockUnits: -10,
        dailyConsumptionUnits: 10,
        leadTimeDays: 5,
        safetyStockDays: 5,
        minOrderQty: 100,
        storageCapacityUnits: 1000,
        unitCostUsd: 5,
        unitsExpiringWithin30Days: 0,
      }),
    SimulationValidationError,
  );

  assert.throws(
    () =>
      runGreenCareSimulation({
        facilityLabel: 'Invalid',
        annualBedsCount: 100,
        baselineElectricityKwh: -500,
        baselineWaterM3: 1000,
        baselineClinicalWasteKg: 1000,
        electricityReductionPct: 10,
        waterReductionPct: 10,
        wasteReductionPct: 10,
        renewableSharePct: 20,
        electricityCostPerKwhUsd: 0.2,
        waterCostPerM3Usd: 3,
        wasteCostPerKgUsd: 2,
        gridEmissionFactorKgCo2PerKwh: 0.3,
      }),
    SimulationValidationError,
  );

  console.log('ALL AUDIT & VERIFICATION CHECKS PASSED:', {
    vrsFrontierCountries: global.efficiency.frontierCountries,
    highIncomeTop3Vrs: highIncomeItems.slice(0, 3).map((x) => `${x.iso3}:${x.dea_score}(peer:${x.peer_dea_score})`),
    icuTestMaeVsBase: `${pred.payload.icuModel.metrics.testMae} vs ${pred.payload.icuModel.metrics.baselineTestMae} (R2=${pred.payload.icuModel.metrics.testR2})`,
    waitTestMaeVsBase: `${pred.payload.electiveWaitModel.metrics.testMae} vs ${pred.payload.electiveWaitModel.metrics.baselineTestMae} (R2=${pred.payload.electiveWaitModel.metrics.testR2})`,
    workforceClfVsBase: `F1=${pred.payload.workforceClassifier.metrics.f1} vs BaseF1=${pred.payload.workforceClassifier.metrics.baselineF1}, AUC=${pred.payload.workforceClassifier.metrics.rocAuc}`,
  });
}

main();
