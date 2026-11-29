import { SYNTHETIC_SOURCE_BANNER } from './dataDictionary.ts';
import { SimulationValidationError } from './simulators.ts';
import type { StarSchemaDataset } from './types.ts';

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function mean(arr: number[]): number {
  const valid = arr.filter((n) => Number.isFinite(n));
  return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
}

function checkRange(val: unknown, label: string, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) throw new SimulationValidationError(`${label} must be a valid finite number.`);
  if (n < min || n > max) throw new SimulationValidationError(`${label} must be between ${min} and ${max}.`);
  return n;
}

export type ScenarioCategory = 'staffing' | 'capacity' | 'elective_backlog' | 'combined';

export interface DeterministicScenarioInput {
  scenarioName: string;
  category: ScenarioCategory;
  iso3: string; // 'ALL' or 3-letter ISO3
  // Staffing controls
  doctorChangePct: number;
  nurseChangePct: number;
  vacancyReductionPp: number;
  internationalRecruitPct: number;
  burnoutConstraintMax: number; // Max allowable burnout score before staffing productivity caps
  // Bed & Capacity controls
  physicalBedsChangePct: number;
  icuCapacityChangePct: number;
  staffedBedRatioPct: number; // Explicit share of added beds that have clinical staffing (0–100%)
  expectedDemandChangePct: number;
  losChangePct: number;
  targetIcuUtilizationPct: number;
  // Elective Backlog controls (transparent queue arithmetic)
  baselineWeeklyProcedures: number;
  additionalOperatingSessionsPerWeek: number;
  proceduresPerSession: number;
  weeklyDemandInflow: number;
  cancellationRatePct: number;
  backlogHorizonWeeks: number;
  // Cost assumptions (optional user-entered)
  annualCostPerDoctorUsd: number;
  annualCostPerNurseUsd: number;
  annualCostPerBedUsd: number;
  costPerExtraSessionUsd: number;
}

export interface SensitivityRow {
  parameter: string;
  minus20Result: string;
  baseResult: string;
  plus20Result: string;
  impactNote: string;
}

export interface DeterministicScenarioResult {
  scenarioName: string;
  category: ScenarioCategory;
  scopeLabel: string;
  populationThousands: number;
  baselineInputs: {
    doctorsPer1000: number;
    nursesPer1000: number;
    vacancyRatePct: number;
    burnoutIndex: number;
    physicalBedsPer1000: number;
    staffedBedsPer1000Proxy: number;
    icuOccupancyPct: number;
    avgLosDays: number;
    electiveWaitWeeks: number;
    weeklyProcedures: number;
    weeklyDemandInflow: number;
  };
  interventionInputs: DeterministicScenarioInput;
  calculatedOutputs: {
    newDoctorsPer1000: number;
    newNursesPer1000: number;
    newVacancyRatePct: number;
    effectiveStaffingAvailabilityIndex: number; // 100 = baseline
    burnoutConstraintTriggered: boolean;
    newPhysicalBedsPer1000: number;
    newStaffedBedsPer1000: number;
    unstaffedPhysicalBedsAddedPer1000: number;
    newAvgLosDays: number;
    littlesLawIcuOccupancyPct: number;
    icuGapToTargetPp: number;
    weeklyEffectiveProcedures: number;
    weeklyNetBacklogChangeCases: number;
    cumulativeBacklogReductionCases: number;
    estimatedAnnualInterventionCostUsd: number;
    costPerBacklogCaseClearedUsd: number | null;
  };
  modeledVsAssumed: Array<{
    item: string;
    classification: 'Observed Dataset Baseline' | 'Deterministic Arithmetic' | 'User-Entered Assumption' | 'Unmodeled / Unknown';
    explanation: string;
  }>;
  assumptions: string[];
  constraints: string[];
  sensitivityAnalysis: SensitivityRow[];
  limitations: string[];
  disclosure: string;
}

export function runDeterministicScenario(
  dataset: StarSchemaDataset,
  raw: DeterministicScenarioInput,
): DeterministicScenarioResult {
  const scenarioName = String(raw.scenarioName ?? 'Operational Intervention').trim().slice(0, 80) || 'Operational Intervention';
  const iso3 = String(raw.iso3 ?? 'ALL').toUpperCase().trim();
  const doctorChangePct = checkRange(raw.doctorChangePct ?? 0, 'Doctor staffing change %', -50, 100);
  const nurseChangePct = checkRange(raw.nurseChangePct ?? 0, 'Nurse staffing change %', -50, 100);
  const vacancyReductionPp = checkRange(raw.vacancyReductionPp ?? 0, 'Vacancy reduction (pp)', -20, 40);
  const internationalRecruitPct = checkRange(raw.internationalRecruitPct ?? 10, 'International recruitment %', 0, 100);
  const burnoutConstraintMax = checkRange(raw.burnoutConstraintMax ?? 75, 'Burnout constraint ceiling', 20, 100);

  const physicalBedsChangePct = checkRange(raw.physicalBedsChangePct ?? 0, 'Physical beds change %', -40, 100);
  const icuCapacityChangePct = checkRange(raw.icuCapacityChangePct ?? 0, 'ICU capacity change %', -40, 100);
  const staffedBedRatioPct = checkRange(raw.staffedBedRatioPct ?? 70, 'Staffed-bed availability %', 0, 100);
  const expectedDemandChangePct = checkRange(raw.expectedDemandChangePct ?? 0, 'Expected demand change %', -40, 100);
  const losChangePct = checkRange(raw.losChangePct ?? 0, 'Length of stay change %', -35, 50);
  const targetIcuUtilizationPct = checkRange(raw.targetIcuUtilizationPct ?? 82, 'Target ICU utilization %', 40, 98);

  const baselineWeeklyProcedures = checkRange(raw.baselineWeeklyProcedures ?? 1200, 'Baseline weekly procedures', 0, 1_000_000);
  const additionalOperatingSessionsPerWeek = checkRange(raw.additionalOperatingSessionsPerWeek ?? 0, 'Additional operating sessions/week', 0, 10_000);
  const proceduresPerSession = checkRange(raw.proceduresPerSession ?? 5, 'Procedures per session', 0, 100);
  const weeklyDemandInflow = checkRange(raw.weeklyDemandInflow ?? 1250, 'Weekly demand inflow', 0, 1_000_000);
  const cancellationRatePct = checkRange(raw.cancellationRatePct ?? 8, 'Cancellation rate %', 0, 100);
  const backlogHorizonWeeks = checkRange(raw.backlogHorizonWeeks ?? 26, 'Backlog horizon (weeks)', 1, 260);

  const annualCostPerDoctorUsd = checkRange(raw.annualCostPerDoctorUsd ?? 160000, 'Annual cost per doctor (USD)', 0, 2_000_000);
  const annualCostPerNurseUsd = checkRange(raw.annualCostPerNurseUsd ?? 75000, 'Annual cost per nurse (USD)', 0, 1_000_000);
  const annualCostPerBedUsd = checkRange(raw.annualCostPerBedUsd ?? 120000, 'Annual cost per bed (USD)', 0, 5_000_000);
  const costPerExtraSessionUsd = checkRange(raw.costPerExtraSessionUsd ?? 6500, 'Cost per extra operating session (USD)', 0, 500_000);

  let countryIds: Set<number>;
  let scopeLabel: string;
  let populationThousands: number;
  if (iso3 === 'ALL') {
    countryIds = new Set(dataset.countries.map((c) => c.country_id));
    scopeLabel = `All ${dataset.countries.length} Countries`;
    populationThousands = dataset.systems.reduce((acc, s) => acc + s.population_thousands, 0);
  } else {
    const c = dataset.countryByIso3.get(iso3);
    if (!c) throw new SimulationValidationError(`Unknown country ISO3 "${iso3}".`);
    countryIds = new Set([c.country_id]);
    scopeLabel = `${c.country_name} (${c.iso3})`;
    populationThousands = dataset.systems
      .filter((s) => s.country_id === c.country_id)
      .reduce((acc, s) => acc + s.population_thousands, 0);
  }

  const latestYear = Math.max(...dataset.dates.map((d) => d.year));
  const perfLatest = dataset.performance.filter(
    (p) => countryIds.has(p.country_id) && dataset.dateById.get(p.date_id)?.year === latestYear,
  );
  const workLatest = dataset.workforce.filter(
    (w) => countryIds.has(w.country_id) && w.survey_year === latestYear,
  );

  const baseDocs = mean(workLatest.map((w) => w.doctors_per_1000));
  const baseNurses = mean(workLatest.map((w) => w.nurses_per_1000));
  const baseVac = mean(workLatest.map((w) => w.vacancy_rate_pct));
  const baseBurnout = mean(workLatest.map((w) => w.burnout_index));
  const baseBeds = mean(perfLatest.map((p) => p.beds_per_1000));
  const baseIcu = mean(perfLatest.map((p) => p.icu_occupancy_pct));
  const baseLos = mean(perfLatest.map((p) => p.avg_length_of_stay_days));
  const baseWait = mean(perfLatest.map((p) => p.elective_wait_weeks));
  const baseStaffedBedsProxy = baseBeds * Math.max(0, 1 - baseVac / 100);

  // Compute deterministic outputs cleanly
  const computeCore = (p: {
    docPct: number;
    nursePct: number;
    vacRedPp: number;
    physBedPct: number;
    icuCapPct: number;
    staffBedRatio: number;
    demandPct: number;
    losPct: number;
    extraSessions: number;
    cancelPct: number;
  }) => {
    const newDocs = Math.max(0, baseDocs * (1 + p.docPct / 100));
    const newNurses = Math.max(0, baseNurses * (1 + p.nursePct / 100));
    const newVac = Math.max(0, Math.min(100, baseVac - p.vacRedPp));
    const zeroStaff = newDocs <= 0 && newNurses <= 0;

    // Staffing availability index relative to baseline (explicit arithmetic)
    const rawStaffRatio =
      zeroStaff
        ? 0
        : (0.4 * (baseDocs > 0 ? newDocs / baseDocs : 1) +
            0.6 * (baseNurses > 0 ? newNurses / baseNurses : 1)) *
          ((1 - newVac / 100) / Math.max(0.05, 1 - baseVac / 100));

    const burnoutTriggered = baseBurnout > burnoutConstraintMax;
    // If burnout ceiling is breached, cap overtime/effective staffing productivity at 95% of nominal headcount
    const effectiveStaffRatio = burnoutTriggered ? Math.min(rawStaffRatio, 0.95) : rawStaffRatio;

    // Adding physical beds NEVER automatically creates staffed capacity: scaled by staffedBedRatioPct AND staffing availability!
    const addedPhysicalBeds = baseBeds * (p.physBedPct / 100);
    const newPhysicalBeds = Math.max(0, baseBeds + addedPhysicalBeds);
    const staffedFraction = zeroStaff ? 0 : Math.min(1, (p.staffBedRatio / 100) * Math.min(1.25, effectiveStaffRatio));
    const addedStaffedBeds = addedPhysicalBeds >= 0 ? addedPhysicalBeds * staffedFraction : addedPhysicalBeds;
    const newStaffedBeds = Math.max(0, baseStaffedBedsProxy + addedStaffedBeds);
    const unstaffedAdded = Math.max(0, addedPhysicalBeds - addedStaffedBeds);

    const newLos = Math.max(0.5, baseLos * (1 + p.losPct / 100));
    // Effective ICU capacity incorporates explicit ICU capacity slider constrained by staffed-bed ratio
    const effectiveIcuCapacityFactor = zeroStaff
      ? 0
      : Math.max(0.1, 1 + (p.icuCapPct / 100) * staffedFraction);
    const littlesLawIcu =
      effectiveIcuCapacityFactor <= 0
        ? 100
        : Math.min(
            100,
            Math.max(
              10,
              baseIcu *
                ((1 + p.demandPct / 100) * (1 + p.losPct / 100)) /
                effectiveIcuCapacityFactor,
            ),
          );

    // Elective backlog transparent queue arithmetic (NO unsupported causal wait-weeks claim!)
    const staffConstraintMultiplier = zeroStaff ? 0 : Math.min(1.25, Math.max(0, effectiveStaffRatio));
    const grossWeeklyProcedures =
      (baselineWeeklyProcedures + p.extraSessions * proceduresPerSession) * staffConstraintMultiplier;
    const weeklyEffectiveProcedures = grossWeeklyProcedures * (1 - p.cancelPct / 100);
    const weeklyNetReduction = weeklyEffectiveProcedures - weeklyDemandInflow;
    const cumulativeReduction = weeklyNetReduction * backlogHorizonWeeks;

    // Transparent cost arithmetic scaled to 100k reference catchment or scoped population (capped cleanly for readability)
    const unitPopK = Math.min(populationThousands, 1000); // Per 1,000k (1 million) reference regional catchment
    const addedDocsAbs = Math.max(0, (newDocs - baseDocs) * unitPopK);
    const addedNursesAbs = Math.max(0, (newNurses - baseNurses) * unitPopK);
    const addedBedsAbs = Math.max(0, (newPhysicalBeds - baseBeds) * unitPopK);
    const annualSessionCost = p.extraSessions * costPerExtraSessionUsd * 52;
    const estimatedAnnualCost =
      addedDocsAbs * annualCostPerDoctorUsd +
      addedNursesAbs * annualCostPerNurseUsd +
      addedBedsAbs * annualCostPerBedUsd +
      annualSessionCost;

    return {
      newDocs,
      newNurses,
      newVac,
      effectiveStaffingAvailabilityIndex: effectiveStaffRatio * 100,
      burnoutTriggered,
      newPhysicalBeds,
      newStaffedBeds,
      unstaffedAdded,
      newLos,
      littlesLawIcu,
      weeklyEffectiveProcedures,
      weeklyNetReduction,
      cumulativeReduction,
      estimatedAnnualCost,
    };
  };

  const baseRun = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: staffedBedRatioPct,
    demandPct: expectedDemandChangePct,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: cancellationRatePct,
  });

  // One-at-a-time parameter sensitivity (±20% perturbations on key levers)
  const sensDemandLow = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: staffedBedRatioPct,
    demandPct: expectedDemandChangePct - 10,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: cancellationRatePct,
  });
  const sensDemandHigh = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: staffedBedRatioPct,
    demandPct: expectedDemandChangePct + 10,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: cancellationRatePct,
  });
  const sensStaffRatioLow = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: Math.max(0, staffedBedRatioPct - 20),
    demandPct: expectedDemandChangePct,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: cancellationRatePct,
  });
  const sensStaffRatioHigh = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: Math.min(100, staffedBedRatioPct + 20),
    demandPct: expectedDemandChangePct,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: cancellationRatePct,
  });
  const sensCancelLow = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: staffedBedRatioPct,
    demandPct: expectedDemandChangePct,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: Math.max(0, cancellationRatePct - 4),
  });
  const sensCancelHigh = computeCore({
    docPct: doctorChangePct,
    nursePct: nurseChangePct,
    vacRedPp: vacancyReductionPp,
    physBedPct: physicalBedsChangePct,
    icuCapPct: icuCapacityChangePct,
    staffBedRatio: staffedBedRatioPct,
    demandPct: expectedDemandChangePct,
    losPct: losChangePct,
    extraSessions: additionalOperatingSessionsPerWeek,
    cancelPct: Math.min(100, cancellationRatePct + 4),
  });

  const costPerCase =
    baseRun.cumulativeReduction > 0
      ? round2(baseRun.estimatedAnnualCost / baseRun.cumulativeReduction)
      : null;

  return {
    scenarioName,
    category: raw.category ?? 'combined',
    scopeLabel,
    populationThousands: round2(populationThousands),
    baselineInputs: {
      doctorsPer1000: round2(baseDocs),
      nursesPer1000: round2(baseNurses),
      vacancyRatePct: round2(baseVac),
      burnoutIndex: round2(baseBurnout),
      physicalBedsPer1000: round2(baseBeds),
      staffedBedsPer1000Proxy: round2(baseStaffedBedsProxy),
      icuOccupancyPct: round2(baseIcu),
      avgLosDays: round2(baseLos),
      electiveWaitWeeks: round2(baseWait),
      weeklyProcedures: baselineWeeklyProcedures,
      weeklyDemandInflow,
    },
    interventionInputs: {
      ...raw,
      scenarioName,
      iso3,
      doctorChangePct,
      nurseChangePct,
      vacancyReductionPp,
      internationalRecruitPct,
      burnoutConstraintMax,
      physicalBedsChangePct,
      icuCapacityChangePct,
      staffedBedRatioPct,
      expectedDemandChangePct,
      losChangePct,
      targetIcuUtilizationPct,
      baselineWeeklyProcedures,
      additionalOperatingSessionsPerWeek,
      proceduresPerSession,
      weeklyDemandInflow,
      cancellationRatePct,
      backlogHorizonWeeks,
      annualCostPerDoctorUsd,
      annualCostPerNurseUsd,
      annualCostPerBedUsd,
      costPerExtraSessionUsd,
    },
    calculatedOutputs: {
      newDoctorsPer1000: round2(baseRun.newDocs),
      newNursesPer1000: round2(baseRun.newNurses),
      newVacancyRatePct: round2(baseRun.newVac),
      effectiveStaffingAvailabilityIndex: round2(baseRun.effectiveStaffingAvailabilityIndex),
      burnoutConstraintTriggered: baseRun.burnoutTriggered,
      newPhysicalBedsPer1000: round2(baseRun.newPhysicalBeds),
      newStaffedBedsPer1000: round2(baseRun.newStaffedBeds),
      unstaffedPhysicalBedsAddedPer1000: round2(baseRun.unstaffedAdded),
      newAvgLosDays: round2(baseRun.newLos),
      littlesLawIcuOccupancyPct: round2(baseRun.littlesLawIcu),
      icuGapToTargetPp: round2(baseRun.littlesLawIcu - targetIcuUtilizationPct),
      weeklyEffectiveProcedures: round2(baseRun.weeklyEffectiveProcedures),
      weeklyNetBacklogChangeCases: round2(baseRun.weeklyNetReduction),
      cumulativeBacklogReductionCases: Math.round(baseRun.cumulativeReduction),
      estimatedAnnualInterventionCostUsd: Math.round(baseRun.estimatedAnnualCost),
      costPerBacklogCaseClearedUsd: costPerCase,
    },
    modeledVsAssumed: [
      {
        item: '2024 Regional Baseline (Beds, ICU, LOS, Doctors, Nurses, Vacancy, Burnout)',
        classification: 'Observed Dataset Baseline',
        explanation: `Computed directly from the validated ${latestYear} dataset records for ${scopeLabel}.`,
      },
      {
        item: 'Staffed-Bed Capacity & Little’s Law ICU Pressure',
        classification: 'Deterministic Arithmetic',
        explanation:
          'Added physical beds are multiplied by user-specified staffed-bed availability and staffing index; ICU occupancy follows (Demand × LOS) / Staffed ICU Capacity.',
      },
      {
        item: 'Elective Backlog Case Clearance (Cases/Week)',
        classification: 'Deterministic Arithmetic',
        explanation:
          'Calculated transparently as [(Baseline + Extra Sessions × Cases/Session) × Staff Factor × (1 − Cancellation%)] − Weekly Inflow. Does NOT claim a causal waiting-time reduction in weeks without a procedure-level queue model.',
      },
      {
        item: 'Unit Staffing/Bed/Session Costs & Cancellation Rates',
        classification: 'User-Entered Assumption',
        explanation:
          'Cost and theater throughput parameters are not present in the hackathon CSV dataset and reflect explicit user-entered planning assumptions.',
      },
      {
        item: 'Clinical Readmission Risk, Recruitment Lead Times & Political Feasibility',
        classification: 'Unmodeled / Unknown',
        explanation:
          'Rapid LOS compression or international recruitment shifts may induce clinical or ethical side effects not captured in deterministic accounting.',
      },
    ],
    assumptions: [
      `Annual staffing and bed cost estimates are standardized per 1,000,000 regional catchment (scoped population: ${round2(populationThousands).toLocaleString()}k).`,
      `International recruitment share (${internationalRecruitPct}%) is tracked as an operational dependency assumption and does not alter arithmetic throughput.`,
      `Burnout constraint ceiling (${burnoutConstraintMax}) caps effective staffing productivity at 95% when baseline burnout exceeds the threshold.`,
    ],
    constraints: [
      `Physical beds added do NOT automatically become staffed capacity (staffed-bed ratio = ${staffedBedRatioPct}%).`,
      `Zero active clinicians forces effective staffed capacity and procedure throughput to 0.`,
      `Target ICU utilization threshold set at ${targetIcuUtilizationPct}%.`,
    ],
    sensitivityAnalysis: [
      {
        parameter: 'Expected Demand (±10 pp)',
        minus20Result: `${round2(sensDemandLow.littlesLawIcu)}% ICU`,
        baseResult: `${round2(baseRun.littlesLawIcu)}% ICU`,
        plus20Result: `${round2(sensDemandHigh.littlesLawIcu)}% ICU`,
        impactNote: 'Demand surges directly raise Little’s Law occupancy unless offset by staffed capacity or safe discharge pathways.',
      },
      {
        parameter: 'Staffed-Bed Availability (±20 pp)',
        minus20Result: `${round2(sensStaffRatioLow.newStaffedBeds)} staffed beds/1k`,
        baseResult: `${round2(baseRun.newStaffedBeds)} staffed beds/1k`,
        plus20Result: `${round2(sensStaffRatioHigh.newStaffedBeds)} staffed beds/1k`,
        impactNote: 'Demonstrates that physical bed expansion fails to add capacity if clinical staffing is unavailable.',
      },
      {
        parameter: 'Theater Cancellation Rate (±4 pp)',
        minus20Result: `${Math.round(sensCancelLow.cumulativeReduction).toLocaleString()} cases`,
        baseResult: `${Math.round(baseRun.cumulativeReduction).toLocaleString()} cases`,
        plus20Result: `${Math.round(sensCancelHigh.cumulativeReduction).toLocaleString()} cases`,
        impactNote: `Impact on ${backlogHorizonWeeks}-week cumulative net backlog clearance.`,
      },
    ],
    limitations: [
      'Deterministic scenario calculations do not establish causal clinical elasticities.',
      'True elective waiting-time distribution depends on specialty case mix and triage prioritization absent from this dataset.',
      'All baseline dataset metrics are simulated synthetic scenario values.',
    ],
    disclosure: SYNTHETIC_SOURCE_BANNER,
  };
}

export interface ConstrainedSearchInput {
  iso3: string;
  maxAnnualBudgetUsd: number;
  maxStaffingIncreasePct: number;
  maxPhysicalBedsIncreasePct: number;
  maxExtraSessionsPerWeek: number;
  expectedDemandChangePct: number;
  targetIcuCeilingPct: number;
  minWeeklyBacklogClearanceCases: number;
  staffedBedRatioPct: number;
}

export interface ConstrainedSearchCandidate {
  rank: number;
  label: string;
  nurseChangePct: number;
  doctorChangePct: number;
  physicalBedsChangePct: number;
  icuCapacityChangePct: number;
  losChangePct: number;
  extraSessionsPerWeek: number;
  estimatedAnnualCostUsd: number;
  projectedIcuPct: number;
  weeklyNetBacklogChangeCases: number;
  objectiveScore: number;
  selectionRationale: string;
}

export interface ConstrainedSearchResult {
  scopeLabel: string;
  searchMethod: string;
  totalGridCombinationsEvaluated: number;
  feasibleCount: number;
  isFeasible: boolean;
  infeasibilityReason: string | null;
  topFeasibleOptions: ConstrainedSearchCandidate[];
  constraintsApplied: string[];
  caveat: string;
  disclosure: string;
}

/**
 * Transparent discrete constrained grid search over staffing, capacity, LOS, and theater sessions.
 * Explicitly avoids claiming global optimality outside the documented discrete grid.
 */
export function runConstrainedOptimization(
  dataset: StarSchemaDataset,
  raw: ConstrainedSearchInput,
): ConstrainedSearchResult {
  const iso3 = String(raw.iso3 ?? 'ALL').toUpperCase().trim();
  const maxBudget = checkRange(raw.maxAnnualBudgetUsd, 'Available annual budget (USD)', 0, 50_000_000_000);
  const maxStaff = checkRange(raw.maxStaffingIncreasePct, 'Max staffing increase %', 0, 50);
  const maxBeds = checkRange(raw.maxPhysicalBedsIncreasePct, 'Max bed increase %', 0, 50);
  const maxSessions = checkRange(raw.maxExtraSessionsPerWeek, 'Max extra sessions/week', 0, 500);
  const demandPct = checkRange(raw.expectedDemandChangePct ?? 0, 'Expected demand change %', -30, 50);
  const targetIcu = checkRange(raw.targetIcuCeilingPct ?? 82, 'Target ICU ceiling %', 40, 99);
  const minClearance = checkRange(raw.minWeeklyBacklogClearanceCases ?? 0, 'Min weekly backlog clearance', -500, 10_000);
  const staffedRatio = checkRange(raw.staffedBedRatioPct ?? 75, 'Staffed-bed ratio %', 0, 100);

  const staffGrid = Array.from(new Set([0, Math.round(maxStaff * 0.5), maxStaff]));
  const bedGrid = Array.from(new Set([0, Math.round(maxBeds * 0.5), maxBeds]));
  const losGrid = [0, -5, -10];
  const sessionGrid = Array.from(new Set([0, Math.round(maxSessions * 0.5), maxSessions]));

  let evaluated = 0;
  const feasible: ConstrainedSearchCandidate[] = [];
  let scopeLabel = iso3;

  for (const st of staffGrid) {
    for (const bd of bedGrid) {
      for (const los of losGrid) {
        for (const sess of sessionGrid) {
          evaluated++;
          const res = runDeterministicScenario(dataset, {
            scenarioName: 'Grid Candidate',
            category: 'combined',
            iso3,
            doctorChangePct: Math.round(st * 0.6),
            nurseChangePct: st,
            vacancyReductionPp: Math.min(8, Math.round(st * 0.35)),
            internationalRecruitPct: 12,
            burnoutConstraintMax: 80,
            physicalBedsChangePct: bd,
            icuCapacityChangePct: bd,
            staffedBedRatioPct: staffedRatio,
            expectedDemandChangePct: demandPct,
            losChangePct: los,
            targetIcuUtilizationPct: targetIcu,
            baselineWeeklyProcedures: 1200,
            additionalOperatingSessionsPerWeek: sess,
            proceduresPerSession: 5,
            weeklyDemandInflow: 1200,
            cancellationRatePct: 8,
            backlogHorizonWeeks: 26,
            annualCostPerDoctorUsd: 160000,
            annualCostPerNurseUsd: 75000,
            annualCostPerBedUsd: 120000,
            costPerExtraSessionUsd: 6500,
          });
          scopeLabel = res.scopeLabel;
          const cost = res.calculatedOutputs.estimatedAnnualInterventionCostUsd;
          const icu = res.calculatedOutputs.littlesLawIcuOccupancyPct;
          const clearance = res.calculatedOutputs.weeklyNetBacklogChangeCases;

          if (cost <= maxBudget && icu <= targetIcu && clearance >= minClearance) {
            // Transparent composite objective: reward ICU headroom below target + backlog clearance − normalized cost penalty
            const icuHeadroom = Math.max(0, targetIcu - icu);
            const costPenalty = maxBudget > 0 ? (cost / maxBudget) * 20 : 0;
            const score = round2(icuHeadroom * 1.5 + Math.min(50, Math.max(0, clearance) * 0.25) - costPenalty);
            feasible.push({
              rank: 0,
              label: `Staff +${st}% · Beds +${bd}% · LOS ${los}% · +${sess} sessions/wk`,
              nurseChangePct: st,
              doctorChangePct: Math.round(st * 0.6),
              physicalBedsChangePct: bd,
              icuCapacityChangePct: bd,
              losChangePct: los,
              extraSessionsPerWeek: sess,
              estimatedAnnualCostUsd: cost,
              projectedIcuPct: icu,
              weeklyNetBacklogChangeCases: clearance,
              objectiveScore: score,
              selectionRationale: `Meets budget ($${cost.toLocaleString()} ≤ $${maxBudget.toLocaleString()}), keeps Little’s Law ICU pressure at ${icu}% (≤ ${targetIcu}%), and achieves ${clearance >= 0 ? '+' : ''}${clearance} net cases/week.`,
            });
          }
        }
      }
    }
  }

  feasible.sort((a, b) => b.objectiveScore - a.objectiveScore || a.estimatedAnnualCostUsd - b.estimatedAnnualCostUsd);
  const top = feasible.slice(0, 6).map((c, idx) => ({ ...c, rank: idx + 1 }));

  return {
    scopeLabel,
    searchMethod: `Discrete constrained grid enumeration across ${evaluated} candidate combinations (Staffing × Beds/ICU × LOS × Extra Operating Sessions). Objective = 1.5×(ICU Headroom) + 0.25×(Net Weekly Clearance) − 20×(Budget Utilization).`,
    totalGridCombinationsEvaluated: evaluated,
    feasibleCount: feasible.length,
    isFeasible: feasible.length > 0,
    infeasibilityReason:
      feasible.length === 0
        ? `No combination within the evaluated discrete search grid satisfies all constraints simultaneously (Budget ≤ $${maxBudget.toLocaleString()}, ICU ≤ ${targetIcu}%, Net Weekly Clearance ≥ ${minClearance} cases/wk under ${demandPct >= 0 ? '+' : ''}${demandPct}% demand). Relax budget, demand, or operational targets and re-run.`
        : null,
    topFeasibleOptions: top,
    constraintsApplied: [
      `Annual Budget ≤ $${maxBudget.toLocaleString()} (per 1M catchment)`,
      `Max Nurse Staffing Increase ≤ +${maxStaff}%`,
      `Max Physical Bed Expansion ≤ +${maxBeds}% (with ${staffedRatio}% staffed-bed ratio)`,
      `Max Extra Operating Sessions ≤ +${maxSessions}/week`,
      `Projected Little's Law ICU Occupancy ≤ ${targetIcu}%`,
      `Weekly Net Backlog Clearance ≥ ${minClearance} cases/week`,
    ],
    caveat:
      'Ranked candidates are best-performing feasible options inside the documented discrete search grid—NOT a claim of continuous global optimality or proven real-world clinical causality.',
    disclosure: SYNTHETIC_SOURCE_BANNER,
  };
}
