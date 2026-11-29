import type {
  AdvisorQueryResponse,
  AnalyticsFilter,
  AnalyticsPayload,
  CountryRow,
  DataQualityAudit,
  DateRow,
  GreenCareInput,
  GreenCareResult,
  HealthSystemRow,
  PolicySimulationInput,
  PolicySimulationResult,
  PredictiveSuitePayload,
  ScopedForecastSeries,
  SupplyGuardInput,
  SupplyGuardResult,
} from '../engine/types';
import type { EvidenceIntelligencePayload } from '../engine/evidenceEngine';
import type {
  DatasetValidationSummary,
  DatasetVersionRecord,
  TableKey,
} from '../engine/ingestion';
import type {
  ConstrainedSearchInput,
  ConstrainedSearchResult,
  DeterministicScenarioInput,
  DeterministicScenarioResult,
} from '../engine/optimizer';
import type { MetricDefinition, TableSchemaDoc } from '../engine/dataDictionary';
import type { ResilienceScorePayload, ResilienceWeights } from '../engine/resilience';

export interface BootstrapResponse {
  disclosure: string;
  fullDisclosure: string;
  countries: CountryRow[];
  dates: DateRow[];
  systems: HealthSystemRow[];
  areaTypes: string[];
  systemsCount: number;
  datasetVersion: DatasetVersionRecord;
  audit: DataQualityAudit;
}

export interface DataDictionaryResponse {
  disclosure: string;
  tables: TableSchemaDoc[];
  metrics: MetricDefinition[];
  limitations: string[];
}

export interface DataStatusResponse {
  versionInfo: {
    current: DatasetVersionRecord;
    history: DatasetVersionRecord[];
  };
  staging: DatasetValidationSummary;
  disclosure: string;
  writesDisabledInProduction: boolean;
}

export interface StageFilesResponse {
  identified: Array<{ fileName: string; table: TableKey | null; error?: string }>;
  validation: DatasetValidationSummary;
}

export interface EvidenceReportResponse {
  generatedAt: string;
  datasetVersion: DatasetVersionRecord;
  disclosure: string;
  fullDisclosure: string;
  audit: DataQualityAudit;
  kpis: AnalyticsPayload['kpis'];
  evidenceRegistry: EvidenceIntelligencePayload['evidenceRegistry'];
  phaseComparisons: EvidenceIntelligencePayload['pandemicImpact']['phaseComparisons'];
  quarterlySeries?: AnalyticsPayload['pandemicShock']['quarterlySeries'];
  resilienceSummary?: {
    indicatorLabel: string;
    methodologyNote: string;
    phaseGlobalSummary: ResilienceScorePayload['phaseGlobalSummary'];
    top5: ResilienceScorePayload['countries'];
    bottom5: ResilienceScorePayload['countries'];
  };
  pandemicShock: {
    icuPreMean: number;
    icuAcuteMean: number;
    icuChangePp: number;
    icuRelativeChangePct: number;
    edPreMean: number;
    edTroughQuarter: string;
    edTroughValue: number;
    edPostMean: number;
    respiratoryPeakQuarter: string;
    respiratoryPeakValue: number;
    respiratoryPostMean: number;
    excessMortalityAcuteMean: number;
    excessMortality2024PartialMean: number;
  };
  electiveBacklog: {
    year2019Vs2021Summary: EvidenceIntelligencePayload['electiveBacklog']['year2019Vs2021Summary'];
    classCounts: Record<string, number>;
    top5WaitJumps: AnalyticsPayload['electiveBacklog']['countryWaitShifts'];
    ukVsEu2024?: {
      year: number;
      uk_wait_weeks: number;
      eu_wait_weeks: number;
      uk_vs_2019_pct: number;
      uk_minus_eu_weeks: number;
    };
  };
  spending: EvidenceIntelligencePayload['spending'];
  outcomes: {
    cancerIncidenceByIncomeGroup: EvidenceIntelligencePayload['healthOutcomes']['cancerIncidenceByIncomeGroup'];
    cancerHighVsLowRatio: number | null;
    cancerCaveat: string;
  };
  workforce: {
    sampleSize: number;
    pearsonR: number;
    spearmanRho: number;
    pValueDisplay: string;
    peakBurnoutYear: number;
    peakBurnoutValue: number;
    ukPost2022BurnoutChange: number;
    highIncomePost2022BurnoutChange: number;
  };
  efficiency: {
    methodology: string;
    frontierCountries: string[];
    top5: AnalyticsPayload['efficiency']['items'];
  };
  predictiveSummary: {
    icuModel: PredictiveSuitePayload['icuModel']['metrics'];
    ed4hrModel: PredictiveSuitePayload['ed4hrModel']['metrics'];
    electiveWaitModel: PredictiveSuitePayload['electiveWaitModel']['metrics'];
    workforceVacancyModel: PredictiveSuitePayload['workforceVacancyModel']['metrics'];
    workforceClassifier: PredictiveSuitePayload['workforceClassifier']['metrics'];
    modelRegistry: PredictiveSuitePayload['modelRegistry'];
  };
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  bootstrap: () => requestJson<BootstrapResponse>('/api/bootstrap'),
  dictionary: () => requestJson<DataDictionaryResponse>('/api/dictionary'),
  dataStatus: () => requestJson<DataStatusResponse>('/api/data/status'),
  stageCsvFiles: (
    files: Array<{ fileName: string; csvText: string; tableHint?: TableKey }>,
  ) =>
    requestJson<StageFilesResponse>('/api/data/stage', {
      method: 'POST',
      body: JSON.stringify({ files }),
    }),
  commitStagedDataset: (label?: string) =>
    requestJson<{
      activated: boolean;
      validation: DatasetValidationSummary;
      version?: DatasetVersionRecord;
      versionInfo?: { current: DatasetVersionRecord; history: DatasetVersionRecord[] };
    }>('/api/data/commit', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  clearStaging: () =>
    requestJson<{ cleared: boolean; staging: DatasetValidationSummary }>(
      '/api/data/clear-staging',
      { method: 'POST' },
    ),
  resetDataset: () =>
    requestJson<{
      restored: boolean;
      version: DatasetVersionRecord;
      versionInfo: { current: DatasetVersionRecord; history: DatasetVersionRecord[] };
    }>('/api/data/reset', { method: 'POST' }),
  analytics: (filter: AnalyticsFilter) =>
    requestJson<AnalyticsPayload>('/api/analytics', {
      method: 'POST',
      body: JSON.stringify(filter),
    }),
  evidence: (filter: AnalyticsFilter) =>
    requestJson<EvidenceIntelligencePayload>('/api/evidence', {
      method: 'POST',
      body: JSON.stringify(filter),
    }),
  resilience: (filter: AnalyticsFilter, weights?: Partial<ResilienceWeights>) =>
    requestJson<ResilienceScorePayload>('/api/resilience', {
      method: 'POST',
      body: JSON.stringify({ filter, weights }),
    }),
  models: () => requestJson<PredictiveSuitePayload>('/api/models'),
  scopedForecast: (params: {
    target: 'icu_occupancy_pct' | 'ed_4hr_pct' | 'elective_wait_weeks' | 'vacancy_rate_pct';
    iso3?: string;
    systemId?: number;
  }) => {
    const qs = new URLSearchParams({ target: params.target });
    if (params.iso3) qs.set('iso3', params.iso3);
    if (params.systemId !== undefined) qs.set('systemId', String(params.systemId));
    return requestJson<ScopedForecastSeries>(`/api/models/forecast?${qs.toString()}`);
  },
  optimizeScenario: (input: DeterministicScenarioInput) =>
    requestJson<DeterministicScenarioResult>('/api/optimize/scenario', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  optimizeSearch: (input: ConstrainedSearchInput) =>
    requestJson<ConstrainedSearchResult>('/api/optimize/search', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  simulatePolicy: (input: PolicySimulationInput) =>
    requestJson<PolicySimulationResult>('/api/simulate/policy', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  simulateSupply: (input: SupplyGuardInput) =>
    requestJson<SupplyGuardResult>('/api/simulate/supply', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  simulateGreenCare: (input: GreenCareInput) =>
    requestJson<GreenCareResult>('/api/simulate/greencare', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  report: () => requestJson<EvidenceReportResponse>('/api/report'),
  queryAdvisor: (question: string, scenarioContext?: string) =>
    requestJson<AdvisorQueryResponse>('/api/advisor/query', {
      method: 'POST',
      body: JSON.stringify({ question, scenarioContext }),
    }),
};

export const CHART_FOOTNOTE =
  'Source: Hackathon synthetic health-system scenario dataset. Operational performance, workforce and expenditure values are simulated.';
