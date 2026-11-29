import 'dotenv/config';
import express from 'express';
import path from 'path';
import { z } from 'zod';
import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import {
  buildAuditForDataset,
  loadDataset,
  SYNTHETIC_DISCLOSURE,
} from './src/engine/dataLoader.ts';
import {
  EXPLICIT_DATA_LIMITATIONS,
  METRIC_DEFINITIONS,
  SYNTHETIC_SOURCE_BANNER,
  TABLE_DOCS,
} from './src/engine/dataDictionary.ts';
import { DatasetStore, type TableKey } from './src/engine/ingestion.ts';
import { runAnalytics } from './src/engine/analytics.ts';
import { buildEvidenceIntelligence } from './src/engine/evidenceEngine.ts';
import { computeResilienceScores, type ResilienceWeights } from './src/engine/resilience.ts';
import { buildPredictiveSuite, getScopedForecast } from './src/engine/predictive.ts';
import {
  runConstrainedOptimization,
  runDeterministicScenario,
  type ConstrainedSearchInput,
  type DeterministicScenarioInput,
} from './src/engine/optimizer.ts';
import {
  runGreenCareSimulation,
  runPolicySimulation,
  runSupplyGuardSimulation,
  SimulationValidationError,
} from './src/engine/simulators.ts';
import type {
  AnalyticsFilter,
  DataQualityAudit,
  GreenCareInput,
  PandemicPhase,
  PolicySimulationInput,
  SupplyGuardInput,
  ToolExecutionTrace,
} from './src/engine/types.ts';

const PORT = Number(process.env.PORT || 3000);
const PRIMARY_MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.1-flash-lite';

// Load bundled 5-CSV dataset into atomic versioned DatasetStore
const { dataset: defaultDataset, audit: defaultAudit } = loadDataset();
const datasetStore = new DatasetStore(defaultDataset);
let currentAudit: DataQualityAudit = defaultAudit;

// Pre-warm predictive suite on startup (cached per dataset instance via WeakMap)
buildPredictiveSuite(datasetStore.getActive());

function getActiveDataset() {
  return datasetStore.getActive();
}

function getActivePredictive() {
  return buildPredictiveSuite(datasetStore.getActive());
}

const VALID_PHASES = new Set<PandemicPhase>([
  'Pre-Pandemic',
  'Acute Pandemic',
  'Recovery',
  'Post-Pandemic',
]);

function sanitizeAnalyticsFilter(body: unknown): AnalyticsFilter {
  const dataset = getActiveDataset();
  if (!body || typeof body !== 'object') return {};
  const b = body as Record<string, unknown>;
  const filter: AnalyticsFilter = {};

  if (Array.isArray(b.countryIds)) {
    const ids = b.countryIds
      .map(Number)
      .filter((n) => Number.isInteger(n) && dataset.countryById.has(n));
    if (ids.length > 0) filter.countryIds = ids;
  }
  if (Array.isArray(b.whoRegions)) {
    const vals = b.whoRegions.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    if (vals.length > 0) filter.whoRegions = vals;
  }
  if (Array.isArray(b.incomeGroups)) {
    const vals = b.incomeGroups.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    if (vals.length > 0) filter.incomeGroups = vals;
  }
  if (Array.isArray(b.healthcareModels)) {
    const vals = b.healthcareModels.filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0,
    );
    if (vals.length > 0) filter.healthcareModels = vals;
  }
  if (Array.isArray(b.areaTypes)) {
    const vals = b.areaTypes.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    if (vals.length > 0) filter.areaTypes = vals;
  }
  if (typeof b.oecdOnly === 'boolean') filter.oecdOnly = b.oecdOnly;
  if (typeof b.euOnly === 'boolean') filter.euOnly = b.euOnly;
  if (Array.isArray(b.pandemicPhases)) {
    const phases = b.pandemicPhases.filter(
      (p): p is PandemicPhase => typeof p === 'string' && VALID_PHASES.has(p as PandemicPhase),
    );
    if (phases.length > 0) filter.pandemicPhases = phases;
  }
  if (typeof b.startDateId === 'number' && Number.isInteger(b.startDateId) && b.startDateId >= 1) {
    filter.startDateId = b.startDateId;
  }
  if (typeof b.endDateId === 'number' && Number.isInteger(b.endDateId) && b.endDateId >= 1) {
    filter.endDateId = b.endDateId;
  }
  if (b.aggregationMode === 'unweighted' || b.aggregationMode === 'population_weighted') {
    filter.aggregationMode = b.aggregationMode;
  }
  return filter;
}

const stageUploadSchema = z.object({
  files: z
    .array(
      z.object({
        fileName: z.string().min(1).max(200),
        csvText: z.string().min(1).max(12_000_000),
        tableHint: z
          .enum(['country', 'date', 'health_system', 'health_performance', 'workforce'])
          .optional(),
      }),
    )
    .min(1)
    .max(10),
});

const commitUploadSchema = z.object({
  label: z.string().trim().max(120).optional(),
});

const resilienceRequestSchema = z.object({
  filter: z.record(z.string(), z.unknown()).optional(),
  weights: z
    .object({
      urgentCare: z.number().min(0).max(100),
      electiveBacklog: z.number().min(0).max(100),
      criticalCare: z.number().min(0).max(100),
      workforceStability: z.number().min(0).max(100),
    })
    .partial()
    .optional(),
});

// ---------- Gemini Function Declarations for Tool-Grounded AI Analyst ----------
const advisorTools: FunctionDeclaration[] = [
  {
    name: 'get_evidence_registry',
    description:
      'Retrieve the verified Phase 2 Evidence Registry and domain summaries across Capacity & Critical Care, Elective Backlog, UK vs EU Health Spending (simple and population-weighted), Workforce & Burnout, Health Outcomes (CVD, Diabetes, Cancer by income), and 4-phase Pandemic Impact.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: {
          type: Type.STRING,
          description: 'Optional 3-letter country ISO3 code (e.g. GBR, DEU, USA, IND) or omit for global scope.',
        },
        whoRegion: {
          type: Type.STRING,
          description: 'Optional WHO region name.',
        },
        incomeGroup: {
          type: Type.STRING,
          description: 'Optional World Bank income group.',
        },
      },
    },
  },
  {
    name: 'get_pandemic_shock_metrics',
    description:
      'Compute real pandemic shock metrics from the active dataset: ICU occupancy Pre vs Acute (pp and relative %), ED 4-hour trough, respiratory peak, and excess mortality.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: { type: Type.STRING, description: 'Optional 3-letter country ISO3 code.' },
        incomeGroup: { type: Type.STRING, description: 'Optional World Bank income group.' },
        whoRegion: { type: Type.STRING, description: 'Optional WHO region name.' },
      },
    },
  },
  {
    name: 'get_elective_backlog_analysis',
    description:
      'Compute real elective surgery wait-time shifts (2019 vs 2021 vs 2024), countries increased/decreased counts, UK vs EU annual comparison, and Nordic+Germany post-2021 trajectories.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: { type: Type.STRING, description: 'Optional 3-letter country ISO3 code.' },
        topN: { type: Type.NUMBER, description: 'Number of countries to return (default 10, max 32).' },
      },
    },
  },
  {
    name: 'get_workforce_statistics',
    description:
      'Compute real workforce statistics across annual Q4 observations: Pearson r, Spearman rho, p-value between vacancy rate and burnout index, peak burnout year, UK vs EU vacancy, and UK post-2022 burnout vs high-income peers.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: { type: Type.STRING, description: 'Optional 3-letter country ISO3 code.' },
        incomeGroup: { type: Type.STRING, description: 'Optional income group filter.' },
      },
    },
  },
  {
    name: 'get_efficiency_benchmark',
    description:
      'Compute Input-Oriented Variable Returns to Scale (VRS/BCC) DEA efficiency scores solved via Linear Programming Simplex.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        incomeGroup: { type: Type.STRING, description: 'Optional income group peer filter.' },
        iso3: { type: Type.STRING, description: 'Optional country ISO3 code to highlight.' },
      },
    },
  },
  {
    name: 'get_predictive_forecast',
    description:
      'Retrieve chronologically validated (zero-leakage) ML model registry, held-out metrics vs baselines (ICU, ED 4hr, Elective Wait, Annual Workforce Vacancy, Annual Workforce Burnout Risk), and forward forecasts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        modelFocus: {
          type: Type.STRING,
          description: 'One of: all, icu, ed_4hr, elective_wait, workforce_vacancy, workforce_risk, registry.',
        },
        iso3: {
          type: Type.STRING,
          description: 'Optional 3-letter country ISO3 for country-scoped forecast.',
        },
      },
    },
  },
  {
    name: 'run_policy_simulation',
    description:
      'Execute FutureSim policy simulation combining Little Law bed-capacity accounting and trained Ridge Regression sensitivities across 4 separated layers.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: { type: Type.STRING, description: '3-letter country ISO3 code or ALL.' },
        spendChangePct: { type: Type.NUMBER, description: 'Health spend change % (-30 to +50).' },
        doctorsChangePct: { type: Type.NUMBER, description: 'Doctors change % (-30 to +50).' },
        nursesChangePct: { type: Type.NUMBER, description: 'Nurses change % (-30 to +50).' },
        bedsChangePct: { type: Type.NUMBER, description: 'Beds change % (-30 to +50).' },
        demandChangePct: { type: Type.NUMBER, description: 'Elective demand change % (-30 to +50).' },
        losChangePct: { type: Type.NUMBER, description: 'Avg LOS change % (-30 to +30).' },
        icuDemandChangePct: { type: Type.NUMBER, description: 'ICU demand change % (-30 to +50).' },
      },
      required: ['iso3'],
    },
  },
  {
    name: 'get_country_and_region_profile',
    description:
      'Retrieve exact computed country-level and optional sub-national regional metrics for a specific country ISO3.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: { type: Type.STRING, description: 'Required 3-letter country ISO3 code.' },
        includeRegions: { type: Type.BOOLEAN, description: 'Include regional breakdown.' },
      },
      required: ['iso3'],
    },
  },
  {
    name: 'get_data_quality_and_gaps',
    description:
      'Retrieve live star-schema data quality audit, active dataset version, and explicit dataset gaps (no inventory, procurement, electricity, water, waste, or patient EHR data).',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_resilience_score',
    description:
      'Retrieve the MEDPULSE Healthcare Resilience Score (explicitly an analytical indicator, NOT an official WHO/international index) with 4 orthogonal pillars, normalization bounds, longitudinal phase trajectory, and optional country highlight.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        iso3: { type: Type.STRING, description: 'Optional 3-letter country ISO3 to highlight.' },
        incomeGroup: { type: Type.STRING, description: 'Optional World Bank income group filter.' },
      },
    },
  },
];

function executeAdvisorTool(
  name: string,
  args: Record<string, unknown>,
): { payload: Record<string, unknown>; summary: Record<string, unknown> } {
  const dataset = getActiveDataset();
  const predictiveBundle = getActivePredictive();

  const buildFilter = (a: Record<string, unknown>): AnalyticsFilter => {
    const f: AnalyticsFilter = { aggregationMode: 'population_weighted' };
    if (typeof a.iso3 === 'string' && a.iso3.trim() && a.iso3.toUpperCase() !== 'ALL') {
      const c = dataset.countryByIso3.get(a.iso3.toUpperCase().trim());
      if (c) f.countryIds = [c.country_id];
    }
    if (typeof a.incomeGroup === 'string' && a.incomeGroup.trim()) {
      f.incomeGroups = [a.incomeGroup.trim()];
    }
    if (typeof a.whoRegion === 'string' && a.whoRegion.trim()) {
      f.whoRegions = [a.whoRegion.trim()];
    }
    return f;
  };

  if (name === 'get_evidence_registry') {
    const ev = buildEvidenceIntelligence(dataset, buildFilter(args));
    return {
      payload: {
        scope: ev.appliedScopeSummary,
        latestQuarter: ev.latestObservationQuarter,
        evidenceRegistry: ev.evidenceRegistry,
        elective2019To2021: ev.electiveBacklog.year2019Vs2021Summary,
        ukVsEuSpendingLatest: ev.spending.ukVsEuAnnual[ev.spending.ukVsEuAnnual.length - 1],
        cancerHighVsLowRatio: ev.healthOutcomes.cancerHighVsLowRatio,
        cancerCaveat: ev.healthOutcomes.cancerIncidenceCaveat,
        disclosure: ev.disclosure,
      },
      summary: {
        findingsCount: ev.evidenceRegistry.length,
        scope: ev.appliedScopeSummary,
      },
    };
  }

  if (name === 'get_pandemic_shock_metrics') {
    const res = runAnalytics(dataset, buildFilter(args));
    const ps = res.pandemicShock;
    const payload = {
      scopeCountries: res.kpis.countriesIncluded,
      scopeRegions: res.kpis.regionsIncluded,
      aggregationMethod: res.kpis.aggregationMethod,
      icuPreMeanPct: ps.icuPreMean,
      icuAcuteMeanPct: ps.icuAcuteMean,
      icuPostMeanPct: ps.icuPostMean,
      icuChangePp: ps.icuChangePp,
      icuRelativeChangePct: ps.icuRelativeChangePct,
      edPreMeanPct: ps.edPreMean,
      edAcuteMeanPct: ps.edAcuteMean,
      edPostMeanPct: ps.edPostMean,
      edTroughQuarter: ps.edTroughQuarter,
      edTroughValuePct: ps.edTroughValue,
      respiratoryPeakQuarter: ps.respiratoryPeakQuarter,
      respiratoryPeakValuePct: ps.respiratoryPeakValue,
      excessMortalityAcuteMeanPer100k: ps.excessMortalityAcuteMean,
      top5IcuShockCountries: ps.countryIcuShockRanking.slice(0, 5),
      caveats: ps.caveats,
    };
    return {
      payload,
      summary: {
        scopeCountries: payload.scopeCountries,
        icuPreToAcute: `${ps.icuPreMean}% -> ${ps.icuAcuteMean}% (+${ps.icuChangePp} pp)`,
        edTrough: `${ps.edTroughValue}% in ${ps.edTroughQuarter}`,
      },
    };
  }

  if (name === 'get_elective_backlog_analysis') {
    const res = runAnalytics(dataset, buildFilter(args));
    const ev = buildEvidenceIntelligence(dataset, buildFilter(args));
    const eb = res.electiveBacklog;
    const topN = Math.max(1, Math.min(32, Number(args.topN) || 10));
    const payload = {
      definition: eb.definitionSummary,
      summary2019To2021: ev.electiveBacklog.year2019Vs2021Summary,
      classCounts: eb.classCounts,
      topWaitShifts2019To2021: eb.countryWaitShifts.slice(0, topN),
      ukVsEuAnnual: ev.electiveBacklog.ukVsEuAnnual,
      nordicGermanyPost2021Sample: ev.electiveBacklog.nordicGermanyPost2021Quarterly.slice(-4),
    };
    return {
      payload,
      summary: {
        countriesEvaluated: eb.countryWaitShifts.length,
        increased2019To2021: ev.electiveBacklog.year2019Vs2021Summary.countriesIncreased,
        decreased2019To2021: ev.electiveBacklog.year2019Vs2021Summary.countriesDecreased,
      },
    };
  }

  if (name === 'get_workforce_statistics') {
    const res = runAnalytics(dataset, buildFilter(args));
    const wf = res.workforce;
    const payload = {
      sampleSizeRegionYearPairs: wf.sampleSize,
      pearsonR: wf.pearsonR,
      spearmanRho: wf.spearmanRho,
      pValue: wf.pValueDisplay,
      peakBurnoutYear: wf.peakBurnoutYear,
      peakBurnoutValue: wf.peakBurnoutValue,
      annualTrend: wf.annualTrend,
      ukVsEuAnnual: wf.ukVsEuAnnual,
      ukPost2022BurnoutChange: wf.ukPost2022BurnoutChange,
      highIncomePost2022BurnoutChange: wf.highIncomePost2022BurnoutChange,
      topHighRiskRegions2024: wf.highRiskRegionsLatest.slice(0, 6).map((r) => ({
        system_code: r.system_code,
        country: r.country_name,
        vacancy_pct: r.vacancy_rate_pct,
        burnout: r.burnout_index,
      })),
      caveat: wf.correlationCaveat,
    };
    return {
      payload,
      summary: {
        sampleSize: wf.sampleSize,
        pearsonR: wf.pearsonR,
        spearmanRho: wf.spearmanRho,
        peakBurnout: `${wf.peakBurnoutValue} in ${wf.peakBurnoutYear}`,
      },
    };
  }

  if (name === 'get_efficiency_benchmark') {
    const filter: AnalyticsFilter = { aggregationMode: 'population_weighted' };
    if (typeof args.incomeGroup === 'string' && args.incomeGroup.trim()) {
      filter.incomeGroups = [args.incomeGroup.trim()];
    }
    const res = runAnalytics(dataset, filter);
    const eff = res.efficiency;
    const highlightIso = typeof args.iso3 === 'string' ? args.iso3.toUpperCase().trim() : '';
    const highlighted = highlightIso ? eff.items.find((i) => i.iso3 === highlightIso) : undefined;
    return {
      payload: {
        methodology: eff.methodology,
        inputsUsed: eff.inputsUsed,
        outputsUsed: eff.outputsUsed,
        excludedMetricsNote: eff.excludedMetricsNote,
        frontierCountries: eff.frontierCountries,
        top8Countries: eff.items.slice(0, 8),
        highlightedCountry: highlighted ?? null,
      },
      summary: {
        countriesBenchmarked: eff.items.length,
        frontierCount: eff.frontierCountries.length,
      },
    };
  }

  if (name === 'get_predictive_forecast') {
    const p = predictiveBundle.payload;
    const focus = String(args.modelFocus ?? 'all').toLowerCase();
    const iso3 = typeof args.iso3 === 'string' ? args.iso3.toUpperCase().trim() : undefined;
    const payload: Record<string, unknown> = {
      validationProtocol: p.validationProtocol,
      modelRegistry: p.modelRegistry,
    };
    if (focus === 'all' || focus === 'icu') {
      payload.icuModel = {
        metrics: p.icuModel.metrics,
        forecast: iso3
          ? getScopedForecast(dataset, predictiveBundle, { target: 'icu_occupancy_pct', iso3 }).points.slice(-6)
          : p.icuModel.series.filter((s) => s.split === 'forecast'),
      };
    }
    if (focus === 'all' || focus === 'ed_4hr') {
      payload.ed4hrModel = {
        metrics: p.ed4hrModel.metrics,
        forecast: p.ed4hrModel.series.filter((s) => s.split === 'forecast'),
      };
    }
    if (focus === 'all' || focus === 'elective_wait') {
      payload.electiveWaitModel = {
        metrics: p.electiveWaitModel.metrics,
        forecast: p.electiveWaitModel.series.filter((s) => s.split === 'forecast'),
      };
    }
    if (focus === 'all' || focus === 'workforce_vacancy') {
      payload.workforceVacancyModel = {
        metrics: p.workforceVacancyModel.metrics,
        forecast: p.workforceVacancyModel.series.filter((s) => s.split === 'forecast'),
      };
    }
    if (focus === 'all' || focus === 'workforce_risk') {
      payload.workforceClassifier = {
        metrics: p.workforceClassifier.metrics,
        topPredicted2024: p.workforceClassifier.topPredictedRiskRegions.slice(0, 5),
      };
    }
    return {
      payload,
      summary: {
        modelsRegistered: p.modelRegistry.length,
        icuTestMae: p.icuModel.metrics.testMae,
        edTestMae: p.ed4hrModel.metrics.testMae,
        waitTestMae: p.electiveWaitModel.metrics.testMae,
      },
    };
  }

  if (name === 'run_policy_simulation') {
    try {
      const sim = runPolicySimulation(dataset, predictiveBundle.icuRidge, predictiveBundle.waitRidge, {
        iso3: typeof args.iso3 === 'string' ? args.iso3 : 'ALL',
        spendChangePct: Number(args.spendChangePct ?? 0),
        doctorsChangePct: Number(args.doctorsChangePct ?? 0),
        nursesChangePct: Number(args.nursesChangePct ?? 0),
        bedsChangePct: Number(args.bedsChangePct ?? 0),
        demandChangePct: Number(args.demandChangePct ?? 0),
        losChangePct: Number(args.losChangePct ?? 0),
        icuDemandChangePct: Number(args.icuDemandChangePct ?? 0),
      });
      return {
        payload: sim as unknown as Record<string, unknown>,
        summary: {
          scope: sim.scopeLabel,
          projectedIcuPct: `${sim.baseline.icuOccupancyPct}% -> ${sim.modelBasedProjections.projectedIcuOccupancyPct}%`,
          projectedWaitWeeks: `${sim.baseline.electiveWaitWeeks}w -> ${sim.modelBasedProjections.projectedElectiveWaitWeeks}w`,
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Simulation error';
      return { payload: { error: msg }, summary: { error: msg } };
    }
  }

  if (name === 'get_country_and_region_profile') {
    const iso = typeof args.iso3 === 'string' ? args.iso3.toUpperCase().trim() : '';
    const c = dataset.countryByIso3.get(iso);
    if (!c) {
      return {
        payload: { error: `Country ISO3 "${iso}" not found in active dataset.` },
        summary: { error: `Unknown ISO3: ${iso}` },
      };
    }
    const res = runAnalytics(dataset, {
      countryIds: [c.country_id],
      aggregationMode: 'population_weighted',
    });
    const snap = res.countries[0];
    return {
      payload: {
        country: snap,
        aggregationMethod: res.kpis.aggregationMethod,
        regionsCount: res.regions.length,
        regions: args.includeRegions ? res.regions.slice(0, 12) : undefined,
        disclosure: SYNTHETIC_SOURCE_BANNER,
      },
      summary: {
        country: `${c.country_name} (${c.iso3})`,
        icuPct: snap?.icu_occupancy_pct,
        waitWeeks: snap?.elective_wait_weeks,
      },
    };
  }

  if (name === 'get_data_quality_and_gaps') {
    return {
      payload: {
        activeVersion: datasetStore.getVersionInfo().current,
        syntheticDisclosure: SYNTHETIC_SOURCE_BANNER,
        tables: currentAudit.tables,
        foreignKeys: currentAudit.foreignKeys,
        methodologicalCaveats: currentAudit.methodologicalCaveats,
        dataGaps: EXPLICIT_DATA_LIMITATIONS,
      },
      summary: {
        version: datasetStore.getVersionInfo().current.version,
        tablesVerified: currentAudit.tables.length,
        fkOrphansTotal: currentAudit.foreignKeys.reduce((acc, f) => acc + f.orphanCount, 0),
      },
    };
  }

  if (name === 'get_resilience_score') {
    const filter: AnalyticsFilter = { aggregationMode: 'population_weighted' };
    if (typeof args.incomeGroup === 'string' && args.incomeGroup.trim()) {
      filter.incomeGroups = [args.incomeGroup.trim()];
    }
    const res = computeResilienceScores(dataset, filter);
    const highlightIso = typeof args.iso3 === 'string' ? args.iso3.toUpperCase().trim() : '';
    const highlighted = highlightIso ? res.countries.find((c) => c.iso3 === highlightIso) : undefined;
    return {
      payload: {
        indicatorLabel: res.indicatorLabel,
        methodologyNote: res.methodologyNote,
        excludedMetricsRationale: res.excludedMetricsRationale,
        appliedWeightsPct: res.appliedWeightsPct,
        phaseGlobalSummary: res.phaseGlobalSummary,
        top5Countries: res.countries.slice(0, 5),
        bottom5Countries: res.countries.slice(-5),
        highlightedCountry: highlighted ?? null,
      },
      summary: {
        countriesScored: res.countries.length,
        topCountry: res.countries[0] ? `${res.countries[0].country_name} (${res.countries[0].overallScore})` : 'N/A',
      },
    };
  }

  return { payload: { error: `Unknown tool: ${name}` }, summary: { error: 'Unknown tool' } };
}

const SYSTEM_INSTRUCTION = `You are the MEDPULSE AI Healthcare Advisor, a strictly evidence-grounded healthcare systems analyst operating over a synthetic 32-country, 212-region dataset (2018 Q1–2024 Q4).

MANDATORY EVIDENCE RULES:
1. NEVER invent, estimate from memory, or guess statistics. Always invoke the backend analytical tools before answering.
2. Identify the exact evidence (metric, unit, time period, aggregation method, sample size) behind every numerical claim.
3. If the dataset does not support an answer (e.g., medicine inventory, supplier stockouts, energy, water, clinical waste, emissions, or patient-level clinical data), explicitly state that the dataset does not contain those measurements and point to SupplyGuard or GreenCare assumption-based scenario tools. Never present an assumption-based estimate as a verified real-world saving.
4. Distinguish statistical association from causation, observed measurements from forecasts, and scenario assumptions from real-world outcomes.
5. NEVER provide patient-specific clinical diagnosis, triage, or medical treatment advice.
6. NEVER fabricate external citations or journal references.
7. ALWAYS include the synthetic dataset disclosure ("Source: Hackathon synthetic health-system scenario dataset. Operational performance, workforce and expenditure values are simulated.").
8. When recommending actions, format clearly with:
   - **Problem Identified**
   - **Verified Evidence** (with exact tool-computed figures, periods, units, and sample sizes)
   - **Proposed Intervention & Expected Modeled Effect** (distinguishing deterministic math vs model projections vs assumptions)
   - **Resource Requirements, Risks & Trade-Offs**
   - **Confidence, Methodological Limitations & Next Action**`;

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return '';
  let s = String(val);
  if (typeof val === 'string' && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  const protectedDataWritePaths = new Set([
    '/api/data/stage',
    '/api/data/commit',
    '/api/data/clear-staging',
    '/api/data/reset',
  ]);
  app.use((req, res, next) => {
    if (process.env.NODE_ENV === 'production' && protectedDataWritePaths.has(req.path)) {
      res.status(403).json({
        error: 'Dataset mutation is disabled in production until authenticated administrative access is configured.',
      });
      return;
    }
    next();
  });
  const jsonStandard = express.json({ limit: '1mb' });
  const jsonUpload = express.json({ limit: '15mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/data/stage') {
      jsonUpload(req, res, next);
      return;
    }
    jsonStandard(req, res, next);
  });

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const advisorHits = new Map<string, number[]>();
  const checkAdvisorRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const recent = (advisorHits.get(ip) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 20) {
      advisorHits.set(ip, recent);
      return false;
    }
    recent.push(now);
    advisorHits.set(ip, recent);
    return true;
  };

  // ---------------- HEALTH & BOOTSTRAP ----------------
  app.get('/api/health', (_req, res) => {
    const ds = getActiveDataset();
    res.json({
      status: 'ok',
      datasetLoaded: true,
      datasetVersion: datasetStore.getVersionInfo().current,
      countries: ds.countries.length,
      regions: ds.systems.length,
      performanceRows: ds.performance.length,
      workforceRows: ds.workforce.length,
    });
  });

  app.get('/api/bootstrap', (_req, res) => {
    const ds = getActiveDataset();
    const areaTypes = Array.from(new Set(ds.systems.map((s) => s.area_type))).sort();
    res.json({
      disclosure: SYNTHETIC_SOURCE_BANNER,
      fullDisclosure: SYNTHETIC_DISCLOSURE,
      countries: ds.countries,
      dates: ds.dates,
      systems: ds.systems,
      areaTypes,
      systemsCount: ds.systems.length,
      datasetVersion: datasetStore.getVersionInfo().current,
      audit: currentAudit,
    });
  });

  // ---------------- PHASE 1: DATA MANAGEMENT & DICTIONARY ----------------
  app.get('/api/dictionary', (_req, res) => {
    res.json({
      disclosure: SYNTHETIC_SOURCE_BANNER,
      tables: TABLE_DOCS,
      metrics: METRIC_DEFINITIONS,
      limitations: EXPLICIT_DATA_LIMITATIONS,
    });
  });

  app.get('/api/data/status', (_req, res) => {
    res.json({
      versionInfo: datasetStore.getVersionInfo(),
      staging: datasetStore.getStagingValidation(),
      disclosure: SYNTHETIC_SOURCE_BANNER,
      writesDisabledInProduction: true,
    });
  });

  app.post('/api/data/stage', (req, res) => {
    const parsed = stageUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid CSV upload payload. Provide between 1 and 10 non-empty CSV files.',
      });
      return;
    }
    try {
      const result = datasetStore.stageFiles(
        parsed.data.files.map((f) => ({
          fileName: f.fileName,
          csvText: f.csvText,
          tableHint: f.tableHint as TableKey | undefined,
        })),
      );
      res.json(result);
    } catch {
      res.status(400).json({ error: 'CSV staging validation failed.' });
    }
  });

  app.post('/api/data/commit', (req, res) => {
    const parsed = commitUploadSchema.safeParse(req.body ?? {});
    const label = parsed.success ? parsed.data.label : undefined;
    const result = datasetStore.commitStaged(label);
    if (!result.activated) {
      res.status(400).json({
        error: 'Cannot activate staged dataset until all 5 tables are staged with zero validation errors. Previous active dataset remains intact.',
        ...result,
      });
      return;
    }
    currentAudit = buildAuditForDataset(datasetStore.getActive(), result.version?.label ?? 'Uploaded CSV');
    buildPredictiveSuite(datasetStore.getActive());
    res.json({
      ...result,
      versionInfo: datasetStore.getVersionInfo(),
    });
  });

  app.post('/api/data/clear-staging', (_req, res) => {
    datasetStore.clearStaging();
    res.json({ cleared: true, staging: datasetStore.getStagingValidation() });
  });

  app.post('/api/data/reset', (_req, res) => {
    const version = datasetStore.resetTo(defaultDataset);
    currentAudit = defaultAudit;
    buildPredictiveSuite(datasetStore.getActive());
    res.json({
      restored: true,
      version,
      versionInfo: datasetStore.getVersionInfo(),
    });
  });

  // ---------------- PHASE 2 & 3: ANALYTICS & EVIDENCE ENGINE ----------------
  app.post('/api/analytics', (req, res) => {
    try {
      const filter = sanitizeAnalyticsFilter(req.body);
      const result = runAnalytics(getActiveDataset(), filter);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Analytics failed.' });
    }
  });

  app.post('/api/evidence', (req, res) => {
    try {
      const filter = sanitizeAnalyticsFilter(req.body);
      const result = buildEvidenceIntelligence(getActiveDataset(), filter);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Evidence engine failed.' });
    }
  });

  app.post('/api/resilience', (req, res) => {
    const parsed = resilienceRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid resilience score filter or weight parameters.' });
      return;
    }
    try {
      const filter = sanitizeAnalyticsFilter(parsed.data.filter ?? req.body);
      const weights = parsed.data.weights as Partial<ResilienceWeights> | undefined;
      const result = computeResilienceScores(getActiveDataset(), filter, weights);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Resilience calculation failed.' });
    }
  });

  // ---------------- PHASE 4: PREDICTIVE INTELLIGENCE ----------------
  app.get('/api/models', (_req, res) => {
    res.json(getActivePredictive().payload);
  });

  app.get('/api/models/forecast', (req, res) => {
    const targetRaw = String(req.query.target ?? 'icu_occupancy_pct');
    const allowedTargets = new Set([
      'icu_occupancy_pct',
      'ed_4hr_pct',
      'elective_wait_weeks',
      'vacancy_rate_pct',
    ]);
    if (!allowedTargets.has(targetRaw)) {
      res.status(400).json({ error: 'Invalid forecast target.' });
      return;
    }
    const iso3 = typeof req.query.iso3 === 'string' ? req.query.iso3 : undefined;
    const systemIdRaw = req.query.systemId !== undefined ? Number(req.query.systemId) : undefined;
    const systemId =
      systemIdRaw !== undefined && Number.isInteger(systemIdRaw) ? systemIdRaw : undefined;
    const series = getScopedForecast(getActiveDataset(), getActivePredictive(), {
      target: targetRaw as 'icu_occupancy_pct' | 'ed_4hr_pct' | 'elective_wait_weeks' | 'vacancy_rate_pct',
      iso3,
      systemId,
    });
    res.json(series);
  });

  // ---------------- PHASE 5: RESOURCE OPTIMIZATION ----------------
  app.post('/api/optimize/scenario', (req, res) => {
    try {
      const result = runDeterministicScenario(
        getActiveDataset(),
        req.body as DeterministicScenarioInput,
      );
      res.json(result);
    } catch (err) {
      if (err instanceof SimulationValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Deterministic optimization scenario failed.' });
    }
  });

  app.post('/api/optimize/search', (req, res) => {
    try {
      const result = runConstrainedOptimization(
        getActiveDataset(),
        req.body as ConstrainedSearchInput,
      );
      res.json(result);
    } catch (err) {
      if (err instanceof SimulationValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Constrained search optimization failed.' });
    }
  });

  // ---------------- PHASE 6 & 7: SIMULATORS ----------------
  app.post('/api/simulate/policy', (req, res) => {
    try {
      const pred = getActivePredictive();
      const result = runPolicySimulation(
        getActiveDataset(),
        pred.icuRidge,
        pred.waitRidge,
        req.body as PolicySimulationInput,
      );
      res.json(result);
    } catch (err) {
      if (err instanceof SimulationValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Policy simulation failed.' });
    }
  });

  app.post('/api/simulate/supply', (req, res) => {
    try {
      const result = runSupplyGuardSimulation(req.body as SupplyGuardInput);
      res.json(result);
    } catch (err) {
      if (err instanceof SimulationValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'SupplyGuard calculation failed.' });
    }
  });

  app.post('/api/simulate/greencare', (req, res) => {
    try {
      const result = runGreenCareSimulation(req.body as GreenCareInput);
      res.json(result);
    } catch (err) {
      if (err instanceof SimulationValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'GreenCare calculation failed.' });
    }
  });

  // ---------------- PHASE 8: REPORTS & EXPORTS ----------------
  app.get('/api/report', (_req, res) => {
    const ds = getActiveDataset();
    const pred = getActivePredictive();
    const globalAnalytics = runAnalytics(ds, { aggregationMode: 'population_weighted' });
    const evidence = buildEvidenceIntelligence(ds, { aggregationMode: 'population_weighted' });
    const resilience = computeResilienceScores(ds, { aggregationMode: 'population_weighted' });
    res.json({
      generatedAt: new Date().toISOString(),
      datasetVersion: datasetStore.getVersionInfo().current,
      disclosure: SYNTHETIC_SOURCE_BANNER,
      fullDisclosure: SYNTHETIC_DISCLOSURE,
      audit: currentAudit,
      kpis: globalAnalytics.kpis,
      evidenceRegistry: evidence.evidenceRegistry,
      phaseComparisons: evidence.pandemicImpact.phaseComparisons,
      quarterlySeries: globalAnalytics.pandemicShock.quarterlySeries,
      resilienceSummary: {
        indicatorLabel: resilience.indicatorLabel,
        methodologyNote: resilience.methodologyNote,
        phaseGlobalSummary: resilience.phaseGlobalSummary,
        top5: resilience.countries.slice(0, 5),
        bottom5: resilience.countries.slice(-5),
      },
      pandemicShock: {
        icuPreMean: globalAnalytics.pandemicShock.icuPreMean,
        icuAcuteMean: globalAnalytics.pandemicShock.icuAcuteMean,
        icuChangePp: globalAnalytics.pandemicShock.icuChangePp,
        icuRelativeChangePct: globalAnalytics.pandemicShock.icuRelativeChangePct,
        edPreMean: globalAnalytics.pandemicShock.edPreMean,
        edTroughQuarter: globalAnalytics.pandemicShock.edTroughQuarter,
        edTroughValue: globalAnalytics.pandemicShock.edTroughValue,
        edPostMean: globalAnalytics.pandemicShock.edPostMean,
        respiratoryPeakQuarter: globalAnalytics.pandemicShock.respiratoryPeakQuarter,
        respiratoryPeakValue: globalAnalytics.pandemicShock.respiratoryPeakValue,
        respiratoryPostMean: globalAnalytics.pandemicShock.respiratoryPostMean,
        excessMortalityAcuteMean: globalAnalytics.pandemicShock.excessMortalityAcuteMean,
        excessMortality2024PartialMean: globalAnalytics.pandemicShock.excessMortality2024PartialMean,
      },
      electiveBacklog: {
        year2019Vs2021Summary: evidence.electiveBacklog.year2019Vs2021Summary,
        classCounts: globalAnalytics.electiveBacklog.classCounts,
        top5WaitJumps: globalAnalytics.electiveBacklog.countryWaitShifts.slice(0, 5),
        ukVsEu2024: globalAnalytics.electiveBacklog.ukVsEuAnnual.find((u) => u.year === 2024),
      },
      spending: evidence.spending,
      outcomes: {
        cancerIncidenceByIncomeGroup: evidence.healthOutcomes.cancerIncidenceByIncomeGroup,
        cancerHighVsLowRatio: evidence.healthOutcomes.cancerHighVsLowRatio,
        cancerCaveat: evidence.healthOutcomes.cancerIncidenceCaveat,
      },
      workforce: {
        sampleSize: globalAnalytics.workforce.sampleSize,
        pearsonR: globalAnalytics.workforce.pearsonR,
        spearmanRho: globalAnalytics.workforce.spearmanRho,
        pValueDisplay: globalAnalytics.workforce.pValueDisplay,
        peakBurnoutYear: globalAnalytics.workforce.peakBurnoutYear,
        peakBurnoutValue: globalAnalytics.workforce.peakBurnoutValue,
        ukPost2022BurnoutChange: globalAnalytics.workforce.ukPost2022BurnoutChange,
        highIncomePost2022BurnoutChange: globalAnalytics.workforce.highIncomePost2022BurnoutChange,
      },
      efficiency: {
        methodology: globalAnalytics.efficiency.methodology,
        frontierCountries: globalAnalytics.efficiency.frontierCountries,
        top5: globalAnalytics.efficiency.items.slice(0, 5),
      },
      predictiveSummary: {
        icuModel: pred.payload.icuModel.metrics,
        ed4hrModel: pred.payload.ed4hrModel.metrics,
        electiveWaitModel: pred.payload.electiveWaitModel.metrics,
        workforceVacancyModel: pred.payload.workforceVacancyModel.metrics,
        workforceClassifier: pred.payload.workforceClassifier.metrics,
        modelRegistry: pred.payload.modelRegistry,
      },
    });
  });

  app.get('/api/export/countries.csv', (_req, res) => {
    const globalAnalytics = runAnalytics(getActiveDataset(), {
      aggregationMode: 'population_weighted',
    });
    const header = [
      'iso3',
      'country_name',
      'who_region',
      'income_group',
      'healthcare_model',
      'icu_occupancy_pct',
      'ed_4hr_pct',
      'elective_wait_weeks',
      'wait_change_2019_2021_pct',
      'recovery_class',
      'vacancy_rate_pct',
      'burnout_index',
      'health_spend_per_capita_usd',
      'vrs_dea_efficiency_score',
      'data_source_disclosure',
    ];
    const lines = [
      header.join(','),
      ...globalAnalytics.countries.map((c) =>
        [
          c.iso3,
          c.country_name,
          c.who_region,
          c.income_group,
          c.healthcare_model,
          c.icu_occupancy_pct,
          c.ed_4hr_pct,
          c.elective_wait_weeks,
          c.wait_change_2019_to_2021_pct,
          c.recovery_class,
          c.vacancy_rate_pct,
          c.burnout_index,
          c.health_spend_per_capita_usd,
          c.efficiency_score,
          SYNTHETIC_SOURCE_BANNER,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medpulse_country_benchmarks_synthetic.csv"');
    res.send(lines.join('\n'));
  });

  app.get('/api/export/evidence.csv', (_req, res) => {
    const ev = buildEvidenceIntelligence(getActiveDataset(), {
      aggregationMode: 'population_weighted',
    });
    const header = [
      'id',
      'domain',
      'title',
      'numeric_result',
      'unit',
      'time_period',
      'sample_size',
      'calculation_method',
      'source_table',
      'limitations',
      'disclosure',
    ];
    const lines = [
      header.join(','),
      ...ev.evidenceRegistry.map((f) =>
        [
          f.id,
          f.domain,
          f.title,
          f.numericResult,
          f.unit,
          f.timePeriod,
          f.sampleSize,
          f.calculationMethod,
          f.sourceTable,
          f.limitations,
          f.disclosure,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medpulse_evidence_registry.csv"');
    res.send(lines.join('\n'));
  });

  app.get('/api/export/model-evaluation.json', (_req, res) => {
    const pred = getActivePredictive().payload;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medpulse_model_evaluation_report.json"');
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          disclosure: SYNTHETIC_SOURCE_BANNER,
          validationProtocol: pred.validationProtocol,
          modelRegistry: pred.modelRegistry,
          models: {
            icuModel: { ...pred.icuModel, series: undefined },
            ed4hrModel: { ...pred.ed4hrModel, series: undefined },
            electiveWaitModel: { ...pred.electiveWaitModel, series: undefined },
            workforceVacancyModel: { ...pred.workforceVacancyModel, series: undefined },
            workforceClassifier: pred.workforceClassifier,
          },
        },
        null,
        2,
      ),
    );
  });

  app.get('/api/export/methodology-dictionary.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medpulse_methodology_data_dictionary.json"');
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          disclosure: SYNTHETIC_SOURCE_BANNER,
          tables: TABLE_DOCS,
          metrics: METRIC_DEFINITIONS,
          limitations: EXPLICIT_DATA_LIMITATIONS,
          audit: currentAudit,
        },
        null,
        2,
      ),
    );
  });

  // ---------------- PHASE 7: EVIDENCE-GROUNDED GEMINI ADVISOR ----------------
  app.post('/api/advisor/query', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAdvisorRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Rate limit exceeded for AI Advisor queries. Please wait a minute and try again.',
      });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const scenarioContext =
      typeof req.body?.scenarioContext === 'string'
        ? req.body.scenarioContext.trim().slice(0, 3000)
        : '';
    if (!question || question.length > 2000) {
      res.status(400).json({ error: 'Please provide an analytical question between 1 and 2,000 characters.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in AI Studio Secrets to activate the evidence-grounded AI Healthcare Advisor.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 30_000 },
      });

      let activeModelUsed = PRIMARY_MODEL_NAME;
      const callWithRetry = async (contentsArg: Content[], forceToolCall: boolean) => {
        const attempts: Array<{ model: string; delayMs: number }> = [
          { model: PRIMARY_MODEL_NAME, delayMs: 650 },
          { model: PRIMARY_MODEL_NAME, delayMs: 1100 },
          { model: FALLBACK_MODEL_NAME, delayMs: 0 },
        ];
        let lastErr: unknown = null;
        for (let i = 0; i < attempts.length; i++) {
          const { model, delayMs } = attempts[i];
          try {
            const resp = await ai.models.generateContent({
              model,
              contents: contentsArg,
              config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                maxOutputTokens: 1500,
                temperature: 0.2,
                tools: [{ functionDeclarations: advisorTools }],
                toolConfig: forceToolCall
                  ? { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } }
                  : { functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO } },
              },
            });
            activeModelUsed = model;
            return resp;
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : '';
            const isTransient =
              msg.includes('503') ||
              msg.includes('UNAVAILABLE') ||
              msg.includes('429') ||
              msg.includes('RESOURCE_EXHAUSTED');
            if (!isTransient || i === attempts.length - 1) throw err;
            if (delayMs > 0) {
              await new Promise((resolve) => setTimeout(resolve, delayMs));
            }
          }
        }
        throw lastErr;
      };

      const toolsExecuted: ToolExecutionTrace[] = [];
      const userPrompt = scenarioContext
        ? `${question}\n\n[Active User Scenario Context — note: user-entered assumptions must never be presented as observed dataset facts]:\n${scenarioContext}`
        : question;
      const contents: Content[] = [{ role: 'user', parts: [{ text: userPrompt }] }];

      let finalAnswer = '';
      const maxRounds = 4;

      for (let round = 0; round < maxRounds; round++) {
        const response = await callWithRetry(contents, round === 0);
        const candidateContent = response.candidates?.[0]?.content;
        const functionCalls = response.functionCalls;

        if (functionCalls && functionCalls.length > 0 && candidateContent) {
          contents.push(candidateContent);
          const responseParts = functionCalls.map((fc) => {
            const toolName = fc.name ?? 'unknown';
            const toolArgs = (fc.args ?? {}) as Record<string, unknown>;
            const { payload, summary } = executeAdvisorTool(toolName, toolArgs);
            toolsExecuted.push({ toolName, args: toolArgs, resultSummary: summary });
            return {
              functionResponse: {
                id: fc.id,
                name: toolName,
                response: { result: payload },
              },
            };
          });
          contents.push({ role: 'user', parts: responseParts });
          continue;
        }

        finalAnswer = response.text ?? '';
        break;
      }

      if (!finalAnswer) {
        res.status(502).json({
          error: 'The AI Advisor could not complete synthesis after executing analytical tools. Please try again.',
        });
        return;
      }

      res.json({
        answer: finalAnswer,
        toolsExecuted,
        modelUsed: activeModelUsed,
        disclosure: SYNTHETIC_SOURCE_BANNER,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unknown error';
      console.error('[MedPulse Advisor Error]', rawMsg);
      const isOverloaded = rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE');
      const isRateLimited = rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED');
      res.status(isOverloaded ? 503 : isRateLimited ? 429 : 502).json({
        error: isOverloaded
          ? 'The Gemini model is temporarily experiencing high demand. Please retry in a few seconds.'
          : isRateLimited
          ? 'Gemini API quota or rate limit reached. Please wait briefly and try again.'
          : 'AI Advisor could not complete the request due to an upstream service error.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

const app = await createApp();
export default app;

if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedPulse AI server listening on http://0.0.0.0:${PORT}`);
  });
}
