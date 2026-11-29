export type PandemicPhase = 'Pre-Pandemic' | 'Acute Pandemic' | 'Recovery' | 'Post-Pandemic';

export interface CountryRow {
  country_id: number;
  iso3: string;
  country_name: string;
  who_region: string;
  income_group: string;
  is_oecd_member: boolean;
  is_eu_member: boolean;
  healthcare_model: string;
  population_millions: number;
}

export interface HealthSystemRow {
  system_id: number;
  country_id: number;
  system_code: string;
  system_name: string;
  area_type: string;
  population_thousands: number;
  hospitals_count: number;
}

export interface DateRow {
  date_id: number;
  quarter_start_date: string;
  quarter_end_date: string;
  year: number;
  quarter: number;
  year_quarter: string;
  uk_fiscal_year: string;
  pandemic_phase: PandemicPhase;
  is_acute_pandemic: boolean;
}

export interface PerformanceRow {
  perf_id: number;
  system_id: number;
  country_id: number;
  date_id: number;
  beds_per_1000: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  excess_mortality_per_100k: number;
  mortality_per_1000: number;
  readmission_30d_pct: number;
  avg_length_of_stay_days: number;
  cardiovascular_prevalence_pct: number;
  diabetes_prevalence_pct: number;
  cancer_incidence_per_100k: number;
  respiratory_illness_pct: number;
  health_spend_per_capita_usd: number;
}

export interface WorkforceRow {
  workforce_id: number;
  system_id: number;
  country_id: number;
  date_id: number;
  survey_year: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  vacancy_rate_pct: number;
  burnout_index: number;
  international_recruit_pct: number;
}

export interface StarSchemaDataset {
  countries: CountryRow[];
  systems: HealthSystemRow[];
  dates: DateRow[];
  performance: PerformanceRow[];
  workforce: WorkforceRow[];
  countryById: Map<number, CountryRow>;
  countryByIso3: Map<string, CountryRow>;
  systemById: Map<number, HealthSystemRow>;
  dateById: Map<number, DateRow>;
}

export interface TableAuditSummary {
  table: string;
  fileName: string;
  rowCount: number;
  expectedRowCount: number;
  pkColumn: string;
  pkUnique: boolean;
  missingValues: number;
  status: 'pass' | 'warn';
}

export interface ForeignKeyCheck {
  relationship: string;
  orphanCount: number;
  status: 'pass' | 'fail';
}

export interface OutlierSummary {
  metric: string;
  table: string;
  q1: number;
  q3: number;
  iqr: number;
  lowerFence: number;
  upperFence: number;
  outlierCount: number;
  min: number;
  max: number;
  note: string;
}

export interface DataQualityAudit {
  syntheticDisclosure: string;
  tables: TableAuditSummary[];
  foreignKeys: ForeignKeyCheck[];
  outliers: OutlierSummary[];
  methodologicalCaveats: string[];
  dataGaps: string[];
  checkedAt: string;
}

export interface AnalyticsFilter {
  countryIds?: number[];
  whoRegions?: string[];
  incomeGroups?: string[];
  healthcareModels?: string[];
  areaTypes?: string[];
  oecdOnly?: boolean;
  euOnly?: boolean;
  pandemicPhases?: PandemicPhase[];
  startDateId?: number;
  endDateId?: number;
  aggregationMode?: 'population_weighted' | 'unweighted';
}

export interface KpiSummary {
  countriesIncluded: number;
  regionsIncluded: number;
  quartersIncluded: number;
  observationsCount: number;
  avgIcuOccupancyPct: number;
  avgEd4hrPct: number;
  avgElectiveWaitWeeks: number;
  avgExcessMortalityPer100k: number;
  avgBedsPer1000: number;
  avgSpendPerCapitaUsd: number;
  avgVacancyRatePct: number | null;
  avgBurnoutIndex: number | null;
  hasWorkforceDataInWindow: boolean;
  aggregationMethod: string;
}

export interface CountrySnapshot {
  country_id: number;
  iso3: string;
  country_name: string;
  who_region: string;
  income_group: string;
  healthcare_model: string;
  is_oecd_member: boolean;
  is_eu_member: boolean;
  population_millions: number;
  regions_count: number;
  hospitals_total: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  excess_mortality_per_100k: number;
  mortality_per_1000: number;
  readmission_30d_pct: number;
  beds_per_1000: number;
  avg_length_of_stay_days: number;
  respiratory_illness_pct: number;
  cardiovascular_prevalence_pct: number;
  diabetes_prevalence_pct: number;
  cancer_incidence_per_100k: number;
  health_spend_per_capita_usd: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  vacancy_rate_pct: number;
  burnout_index: number;
  international_recruit_pct: number;
  efficiency_score: number;
  recovery_class: 'Recovered' | 'Improving' | 'Persistent Backlog' | 'Worsening';
  wait_change_2019_to_2021_pct: number;
  wait_ratio_2024_vs_2019: number;
}

export interface RegionDetailRow {
  system_id: number;
  system_code: string;
  system_name: string;
  country_id: number;
  iso3: string;
  country_name: string;
  area_type: string;
  population_thousands: number;
  hospitals_count: number;
  icu_occupancy_pct: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  beds_per_1000: number;
  health_spend_per_capita_usd: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  vacancy_rate_pct: number;
  burnout_index: number;
  high_risk_flag: boolean;
}

export interface PandemicShockAnalysis {
  icuPreMean: number;
  icuAcuteMean: number;
  icuPostMean: number;
  icuChangePp: number;
  icuRelativeChangePct: number;
  edPreMean: number;
  edAcuteMean: number;
  edPostMean: number;
  edTroughQuarter: string;
  edTroughValue: number;
  edDeltaFromPreToPostPp: number;
  respiratoryPreMean: number;
  respiratoryPeakQuarter: string;
  respiratoryPeakValue: number;
  respiratoryPostMean: number;
  respiratoryReturnedToBaseline: boolean;
  excessMortalityAcuteMean: number;
  excessMortalityPost2023Mean: number;
  excessMortality2024PartialMean: number;
  negativeExcessMortalitySharePct: number;
  quarterlySeries: Array<{
    date_id: number;
    year_quarter: string;
    pandemic_phase: PandemicPhase;
    icu_occupancy_pct: number;
    ed_4hr_pct: number;
    respiratory_illness_pct: number;
    excess_mortality_per_100k: number;
    elective_wait_weeks: number;
    health_spend_per_capita_usd: number;
    cardiovascular_prevalence_pct: number;
    diabetes_prevalence_pct: number;
    cancer_incidence_per_100k: number;
    avg_length_of_stay_days: number;
    readmission_30d_pct: number;
    mortality_per_1000: number;
  }>;
  countryIcuShockRanking: Array<{
    iso3: string;
    country_name: string;
    pre_icu: number;
    acute_icu: number;
    delta_pp: number;
    relative_pct: number;
    regional_spread_pp: number;
  }>;
  caveats: string[];
}

export interface ElectiveBacklogAnalysis {
  definitionSummary: string;
  countryWaitShifts: Array<{
    iso3: string;
    country_name: string;
    who_region: string;
    income_group: string;
    wait_2019: number;
    wait_2021: number;
    wait_2024: number;
    delta_2019_2021_weeks: number;
    delta_2019_2021_pct: number;
    ratio_2024_vs_2019: number;
    yoy_2023_2024_pct: number;
    recovery_class: 'Recovered' | 'Improving' | 'Persistent Backlog' | 'Worsening';
  }>;
  nordicGermanyQuarterly: Array<{
    year_quarter: string;
    SWE: number;
    NOR: number;
    DNK: number;
    FIN: number;
    DEU: number;
  }>;
  ukVsEuAnnual: Array<{
    year: number;
    uk_wait_weeks: number;
    eu_wait_weeks: number;
    uk_vs_2019_pct: number;
    uk_minus_eu_weeks: number;
  }>;
  classCounts: Record<'Recovered' | 'Improving' | 'Persistent Backlog' | 'Worsening', number>;
}

export interface WorkforceAnalysis {
  totalRegionYearPairs: number;
  annualTrend: Array<{
    year: number;
    burnout_index: number;
    vacancy_rate_pct: number;
    doctors_per_1000: number;
    nurses_per_1000: number;
    international_recruit_pct: number;
  }>;
  peakBurnoutYear: number;
  peakBurnoutValue: number;
  pearsonR: number;
  spearmanRho: number;
  pValueDisplay: string;
  pValueNumeric: number;
  sampleSize: number;
  correlationCaveat: string;
  ukVsEuAnnual: Array<{
    year: number;
    uk_vacancy_pct: number;
    eu_vacancy_pct: number;
    uk_burnout: number;
    eu_burnout: number;
    high_income_burnout: number;
  }>;
  ukPost2022BurnoutChange: number;
  highIncomePost2022BurnoutChange: number;
  scatterSample: Array<{
    system_code: string;
    country_name: string;
    iso3: string;
    income_group: string;
    survey_year: number;
    vacancy_rate_pct: number;
    burnout_index: number;
    doctors_per_1000: number;
    nurses_per_1000: number;
  }>;
  highRiskRegionsLatest: RegionDetailRow[];
}

export interface EfficiencyBenchmarkItem {
  iso3: string;
  country_name: string;
  income_group: string;
  healthcare_model: string;
  health_spend_per_capita_usd: number;
  beds_per_1000: number;
  doctors_per_1000: number;
  nurses_per_1000: number;
  ed_4hr_pct: number;
  elective_wait_weeks: number;
  readmission_30d_pct: number;
  mortality_per_1000: number;
  dea_score: number;
  peer_dea_score: number;
  composite_outcome_index: number;
  is_frontier: boolean;
}

export interface EfficiencyAnalysis {
  methodology: string;
  inputsUsed: string[];
  outputsUsed: string[];
  excludedMetricsNote: string;
  frontierCountries: string[];
  items: EfficiencyBenchmarkItem[];
}

export interface AnalyticsPayload {
  disclosure: string;
  appliedFilter: AnalyticsFilter;
  kpis: KpiSummary;
  countries: CountrySnapshot[];
  regions: RegionDetailRow[];
  pandemicShock: PandemicShockAnalysis;
  electiveBacklog: ElectiveBacklogAnalysis;
  workforce: WorkforceAnalysis;
  efficiency: EfficiencyAnalysis;
}

export interface RegressionModelReport {
  modelId: string;
  title: string;
  targetMetric: string;
  cadence: 'quarterly' | 'annual_q4';
  algorithm: string;
  trainPeriod: string;
  testPeriod: string;
  trainSamples: number;
  testSamples: number;
  features: string[];
  featureWeights: Array<{ feature: string; standardizedCoef: number }>;
  metrics: {
    trainMae: number;
    trainRmse: number;
    trainR2: number;
    testMae: number;
    testRmse: number;
    testR2: number;
    testMapePct: number | null;
    baselineName: string;
    baselineTestMae: number;
    baselineTestRmse: number;
    baselineTestR2: number;
    seasonalBaselineName?: string;
    seasonalBaselineTestMae?: number;
    seasonalBaselineTestRmse?: number;
    maeImprovementPct: number;
    beatsBestBaseline: boolean;
    recommendedPredictor: string;
  };
  series: Array<{
    year_quarter: string;
    split: 'train' | 'test' | 'forecast';
    actual: number | null;
    predicted: number;
    baseline: number | null;
    lower80: number | null;
    upper80: number | null;
  }>;
  limitations: string[];
}

export interface ClassifierModelReport {
  modelId: string;
  title: string;
  targetDefinition: string;
  cadence: 'annual_q4';
  algorithm: string;
  trainPeriod: string;
  testPeriod: string;
  trainSamples: number;
  testSamples: number;
  positiveRateTrainPct: number;
  positiveRateTestPct: number;
  metrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1: number;
    rocAuc: number;
    baselineName: string;
    baselineAccuracy: number;
    baselineF1: number;
    beatsBaselineOnF1: boolean;
    recommendedPredictor: string;
    confusionMatrix: { tp: number; fp: number; tn: number; fn: number };
  };
  featureWeights: Array<{ feature: string; weight: number }>;
  topPredictedRiskRegions: Array<{
    system_code: string;
    country_name: string;
    vacancy_rate_pct: number;
    burnout_index: number;
    predicted_risk_prob: number;
    actual_high_risk: boolean;
  }>;
  limitations: string[];
}

export interface ModelRegistryEntry {
  modelId: string;
  target: string;
  cadence: 'quarterly' | 'annual_q4';
  algorithm: string;
  trainPeriod: string;
  evaluationPeriod: string;
  validationStrategy: string;
  features: string[];
  primaryMetricName: string;
  modelMetricValue: number;
  baselineMetricValue: number;
  beatsBaseline: boolean;
  status: 'validated_candidate' | 'baseline_preferred';
  statusExplanation: string;
  version: string;
  lastTrainedDate: string;
}

export interface ScopedForecastSeries {
  scopeLabel: string;
  target: 'icu_occupancy_pct' | 'ed_4hr_pct' | 'elective_wait_weeks' | 'vacancy_rate_pct';
  unit: string;
  modelId: string;
  modelUsed: string;
  cautionNote: string;
  points: Array<{
    period: string;
    split: 'historical' | 'test' | 'forecast';
    actual: number | null;
    predicted: number | null;
    lower80: number | null;
    upper80: number | null;
  }>;
}

export interface ClusterSegment {
  clusterId: number;
  label: string;
  regionCount: number;
  avgIcuPct: number;
  avgElectiveWaitWeeks: number;
  avgVacancyPct: number;
  avgBurnout: number;
  avgSpendUsd: number;
  sampleCountries: string[];
}

export interface PredictiveSuitePayload {
  disclosure: string;
  validationProtocol: string;
  icuModel: RegressionModelReport;
  ed4hrModel: RegressionModelReport;
  electiveWaitModel: RegressionModelReport;
  workforceVacancyModel: RegressionModelReport;
  workforceClassifier: ClassifierModelReport;
  modelRegistry: ModelRegistryEntry[];
  clusters: ClusterSegment[];
  recoveryValidation: {
    algorithm: string;
    totalCountries: number;
    classDistribution: Record<string, number>;
    ruleDefinition: string;
    limitations: string[];
  };
}

export interface PolicySimulationInput {
  iso3?: string; // 'ALL' or specific ISO3
  systemId?: number | null; // Optional specific regional health_system.system_id
  spendChangePct: number; // -30 to +50
  doctorsChangePct: number; // -30 to +50
  nursesChangePct: number; // -30 to +50
  bedsChangePct: number; // -30 to +50
  demandChangePct: number; // -30 to +50
  losChangePct: number; // -30 to +30
  icuDemandChangePct: number; // -30 to +50
  budgetCeilingDeltaUsdM?: number | null; // Optional user budget ceiling for constraint check
}

export interface PolicySimulationResult {
  scopeLabel: string;
  scopeGranularity: 'global' | 'country' | 'health_system';
  populationCoveredMillions: number;
  baselinePeriod: string;
  baseline: {
    spendPerCapitaUsd: number;
    bedsPer1000: number;
    doctorsPer1000: number;
    nursesPer1000: number;
    icuOccupancyPct: number;
    electiveWaitWeeks: number;
    avgLosDays: number;
    ed4hrPct: number;
    vacancyRatePct: number;
    burnoutIndex: number;
  };
  directMathematicalConsequences: {
    newSpendPerCapitaUsd: number;
    newBedsPer1000: number;
    newDoctorsPer1000: number;
    newNursesPer1000: number;
    newAvgLosDays: number;
    effectiveBedCapacityFactor: number;
    littlesLawOccupancyPressurePct: number;
    estimatedAnnualSpendDeltaUsdMillions: number;
    withinBudgetCeiling: boolean | null;
    notes: string[];
  };
  modelBasedProjections: {
    projectedIcuOccupancyPct: number;
    icuDeltaPp: number;
    projectedElectiveWaitWeeks: number;
    electiveWaitDeltaWeeks: number;
    modelNote: string;
  };
  scenarioAssumptions: string[];
  unknownCausalEffects: string[];
  disclosure: string;
}

export interface SupplyGuardInput {
  itemName: string;
  category?: string;
  supplierName?: string;
  currentStockUnits: number;
  usableStockOverride?: number | null;
  dailyConsumptionUnits: number;
  expectedDemandChangePct?: number;
  leadTimeDays: number;
  safetyStockDays: number;
  minOrderQty: number;
  storageCapacityUnits: number;
  unitCostUsd: number;
  unitsExpiringWithin30Days: number;
}

export interface SupplyGuardResult {
  scenarioLabel: string;
  dataGapNotice: string;
  effectiveDailyConsumption: number;
  usableStockUnits: number;
  projectedExpiryWasteUnits: number;
  daysOfInventoryRemaining: number | null;
  daysOfInventoryDisplay: string;
  reorderPointUnits: number;
  suggestedOrderQty: number;
  estimatedOrderCostUsd: number;
  sensitivitySummary: Array<{
    scenario: string;
    dailyConsumption: number;
    daysOfInventory: string;
    reorderPoint: number;
    suggestedOrder: number;
    estimatedCostUsd: number;
  }>;
  riskFlags: Array<{ level: 'critical' | 'warning' | 'nominal'; code: string; message: string }>;
  trajectory30Days: Array<{
    day: number;
    projectedStockNoOrder: number;
    projectedStockWithOrder: number;
    reorderPoint: number;
  }>;
}

export interface GreenCareInput {
  facilityLabel: string;
  annualBedsCount: number;
  baselineElectricityKwh: number;
  baselineWaterM3: number;
  baselineClinicalWasteKg: number;
  baselineGeneralWasteKg?: number;
  wasteTreatmentMethod?: 'autoclave' | 'incineration' | 'mixed';
  electricityReductionPct: number;
  waterReductionPct: number;
  wasteReductionPct: number;
  reuseRecyclingPct?: number;
  renewableSharePct: number;
  electricityCostPerKwhUsd: number;
  waterCostPerM3Usd: number;
  wasteCostPerKgUsd: number;
  gridEmissionFactorKgCo2PerKwh: number | null;
  waterEmissionFactorKgCo2PerM3?: number | null;
  wasteEmissionFactorKgCo2PerKg?: number | null;
  emissionFactorSource?: string;
}

export interface GreenCareStreamDetail {
  stream: string;
  baselineValue: number;
  projectedValue: number;
  unit: string;
  emissionFactor: number | null;
  emissionFactorUnit: string;
  formula: string;
  baselineCo2Tonnes: number | null;
  projectedCo2Tonnes: number | null;
  status: 'calculated' | 'missing_emission_factor';
}

export interface GreenCareResult {
  scenarioLabel: string;
  dataGapNotice: string;
  emissionFactorNote: string;
  emissionFactorSource: string;
  missingEmissionFactors: string[];
  streams: GreenCareStreamDetail[];
  baseline: {
    electricityKwh: number;
    waterM3: number;
    clinicalWasteKg: number;
    co2eTonnes: number | null;
    annualCostUsd: number;
  };
  projected: {
    electricityKwh: number;
    waterM3: number;
    clinicalWasteKg: number;
    co2eTonnes: number | null;
    annualCostUsd: number;
  };
  deltas: {
    electricitySavedKwh: number;
    waterSavedM3: number;
    wasteReducedKg: number;
    co2eSavedTonnes: number | null;
    co2eReductionPct: number | null;
    annualCostSavingsUsd: number;
    co2eSavedPerBedKg: number | null;
  };
  sensitivitySummary: Array<{
    caseLabel: string;
    projectedCostUsd: number;
    annualSavingsUsd: number;
    co2eSavedTonnes: number | null;
  }>;
}

export interface ToolExecutionTrace {
  toolName: string;
  args: Record<string, unknown>;
  resultSummary: Record<string, unknown>;
}

export interface AdvisorQueryResponse {
  answer: string;
  toolsExecuted: ToolExecutionTrace[];
  modelUsed: string;
  disclosure: string;
}
