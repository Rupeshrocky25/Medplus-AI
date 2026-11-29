import { SYNTHETIC_SOURCE_BANNER } from './dataDictionary.ts';
import type { TrainedRidgeModel } from './predictive.ts';
import type {
  GreenCareInput,
  GreenCareResult,
  GreenCareStreamDetail,
  PolicySimulationInput,
  PolicySimulationResult,
  StarSchemaDataset,
  SupplyGuardInput,
  SupplyGuardResult,
} from './types.ts';

export const USER_ASSUMPTION_SCENARIO_BANNER =
  'Scenario estimate based on user-entered assumptions — not measured operational data from the hackathon dataset.';

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mean(arr: number[]): number {
  const valid = arr.filter((x) => Number.isFinite(x));
  return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
}

export class SimulationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimulationValidationError';
  }
}

function assertFiniteRange(value: unknown, label: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new SimulationValidationError(`${label} must be a valid finite number.`);
  }
  if (n < min || n > max) {
    throw new SimulationValidationError(`${label} must be between ${min} and ${max}.`);
  }
  return n;
}

function parseOptionalFactor(value: unknown, label: string, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new SimulationValidationError(`${label} must be blank or a valid finite number.`);
  }
  if (n < min || n > max) {
    throw new SimulationValidationError(`${label} must be between ${min} and ${max}.`);
  }
  return n;
}

export function runPolicySimulation(
  dataset: StarSchemaDataset,
  icuRidge: TrainedRidgeModel,
  waitRidge: TrainedRidgeModel,
  rawInput: PolicySimulationInput,
): PolicySimulationResult {
  const iso3 = (rawInput.iso3 ?? 'ALL').toUpperCase().trim();
  const spendChangePct = assertFiniteRange(rawInput.spendChangePct ?? 0, 'Spending change %', -30, 50);
  const doctorsChangePct = assertFiniteRange(rawInput.doctorsChangePct ?? 0, 'Doctors change %', -30, 50);
  const nursesChangePct = assertFiniteRange(rawInput.nursesChangePct ?? 0, 'Nurses change %', -30, 50);
  const bedsChangePct = assertFiniteRange(rawInput.bedsChangePct ?? 0, 'Beds change %', -30, 50);
  const demandChangePct = assertFiniteRange(rawInput.demandChangePct ?? 0, 'Elective demand change %', -30, 50);
  const losChangePct = assertFiniteRange(rawInput.losChangePct ?? 0, 'Average length of stay change %', -30, 30);
  const icuDemandChangePct = assertFiniteRange(rawInput.icuDemandChangePct ?? 0, 'ICU demand change %', -30, 50);
  const budgetCeilingDeltaUsdM =
    rawInput.budgetCeilingDeltaUsdM !== null && rawInput.budgetCeilingDeltaUsdM !== undefined
      ? assertFiniteRange(rawInput.budgetCeilingDeltaUsdM, 'Budget ceiling delta ($M)', 0, 5_000_000)
      : null;

  const requestedSystemId =
    rawInput.systemId !== null && rawInput.systemId !== undefined && Number.isInteger(Number(rawInput.systemId))
      ? Number(rawInput.systemId)
      : null;

  let systemIds: Set<number>;
  let scopeLabel: string;
  let scopeGranularity: 'global' | 'country' | 'health_system';
  let populationCoveredMillions: number;

  if (requestedSystemId !== null) {
    const sys = dataset.systemById.get(requestedSystemId);
    if (!sys) {
      throw new SimulationValidationError(`Unknown health system ID "${requestedSystemId}".`);
    }
    const parentCountry = dataset.countryById.get(sys.country_id);
    systemIds = new Set([sys.system_id]);
    scopeLabel = `${sys.system_name} (${sys.system_code} · ${parentCountry?.country_name ?? ''})`;
    scopeGranularity = 'health_system';
    populationCoveredMillions = round2(sys.population_thousands / 1000);
  } else if (iso3 === 'ALL') {
    systemIds = new Set(dataset.systems.map((s) => s.system_id));
    scopeLabel = `All ${dataset.countries.length} Countries (${dataset.systems.length} Fictional Regions)`;
    scopeGranularity = 'global';
    populationCoveredMillions = round2(
      dataset.systems.reduce((acc, s) => acc + s.population_thousands, 0) / 1000,
    );
  } else {
    const found = dataset.countryByIso3.get(iso3);
    if (!found) {
      throw new SimulationValidationError(`Unknown country ISO3 code "${iso3}".`);
    }
    const matchingSystems = dataset.systems.filter((s) => s.country_id === found.country_id);
    systemIds = new Set(matchingSystems.map((s) => s.system_id));
    scopeLabel = `${found.country_name} (${found.iso3} · ${matchingSystems.length} regions)`;
    scopeGranularity = 'country';
    populationCoveredMillions = round2(
      matchingSystems.reduce((acc, s) => acc + s.population_thousands, 0) / 1000,
    );
  }

  const latestYear = Math.max(...dataset.dates.map((d) => d.year));
  const perf2024 = dataset.performance.filter(
    (p) => systemIds.has(p.system_id) && dataset.dateById.get(p.date_id)?.year === latestYear,
  );
  const work2024 = dataset.workforce.filter(
    (w) => systemIds.has(w.system_id) && w.survey_year === latestYear,
  );

  const baseSpend = mean(perf2024.map((r) => r.health_spend_per_capita_usd));
  const baseBeds = mean(perf2024.map((r) => r.beds_per_1000));
  const baseIcu = mean(perf2024.map((r) => r.icu_occupancy_pct));
  const baseWait = mean(perf2024.map((r) => r.elective_wait_weeks));
  const baseLos = mean(perf2024.map((r) => r.avg_length_of_stay_days));
  const baseResp = mean(perf2024.map((r) => r.respiratory_illness_pct));
  const baseEd = mean(perf2024.map((r) => r.ed_4hr_pct));
  const baseDocs = mean(work2024.map((r) => r.doctors_per_1000));
  const baseNurses = mean(work2024.map((r) => r.nurses_per_1000));
  const baseVacancy = mean(work2024.map((r) => r.vacancy_rate_pct));
  const baseBurnout = mean(work2024.map((r) => r.burnout_index));

  const newSpend = baseSpend * (1 + spendChangePct / 100);
  const newBeds = baseBeds * (1 + bedsChangePct / 100);
  const newDocs = baseDocs * (1 + doctorsChangePct / 100);
  const newNurses = baseNurses * (1 + nursesChangePct / 100);
  const newLos = baseLos * (1 + losChangePct / 100);

  const estimatedAnnualSpendDeltaUsdMillions = round2(
    (newSpend - baseSpend) * populationCoveredMillions,
  );
  const withinBudgetCeiling =
    budgetCeilingDeltaUsdM !== null
      ? estimatedAnnualSpendDeltaUsdMillions <= budgetCeilingDeltaUsdM
      : null;

  const effectiveBedCapacityFactor = (1 + bedsChangePct / 100) / Math.max(0.5, 1 + losChangePct / 100);
  const littlesLawIcu = clamp(
    baseIcu * ((1 + icuDemandChangePct / 100) * (1 + losChangePct / 100)) / Math.max(0.5, 1 + bedsChangePct / 100),
    15,
    100,
  );

  const icuPredBase = icuRidge.predictRaw([baseIcu, baseIcu, baseResp, baseBeds, baseLos, baseIcu]);
  const perturbedResp = baseResp * (1 + icuDemandChangePct / 100);
  const icuPredScenario = icuRidge.predictRaw([
    baseIcu,
    baseIcu,
    perturbedResp,
    newBeds,
    newLos,
    baseIcu,
  ]);
  const ridgeIcuDelta = icuPredScenario - icuPredBase;
  const capacityMathDelta = (littlesLawIcu - baseIcu) * 0.45;
  const projectedIcu = clamp(baseIcu + ridgeIcuDelta + capacityMathDelta, 20, 100);

  const waitPredBase = waitRidge.predictRaw([
    baseWait,
    baseWait,
    baseIcu,
    baseEd,
    baseBeds,
    baseSpend,
    baseWait,
  ]);
  const waitPredScenario = waitRidge.predictRaw([
    baseWait,
    baseWait,
    projectedIcu,
    baseEd,
    newBeds,
    newSpend,
    baseWait,
  ]);
  const ridgeWaitDelta = waitPredScenario - waitPredBase;
  const workforceSupplyFactor = 1 + 0.003 * doctorsChangePct + 0.004 * nursesChangePct;
  const demandRatio = (1 + demandChangePct / 100) / Math.max(0.7, workforceSupplyFactor * Math.sqrt(effectiveBedCapacityFactor));
  const queuePressureDelta = baseWait * (demandRatio - 1) * 0.55;
  const projectedWait = Math.max(1.0, baseWait + ridgeWaitDelta + queuePressureDelta);

  return {
    scopeLabel,
    scopeGranularity,
    populationCoveredMillions,
    baselinePeriod: `${latestYear} Simulated Baseline (Q1–Q4 performance, Q4 workforce)`,
    baseline: {
      spendPerCapitaUsd: Math.round(baseSpend),
      bedsPer1000: round2(baseBeds),
      doctorsPer1000: round2(baseDocs),
      nursesPer1000: round2(baseNurses),
      icuOccupancyPct: round2(baseIcu),
      electiveWaitWeeks: round2(baseWait),
      avgLosDays: round2(baseLos),
      ed4hrPct: round2(baseEd),
      vacancyRatePct: round2(baseVacancy),
      burnoutIndex: round2(baseBurnout),
    },
    directMathematicalConsequences: {
      newSpendPerCapitaUsd: Math.round(newSpend),
      newBedsPer1000: round2(newBeds),
      newDoctorsPer1000: round2(newDocs),
      newNursesPer1000: round2(newNurses),
      newAvgLosDays: round2(newLos),
      effectiveBedCapacityFactor: round2(effectiveBedCapacityFactor),
      littlesLawOccupancyPressurePct: round2(littlesLawIcu),
      estimatedAnnualSpendDeltaUsdMillions,
      withinBudgetCeiling,
      notes: [
        `Bed-day throughput factor = (1 + Beds%) / (1 + LOS%) = ${round2(effectiveBedCapacityFactor)}× baseline effective capacity.`,
        `Pure Little's Law occupancy accounting (Demand × LOS / Beds) implies ${round2(littlesLawIcu)}% ICU pressure before behavioral adaptation or triage diversion.`,
        `Direct expenditure arithmetic: (${spendChangePct >= 0 ? '+' : ''}${spendChangePct}% × $${Math.round(baseSpend).toLocaleString()}/cap) × ${populationCoveredMillions.toLocaleString()}M population = ${estimatedAnnualSpendDeltaUsdMillions >= 0 ? '+' : ''}$${estimatedAnnualSpendDeltaUsdMillions.toLocaleString()}M/yr.`,
      ],
    },
    modelBasedProjections: {
      projectedIcuOccupancyPct: round2(projectedIcu),
      icuDeltaPp: round2(projectedIcu - baseIcu),
      projectedElectiveWaitWeeks: round2(projectedWait),
      electiveWaitDeltaWeeks: round2(projectedWait - baseWait),
      modelNote:
        'Combines out-of-time trained Ridge Regression feature sensitivities (beds, LOS, spend, respiratory/ICU load) with damped queueing-capacity adjustments. Does NOT assume a linear 1:1 staffing-to-outcome elasticity.',
    },
    scenarioAssumptions: [
      'Perturbations apply across the selected scope over a 4-quarter adjustment horizon.',
      'Workforce supply changes enter with conservative sub-linear throughput elasticity (0.3× doctor weight, 0.4× nurse weight).',
      'Physical bed increases assume proportional staffing only when doctor/nurse sliders increase in tandem; otherwise unstaffed beds cannot relieve bottlenecks.',
      'Estimated annual expenditure delta reflects direct per-capita spending change multiplied by scoped population and excludes capital construction amortization.',
    ],
    unknownCausalEffects: [
      'True causal elasticities of spending, hiring, and bed expansion cannot be identified from observational/simulated panel regressions alone.',
      'Hiring doctors/nurses entails multi-year training or recruitment lags and onboarding friction.',
      'Aggressive LOS reduction can elevate 30-day readmissions if post-acute discharge capacity is not expanded concurrently.',
    ],
    disclosure: SYNTHETIC_SOURCE_BANNER,
  };
}

export function runSupplyGuardSimulation(raw: SupplyGuardInput): SupplyGuardResult {
  const itemName = String(raw.itemName ?? 'Critical Consumable').trim().slice(0, 80) || 'Critical Consumable';
  const currentStockUnits = assertFiniteRange(raw.currentStockUnits, 'Current stock (units)', 0, 10_000_000);
  // Allow dailyConsumptionUnits === 0 cleanly (handled without division by zero!)
  const baseDailyConsumption = assertFiniteRange(
    raw.dailyConsumptionUnits,
    'Daily consumption (units/day)',
    0,
    1_000_000,
  );
  const expectedDemandChangePct = assertFiniteRange(
    raw.expectedDemandChangePct ?? 0,
    'Expected demand change %',
    -100,
    300,
  );
  const leadTimeDays = assertFiniteRange(raw.leadTimeDays, 'Supplier lead time (days)', 0, 365);
  const safetyStockDays = assertFiniteRange(raw.safetyStockDays, 'Safety stock buffer (days)', 0, 180);
  const minOrderQty = assertFiniteRange(raw.minOrderQty, 'Minimum order quantity', 0, 10_000_000);
  const storageCapacityUnits = assertFiniteRange(raw.storageCapacityUnits, 'Storage capacity (units)', 1, 50_000_000);
  const unitCostUsd = assertFiniteRange(raw.unitCostUsd, 'Unit cost (USD)', 0, 1_000_000);
  const unitsExpiringWithin30Days = assertFiniteRange(
    raw.unitsExpiringWithin30Days,
    'Units expiring within 30 days',
    0,
    currentStockUnits,
  );

  const usableStockBase =
    raw.usableStockOverride !== null && raw.usableStockOverride !== undefined
      ? assertFiniteRange(raw.usableStockOverride, 'Usable stock (units)', 0, currentStockUnits)
      : currentStockUnits;

  const evaluateAtConsumption = (dailyRate: number) => {
    const effectiveRate = Math.max(0, dailyRate);
    const consumableBeforeExpiry = Math.min(unitsExpiringWithin30Days, effectiveRate * 30);
    const expiryWaste = Math.max(0, unitsExpiringWithin30Days - consumableBeforeExpiry);
    const usableAfterExpiry = Math.max(0, Math.min(usableStockBase, currentStockUnits - expiryWaste));
    const daysRemaining = effectiveRate > 0 ? usableAfterExpiry / effectiveRate : null;
    const safetyUnits = effectiveRate * safetyStockDays;
    const reorderPt = effectiveRate * leadTimeDays + safetyUnits;
    const targetStock = Math.min(
      storageCapacityUnits,
      effectiveRate * (leadTimeDays + 30) + safetyUnits,
    );
    const rawNeed = Math.max(0, targetStock - usableAfterExpiry);
    let suggested = 0;
    let moqExceedsStorage = false;
    if (effectiveRate > 0 && (usableAfterExpiry <= reorderPt || rawNeed > 0)) {
      const withMoq = rawNeed > 0 ? Math.max(rawNeed, minOrderQty) : 0;
      const arrivalStock = Math.max(0, usableAfterExpiry - effectiveRate * leadTimeDays);
      const maxReceivable = Math.max(0, storageCapacityUnits - arrivalStock);
      if (withMoq > maxReceivable && minOrderQty > maxReceivable) {
        moqExceedsStorage = true;
      }
      suggested = Math.round(Math.min(withMoq, maxReceivable));
    }
    return {
      effectiveRate,
      expiryWaste,
      usableAfterExpiry,
      daysRemaining,
      reorderPt,
      suggested,
      moqExceedsStorage,
    };
  };

  const effectiveDailyConsumption = baseDailyConsumption * Math.max(0, 1 + expectedDemandChangePct / 100);
  const core = evaluateAtConsumption(effectiveDailyConsumption);

  const riskFlags: SupplyGuardResult['riskFlags'] = [];
  if (effectiveDailyConsumption === 0) {
    riskFlags.push({
      level: 'warning',
      code: 'ZERO_CONSUMPTION_RATE',
      message:
        'Effective daily consumption is 0 units/day. Days of inventory is undefined (no active depletion) and any expiring stock cannot be consumed before expiry.',
    });
  } else if (core.usableAfterExpiry <= 0) {
    riskFlags.push({
      level: 'critical',
      code: 'IMMEDIATE_STOCKOUT',
      message:
        'Usable inventory is 0 units — immediate stockout requires emergency replenishment or cross-facility transfer.',
    });
  } else if (core.daysRemaining !== null && core.daysRemaining < leadTimeDays) {
    riskFlags.push({
      level: 'critical',
      code: 'STOCKOUT_BEFORE_DELIVERY',
      message: `Projected stockout in ${round2(core.daysRemaining)} days — shorter than the ${leadTimeDays}-day supplier lead time.`,
    });
  } else if (core.usableAfterExpiry <= core.reorderPt) {
    riskFlags.push({
      level: 'warning',
      code: 'BELOW_REORDER_POINT',
      message: `Usable stock (${Math.round(core.usableAfterExpiry).toLocaleString()} units) is at or below reorder point (${Math.round(core.reorderPt).toLocaleString()} units).`,
    });
  } else {
    riskFlags.push({
      level: 'nominal',
      code: 'BUFFER_ADEQUATE',
      message: `Inventory covers ${round2(core.daysRemaining ?? 0)} days, exceeding lead time (${leadTimeDays} days) plus safety buffer.`,
    });
  }

  if (core.moqExceedsStorage) {
    riskFlags.push({
      level: 'warning',
      code: 'MOQ_EXCEEDS_STORAGE',
      message: `Supplier MOQ (${minOrderQty.toLocaleString()} units) exceeds available storage capacity at delivery; suggested order was capped to ${core.suggested.toLocaleString()} units.`,
    });
  }

  if (core.expiryWaste > 0) {
    riskFlags.push({
      level: 'warning',
      code: 'EXPIRY_WASTE_RISK',
      message: `${Math.round(core.expiryWaste).toLocaleString()} expiring units exceed 30-day consumption capacity and face wastage unless redistributed.`,
    });
  }

  if (currentStockUnits > storageCapacityUnits) {
    riskFlags.push({
      level: 'critical',
      code: 'OVERSTOCK_STORAGE_BREACH',
      message: `Current physical stock (${currentStockUnits.toLocaleString()} units) exceeds facility storage capacity (${storageCapacityUnits.toLocaleString()} units).`,
    });
  } else if (core.daysRemaining !== null && core.daysRemaining > 90) {
    riskFlags.push({
      level: 'warning',
      code: 'OVERSTOCK_CAPITAL_TIEUP',
      message: `Over 90 days of stock on hand (${round2(core.daysRemaining)} days) increases carrying cost and expiry exposure.`,
    });
  }

  const trajectory30Days: SupplyGuardResult['trajectory30Days'] = [];
  const arrivalDay = Math.ceil(leadTimeDays);
  for (let day = 0; day <= 30; day++) {
    const noOrder = Math.max(0, core.usableAfterExpiry - effectiveDailyConsumption * day);
    const withOrder = Math.max(
      0,
      core.usableAfterExpiry - effectiveDailyConsumption * day + (day >= arrivalDay ? core.suggested : 0),
    );
    trajectory30Days.push({
      day,
      projectedStockNoOrder: Math.round(noOrder),
      projectedStockWithOrder: Math.round(withOrder),
      reorderPoint: Math.round(core.reorderPt),
    });
  }

  const sensCases = [
    { label: 'Demand -20%', rate: effectiveDailyConsumption * 0.8 },
    { label: 'Base Case', rate: effectiveDailyConsumption },
    { label: 'Demand +20%', rate: effectiveDailyConsumption * 1.2 },
  ].map((sc) => {
    const ev = evaluateAtConsumption(sc.rate);
    return {
      scenario: sc.label,
      dailyConsumption: round2(sc.rate),
      daysOfInventory: ev.daysRemaining !== null ? `${round2(ev.daysRemaining)} days` : 'Undefined (0/day)',
      reorderPoint: Math.round(ev.reorderPt),
      suggestedOrder: ev.suggested,
      estimatedCostUsd: round2(ev.suggested * unitCostUsd),
    };
  });

  return {
    scenarioLabel: USER_ASSUMPTION_SCENARIO_BANNER,
    dataGapNotice: `User-entered inventory scenario for "${itemName}"${raw.category ? ` (${raw.category})` : ''}. ${USER_ASSUMPTION_SCENARIO_BANNER}`,
    effectiveDailyConsumption: round2(effectiveDailyConsumption),
    usableStockUnits: Math.round(core.usableAfterExpiry),
    projectedExpiryWasteUnits: Math.round(core.expiryWaste),
    daysOfInventoryRemaining: core.daysRemaining !== null ? round2(core.daysRemaining) : null,
    daysOfInventoryDisplay:
      core.daysRemaining !== null ? `${round2(core.daysRemaining)} days` : 'Undefined (0/day consumption)',
    reorderPointUnits: Math.round(core.reorderPt),
    suggestedOrderQty: core.suggested,
    estimatedOrderCostUsd: round2(core.suggested * unitCostUsd),
    sensitivitySummary: sensCases,
    riskFlags,
    trajectory30Days,
  };
}

export function runGreenCareSimulation(raw: GreenCareInput): GreenCareResult {
  const facilityLabel = String(raw.facilityLabel ?? 'Hospital Facility Scenario').trim().slice(0, 80) || 'Hospital Facility Scenario';
  const annualBedsCount = assertFiniteRange(raw.annualBedsCount, 'Facility bed count', 1, 50_000);
  const baselineElectricityKwh = assertFiniteRange(raw.baselineElectricityKwh, 'Baseline electricity (kWh/yr)', 0, 500_000_000);
  const baselineWaterM3 = assertFiniteRange(raw.baselineWaterM3, 'Baseline water (m³/yr)', 0, 50_000_000);
  const baselineClinicalWasteKg = assertFiniteRange(raw.baselineClinicalWasteKg, 'Baseline clinical waste (kg/yr)', 0, 50_000_000);
  const baselineGeneralWasteKg = assertFiniteRange(raw.baselineGeneralWasteKg ?? 0, 'Baseline general waste (kg/yr)', 0, 50_000_000);
  const electricityReductionPct = assertFiniteRange(raw.electricityReductionPct, 'Electricity reduction %', 0, 80);
  const waterReductionPct = assertFiniteRange(raw.waterReductionPct, 'Water reduction %', 0, 80);
  const wasteReductionPct = assertFiniteRange(raw.wasteReductionPct, 'Clinical waste reduction %', 0, 80);
  const reuseRecyclingPct = assertFiniteRange(raw.reuseRecyclingPct ?? 0, 'Reuse / recycling diversion %', 0, 90);
  const renewableSharePct = assertFiniteRange(raw.renewableSharePct, 'Renewable electricity share %', 0, 100);
  const electricityCostPerKwhUsd = assertFiniteRange(raw.electricityCostPerKwhUsd, 'Electricity tariff (USD/kWh)', 0, 5);
  const waterCostPerM3Usd = assertFiniteRange(raw.waterCostPerM3Usd, 'Water tariff (USD/m³)', 0, 50);
  const wasteCostPerKgUsd = assertFiniteRange(raw.wasteCostPerKgUsd, 'Clinical waste cost (USD/kg)', 0, 100);

  // Strictly respect optional/missing emission factors — NEVER fabricate an emission factor if the user passes null!
  const gridFactor = parseOptionalFactor(raw.gridEmissionFactorKgCo2PerKwh, 'Grid emission factor (kg CO₂e/kWh)', 0, 2);
  const waterFactor =
    raw.waterEmissionFactorKgCo2PerM3 === undefined
      ? 0.344
      : parseOptionalFactor(raw.waterEmissionFactorKgCo2PerM3, 'Water emission factor (kg CO₂e/m³)', 0, 10);
  const wasteFactor =
    raw.wasteEmissionFactorKgCo2PerKg === undefined
      ? 1.074
      : parseOptionalFactor(raw.wasteEmissionFactorKgCo2PerKg, 'Waste emission factor (kg CO₂e/kg)', 0, 20);

  const emissionFactorSource =
    String(raw.emissionFactorSource ?? '').trim() ||
    'User-supplied parameters (water/waste defaults align with UK Gov/DEFRA conversion references unless cleared or edited by user)';

  const totalBaseWasteKg = baselineClinicalWasteKg + baselineGeneralWasteKg;
  const projElec = baselineElectricityKwh * (1 - electricityReductionPct / 100);
  const projWater = baselineWaterM3 * (1 - waterReductionPct / 100);
  const projClinicalWaste = baselineClinicalWasteKg * (1 - wasteReductionPct / 100);
  const projGeneralWaste = baselineGeneralWasteKg * (1 - Math.min(90, wasteReductionPct + reuseRecyclingPct) / 100);
  const totalProjWasteKg = projClinicalWaste + projGeneralWaste;

  const baseCost =
    baselineElectricityKwh * electricityCostPerKwhUsd +
    baselineWaterM3 * waterCostPerM3Usd +
    totalBaseWasteKg * wasteCostPerKgUsd;
  const projCost =
    projElec * electricityCostPerKwhUsd +
    projWater * waterCostPerM3Usd +
    totalProjWasteKg * wasteCostPerKgUsd;

  const missingEmissionFactors: string[] = [];
  if (gridFactor === null) missingEmissionFactors.push('Grid electricity emission factor (kg CO₂e/kWh)');
  if (waterFactor === null) missingEmissionFactors.push('Water supply/treatment emission factor (kg CO₂e/m³)');
  if (wasteFactor === null) missingEmissionFactors.push('Waste treatment emission factor (kg CO₂e/kg)');

  const nonRenewableElec = projElec * (1 - renewableSharePct / 100);
  const elecBaseCo2T = gridFactor !== null ? (baselineElectricityKwh * gridFactor) / 1000 : null;
  const elecProjCo2T = gridFactor !== null ? (nonRenewableElec * gridFactor) / 1000 : null;
  const waterBaseCo2T = waterFactor !== null ? (baselineWaterM3 * waterFactor) / 1000 : null;
  const waterProjCo2T = waterFactor !== null ? (projWater * waterFactor) / 1000 : null;
  const wasteBaseCo2T = wasteFactor !== null ? (totalBaseWasteKg * wasteFactor) / 1000 : null;
  const wasteProjCo2T = wasteFactor !== null ? (totalProjWasteKg * wasteFactor) / 1000 : null;

  const streams: GreenCareStreamDetail[] = [
    {
      stream: 'Electricity (Scope 2 Market-Based)',
      baselineValue: Math.round(baselineElectricityKwh),
      projectedValue: Math.round(projElec),
      unit: 'kWh/yr',
      emissionFactor: gridFactor,
      emissionFactorUnit: 'kg CO₂e/kWh',
      formula: 'kWh × (1 − Reduction%) × (1 − Renewable%) × Grid Factor ÷ 1,000',
      baselineCo2Tonnes: elecBaseCo2T !== null ? round2(elecBaseCo2T) : null,
      projectedCo2Tonnes: elecProjCo2T !== null ? round2(elecProjCo2T) : null,
      status: gridFactor !== null ? 'calculated' : 'missing_emission_factor',
    },
    {
      stream: 'Water Supply & Treatment',
      baselineValue: Math.round(baselineWaterM3),
      projectedValue: Math.round(projWater),
      unit: 'm³/yr',
      emissionFactor: waterFactor,
      emissionFactorUnit: 'kg CO₂e/m³',
      formula: 'm³ × (1 − Reduction%) × Water Factor ÷ 1,000',
      baselineCo2Tonnes: waterBaseCo2T !== null ? round2(waterBaseCo2T) : null,
      projectedCo2Tonnes: waterProjCo2T !== null ? round2(waterProjCo2T) : null,
      status: waterFactor !== null ? 'calculated' : 'missing_emission_factor',
    },
    {
      stream: `Clinical & General Waste (${raw.wasteTreatmentMethod ?? 'autoclave'})`,
      baselineValue: Math.round(totalBaseWasteKg),
      projectedValue: Math.round(totalProjWasteKg),
      unit: 'kg/yr',
      emissionFactor: wasteFactor,
      emissionFactorUnit: 'kg CO₂e/kg',
      formula: '[Clinical×(1−Red%) + General×(1−Red%−Divert%)] × Waste Factor ÷ 1,000',
      baselineCo2Tonnes: wasteBaseCo2T !== null ? round2(wasteBaseCo2T) : null,
      projectedCo2Tonnes: wasteProjCo2T !== null ? round2(wasteProjCo2T) : null,
      status: wasteFactor !== null ? 'calculated' : 'missing_emission_factor',
    },
  ];

  // Total CO2e only computed when ALL 3 required emission factors are present; otherwise null (partial streams still shown transparently)
  const allFactorsPresent = missingEmissionFactors.length === 0;
  const baseCo2Tonnes = allFactorsPresent
    ? (elecBaseCo2T ?? 0) + (waterBaseCo2T ?? 0) + (wasteBaseCo2T ?? 0)
    : null;
  const projCo2Tonnes = allFactorsPresent
    ? (elecProjCo2T ?? 0) + (waterProjCo2T ?? 0) + (wasteProjCo2T ?? 0)
    : null;
  const co2SavedTonnes =
    baseCo2Tonnes !== null && projCo2Tonnes !== null ? baseCo2Tonnes - projCo2Tonnes : null;

  const evalCase = (scale: number, label: string) => {
    const pE = baselineElectricityKwh * (1 - Math.min(80, electricityReductionPct * scale) / 100);
    const pW = baselineWaterM3 * (1 - Math.min(80, waterReductionPct * scale) / 100);
    const pCW = baselineClinicalWasteKg * (1 - Math.min(80, wasteReductionPct * scale) / 100);
    const pGW =
      baselineGeneralWasteKg *
      (1 - Math.min(90, (wasteReductionPct + reuseRecyclingPct) * scale) / 100);
    const cost =
      pE * electricityCostPerKwhUsd + pW * waterCostPerM3Usd + (pCW + pGW) * wasteCostPerKgUsd;
    let savedT: number | null = null;
    if (allFactorsPresent && baseCo2Tonnes !== null) {
      const pCo2 =
        (pE * (1 - renewableSharePct / 100) * gridFactor!) / 1000 +
        (pW * waterFactor!) / 1000 +
        ((pCW + pGW) * wasteFactor!) / 1000;
      savedT = round2(baseCo2Tonnes - pCo2);
    }
    return {
      caseLabel: label,
      projectedCostUsd: Math.round(cost),
      annualSavingsUsd: Math.round(baseCost - cost),
      co2eSavedTonnes: savedT,
    };
  };

  return {
    scenarioLabel: USER_ASSUMPTION_SCENARIO_BANNER,
    dataGapNotice: `User-entered sustainability scenario for "${facilityLabel}". ${USER_ASSUMPTION_SCENARIO_BANNER}`,
    emissionFactorNote: allFactorsPresent
      ? `Conversion factors applied — Grid: ${gridFactor} kg CO₂e/kWh, Water: ${waterFactor} kg CO₂e/m³, Waste: ${wasteFactor} kg CO₂e/kg. Source: ${emissionFactorSource}.`
      : `Partial calculation: missing emission factor(s) [${missingEmissionFactors.join(', ')}]. Total facility CO₂e is intentionally omitted rather than inventing missing conversion factors.`,
    emissionFactorSource,
    missingEmissionFactors,
    streams,
    baseline: {
      electricityKwh: Math.round(baselineElectricityKwh),
      waterM3: Math.round(baselineWaterM3),
      clinicalWasteKg: Math.round(totalBaseWasteKg),
      co2eTonnes: baseCo2Tonnes !== null ? round2(baseCo2Tonnes) : null,
      annualCostUsd: Math.round(baseCost),
    },
    projected: {
      electricityKwh: Math.round(projElec),
      waterM3: Math.round(projWater),
      clinicalWasteKg: Math.round(totalProjWasteKg),
      co2eTonnes: projCo2Tonnes !== null ? round2(projCo2Tonnes) : null,
      annualCostUsd: Math.round(projCost),
    },
    deltas: {
      electricitySavedKwh: Math.round(baselineElectricityKwh - projElec),
      waterSavedM3: Math.round(baselineWaterM3 - projWater),
      wasteReducedKg: Math.round(totalBaseWasteKg - totalProjWasteKg),
      co2eSavedTonnes: co2SavedTonnes !== null ? round2(co2SavedTonnes) : null,
      co2eReductionPct:
        co2SavedTonnes !== null && baseCo2Tonnes !== null && baseCo2Tonnes > 0
          ? round2((co2SavedTonnes / baseCo2Tonnes) * 100)
          : null,
      annualCostSavingsUsd: Math.round(baseCost - projCost),
      co2eSavedPerBedKg:
        co2SavedTonnes !== null ? round2((co2SavedTonnes * 1000) / annualBedsCount) : null,
    },
    sensitivitySummary: [
      evalCase(0.75, 'Conservative (-25% achievement)'),
      evalCase(1.0, 'Planned Scenario'),
      evalCase(1.25, 'Stretch (+25% achievement)'),
    ],
  };
}
