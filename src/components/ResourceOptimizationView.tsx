import { useEffect, useState } from 'react';
import { BookmarkPlus, Download, Play, RotateCcw } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsPayload, CountryRow } from '../engine/types';
import type {
  ConstrainedSearchInput,
  ConstrainedSearchResult,
  DeterministicScenarioInput,
  DeterministicScenarioResult,
  ScenarioCategory,
} from '../engine/optimizer';
import { api } from '../lib/api';
import { downloadJsonFile, saveScenarioItem } from '../lib/scenarioStore';
import { EChartBox } from './EChartBox';

interface ResourceOptimizationViewProps {
  countries: CountryRow[];
  analytics: AnalyticsPayload | null;
  onScenarioSaved: () => void;
}

const DEFAULT_SCENARIO: DeterministicScenarioInput = {
  scenarioName: 'Combined Capacity & Theater Relief',
  category: 'combined',
  iso3: 'GBR',
  doctorChangePct: 5,
  nurseChangePct: 10,
  vacancyReductionPp: 3,
  internationalRecruitPct: 12,
  burnoutConstraintMax: 75,
  physicalBedsChangePct: 8,
  icuCapacityChangePct: 10,
  staffedBedRatioPct: 75,
  expectedDemandChangePct: 4,
  losChangePct: -6,
  targetIcuUtilizationPct: 82,
  baselineWeeklyProcedures: 1200,
  additionalOperatingSessionsPerWeek: 35,
  proceduresPerSession: 5,
  weeklyDemandInflow: 1250,
  cancellationRatePct: 8,
  backlogHorizonWeeks: 26,
  annualCostPerDoctorUsd: 160000,
  annualCostPerNurseUsd: 75000,
  annualCostPerBedUsd: 120000,
  costPerExtraSessionUsd: 6500,
};

const DEFAULT_SEARCH: ConstrainedSearchInput = {
  iso3: 'GBR',
  maxAnnualBudgetUsd: 180_000_000,
  maxStaffingIncreasePct: 15,
  maxPhysicalBedsIncreasePct: 12,
  maxExtraSessionsPerWeek: 40,
  expectedDemandChangePct: 4,
  targetIcuCeilingPct: 84,
  minWeeklyBacklogClearanceCases: 40,
  staffedBedRatioPct: 75,
};

export function ResourceOptimizationView({
  countries,
  analytics,
  onScenarioSaved,
}: ResourceOptimizationViewProps) {
  const [mode, setMode] = useState<'deterministic' | 'search' | 'dea'>('deterministic');
  const [input, setInput] = useState<DeterministicScenarioInput>(DEFAULT_SCENARIO);
  const [result, setResult] = useState<DeterministicScenarioResult | null>(null);
  const [searchInput, setSearchInput] = useState<ConstrainedSearchInput>(DEFAULT_SEARCH);
  const [searchResult, setSearchResult] = useState<ConstrainedSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const runScenario = async (payload: DeterministicScenarioInput) => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.optimizeScenario(payload);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scenario calculation failed.');
    } finally {
      setRunning(false);
    }
  };

  const runSearch = async (payload: ConstrainedSearchInput) => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.optimizeSearch(payload);
      setSearchResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Constrained search failed.');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    runScenario(DEFAULT_SCENARIO);
    runSearch(DEFAULT_SEARCH);
  }, []);

  const handleSave = () => {
    if (!result) return;
    saveScenarioItem({
      module: 'optimizer',
      name: result.scenarioName,
      summary: `${result.scopeLabel}: ICU ${result.calculatedOutputs.littlesLawIcuOccupancyPct}%, Net Backlog ${result.calculatedOutputs.weeklyNetBacklogChangeCases >= 0 ? '+' : ''}${result.calculatedOutputs.weeklyNetBacklogChangeCases}/wk, Est. $${result.calculatedOutputs.estimatedAnnualInterventionCostUsd.toLocaleString()}/yr`,
      payload: { input, result },
    });
    onScenarioSaved();
    setSavedToast('Scenario saved to workspace library.');
    setTimeout(() => setSavedToast(null), 2500);
  };

  const compareOption: EChartsOption = result
    ? {
        grid: { left: 52, right: 20, top: 30, bottom: 28 },
        legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: {
          type: 'category',
          data: ['Staffed Beds/1k', 'Doctors/1k', 'Nurses/1k', 'Avg LOS (d)'],
          axisLabel: { fontSize: 11, color: '#475569' },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { fontSize: 10, color: '#64748B' },
        },
        series: [
          {
            name: 'Observed Baseline',
            type: 'bar',
            barMaxWidth: 24,
            itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] },
            data: [
              result.baselineInputs.staffedBedsPer1000Proxy,
              result.baselineInputs.doctorsPer1000,
              result.baselineInputs.nursesPer1000,
              result.baselineInputs.avgLosDays,
            ],
          },
          {
            name: 'Intervention Output',
            type: 'bar',
            barMaxWidth: 24,
            itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
            data: [
              result.calculatedOutputs.newStaffedBedsPer1000,
              result.calculatedOutputs.newDoctorsPer1000,
              result.calculatedOutputs.newNursesPer1000,
              result.calculatedOutputs.newAvgLosDays,
            ],
          },
        ],
      }
    : {};

  const deaItems = analytics?.efficiency.items ?? [];
  const deaOption: EChartsOption = {
    grid: { left: 108, right: 28, top: 24, bottom: 26 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      min: 0,
      max: 1.05,
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: deaItems.slice(0, 14).map((i) => `${i.country_name} (${i.iso3})`),
      axisLabel: { fontSize: 11, color: '#334155' },
    },
    series: [
      {
        name: 'Global VRS DEA',
        type: 'bar',
        barMaxWidth: 12,
        itemStyle: { color: '#0F4C81', borderRadius: [0, 3, 3, 0] },
        data: deaItems.slice(0, 14).map((i) => i.dea_score),
      },
      {
        name: 'Income-Peer VRS DEA',
        type: 'bar',
        barMaxWidth: 12,
        itemStyle: { color: '#0F766E', borderRadius: [0, 3, 3, 0] },
        data: deaItems.slice(0, 14).map((i) => i.peer_dea_score),
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Resource Optimization Engine
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Deterministic staffing, staffed-bed capacity, elective queue arithmetic, constrained budget search, and VRS Data Envelopment Analysis.
          </p>
        </div>

        {/* Single clean mode selector */}
        <div className="inline-flex bg-slate-100 p-1 rounded-lg">
          {(
            [
              ['deterministic', 'Scenario Engine'],
              ['search', 'Constrained Search'],
              ['dea', 'VRS DEA Frontier'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setMode(k)}
              className={`px-3 py-1.5 text-[12px] font-semibold rounded-md transition-colors cursor-pointer ${
                mode === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-[12px] text-rose-800">
          {error}
        </div>
      )}
      {savedToast && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-[12px] text-teal-800">
          {savedToast}
        </div>
      )}

      {mode === 'deterministic' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Controls Panel */}
          <section className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-slate-900">Intervention Parameters</h3>
              <button
                type="button"
                onClick={() => {
                  setInput(DEFAULT_SCENARIO);
                  runScenario(DEFAULT_SCENARIO);
                }}
                className="text-[11.5px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Scenario Category</label>
                <select
                  className="w-full h-8 px-2 text-[12px] border border-slate-200 rounded-md"
                  value={input.category}
                  onChange={(e) => setInput({ ...input, category: e.target.value as ScenarioCategory })}
                >
                  <option value="staffing">1. Staffing Intervention</option>
                  <option value="capacity">2. Bed & Capacity</option>
                  <option value="elective_backlog">3. Elective Backlog</option>
                  <option value="combined">4. Combined Intervention</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Country Scope</label>
                <select
                  className="w-full h-8 px-2 text-[12px] border border-slate-200 rounded-md"
                  value={input.iso3}
                  onChange={(e) => setInput({ ...input, iso3: e.target.value })}
                >
                  <option value="ALL">All 32 Countries</option>
                  {[...countries]
                    .sort((a, b) => a.country_name.localeCompare(b.country_name))
                    .map((c) => (
                      <option key={c.iso3} value={c.iso3}>
                        {c.country_name} ({c.iso3})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Scenario Name</label>
              <input
                type="text"
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
                value={input.scenarioName}
                onChange={(e) => setInput({ ...input, scenarioName: e.target.value })}
              />
            </div>

            {/* Numeric inputs cleanly grouped */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              {(
                [
                  ['doctorChangePct', 'Doctors Δ (%)', -50, 100],
                  ['nurseChangePct', 'Nurses Δ (%)', -50, 100],
                  ['vacancyReductionPp', 'Vacancy Cut (pp)', -20, 40],
                  ['burnoutConstraintMax', 'Burnout Ceiling', 20, 100],
                  ['physicalBedsChangePct', 'Physical Beds Δ (%)', -40, 100],
                  ['icuCapacityChangePct', 'ICU Capacity Δ (%)', -40, 100],
                  ['staffedBedRatioPct', 'Staffed-Bed Share (%)', 0, 100],
                  ['losChangePct', 'Avg LOS Δ (%)', -35, 50],
                  ['expectedDemandChangePct', 'Expected Demand Δ (%)', -40, 100],
                  ['targetIcuUtilizationPct', 'Target ICU Ceiling (%)', 40, 98],
                  ['additionalOperatingSessionsPerWeek', 'Extra Sessions / wk', 0, 500],
                  ['cancellationRatePct', 'Cancellation Rate (%)', 0, 100],
                ] as const
              ).map(([field, label, min, max]) => (
                <div key={field}>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">{label}</label>
                  <input
                    type="number"
                    min={min}
                    max={max}
                    value={input[field]}
                    onChange={(e) => setInput({ ...input, [field]: Number(e.target.value) })}
                    className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={running}
                onClick={() => runScenario(input)}
                className="flex-1 h-9 px-3 text-[12px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0B3B64] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? 'Calculating...' : 'Run Deterministic Engine'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!result}
                className="h-9 px-3 text-[12px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> Save
              </button>
              <button
                type="button"
                onClick={() => result && downloadJsonFile('medpulse_optimization_scenario.json', result)}
                disabled={!result}
                className="h-9 px-3 text-[12px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                aria-label="Export scenario JSON"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>

          {/* Outputs Panel */}
          <div className="lg:col-span-7 space-y-5">
            {result && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                    <div className="text-[10.5px] uppercase font-semibold text-slate-400">Little’s Law ICU</div>
                    <div className={`text-xl font-bold font-mono-num mt-1 ${result.calculatedOutputs.icuGapToTargetPp > 0 ? 'text-rose-700' : 'text-teal-700'}`}>
                      {result.calculatedOutputs.littlesLawIcuOccupancyPct}%
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Baseline: {result.baselineInputs.icuOccupancyPct}%
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                    <div className="text-[10.5px] uppercase font-semibold text-slate-400">Staffed Beds / 1k</div>
                    <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                      {result.calculatedOutputs.newStaffedBedsPer1000}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Unstaffed added: {result.calculatedOutputs.unstaffedPhysicalBedsAddedPer1000}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                    <div className="text-[10.5px] uppercase font-semibold text-slate-400">Net Backlog Δ</div>
                    <div className={`text-xl font-bold font-mono-num mt-1 ${result.calculatedOutputs.weeklyNetBacklogChangeCases >= 0 ? 'text-teal-700' : 'text-rose-700'}`}>
                      {result.calculatedOutputs.weeklyNetBacklogChangeCases >= 0 ? '+' : ''}
                      {result.calculatedOutputs.weeklyNetBacklogChangeCases}/wk
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {input.backlogHorizonWeeks}w total: {result.calculatedOutputs.cumulativeBacklogReductionCases.toLocaleString()} cases
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                    <div className="text-[10.5px] uppercase font-semibold text-slate-400">Est. Annual Cost</div>
                    <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                      ${(result.calculatedOutputs.estimatedAnnualInterventionCostUsd / 1_000_000).toFixed(1)}M
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Per 1M catchment (user costs)</div>
                  </div>
                </div>

                <EChartBox
                  title={`Baseline vs Intervention Resource Profile — ${result.scopeLabel}`}
                  subtitle="Physical beds added never automatically convert into staffed beds without staffing availability"
                  option={compareOption}
                  height={230}
                />

                {/* Sensitivity Analysis & Modeled vs Assumed */}
                <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
                  <h4 className="text-[13px] font-semibold text-slate-900">Parameter Sensitivity Analysis</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
                          <th className="py-2 pr-3">Parameter</th>
                          <th className="py-2 px-2 text-right">Low</th>
                          <th className="py-2 px-2 text-right">Base</th>
                          <th className="py-2 px-2 text-right">High</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.sensitivityAnalysis.map((s) => (
                          <tr key={s.parameter}>
                            <td className="py-2 pr-3 font-medium text-slate-800">{s.parameter}</td>
                            <td className="py-2 px-2 text-right font-mono-num text-slate-600">{s.minus20Result}</td>
                            <td className="py-2 px-2 text-right font-mono-num font-semibold text-slate-900">{s.baseResult}</td>
                            <td className="py-2 px-2 text-right font-mono-num text-slate-600">{s.plus20Result}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <h4 className="text-[13px] font-semibold text-slate-900">Modeled vs Assumed Transparency</h4>
                    {result.modeledVsAssumed.map((m) => (
                      <div key={m.item} className="text-[11.5px] text-slate-600">
                        <span className="font-semibold text-slate-800">{m.classification}: </span>
                        {m.explanation}
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      )}

      {mode === 'search' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-4 bg-white border border-slate-200/80 rounded-xl p-5 space-y-3">
            <h3 className="text-[14px] font-semibold text-slate-900">Optimization Constraints</h3>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Country Scope</label>
              <select
                className="w-full h-8 px-2 text-[12px] border border-slate-200 rounded-md"
                value={searchInput.iso3}
                onChange={(e) => setSearchInput({ ...searchInput, iso3: e.target.value })}
              >
                <option value="ALL">All 32 Countries</option>
                {[...countries].sort((a, b) => a.country_name.localeCompare(b.country_name)).map((c) => (
                  <option key={c.iso3} value={c.iso3}>{c.country_name} ({c.iso3})</option>
                ))}
              </select>
            </div>
            {(
              [
                ['maxAnnualBudgetUsd', 'Max Annual Budget (USD)'],
                ['maxStaffingIncreasePct', 'Max Nurse Staffing Increase (%)'],
                ['maxPhysicalBedsIncreasePct', 'Max Bed Increase (%)'],
                ['maxExtraSessionsPerWeek', 'Max Extra Sessions / wk'],
                ['expectedDemandChangePct', 'Expected Demand Change (%)'],
                ['targetIcuCeilingPct', 'Target ICU Ceiling (%)'],
                ['minWeeklyBacklogClearanceCases', 'Min Weekly Backlog Clearance (cases)'],
                ['staffedBedRatioPct', 'Staffed-Bed Ratio (%)'],
              ] as const
            ).map(([k, label]) => (
              <div key={k}>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">{label}</label>
                <input
                  type="number"
                  value={searchInput[k]}
                  onChange={(e) => setSearchInput({ ...searchInput, [k]: Number(e.target.value) })}
                  className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
                />
              </div>
            ))}
            <button
              type="button"
              disabled={running}
              onClick={() => runSearch(searchInput)}
              className="w-full h-9 text-[12px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0B3B64] cursor-pointer"
            >
              {running ? 'Searching Feasible Grid...' : 'Search Feasible Options'}
            </button>
          </section>

          <section className="lg:col-span-8 bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
            {searchResult && (
              <>
                <div>
                  <h3 className="text-[14px] font-semibold text-slate-900">
                    Feasible Options ({searchResult.feasibleCount} of {searchResult.totalGridCombinationsEvaluated} grid combinations)
                  </h3>
                  <p className="text-[12px] text-slate-500 mt-0.5">{searchResult.searchMethod}</p>
                </div>

                {!searchResult.isFeasible ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-[12.5px] text-amber-900">
                    <strong>Infeasible Constraints: </strong>
                    {searchResult.infeasibilityReason}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {searchResult.topFeasibleOptions.map((opt) => (
                      <div key={opt.rank} className="border border-slate-200 rounded-lg p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-[13px] text-slate-900">
                            #{opt.rank} · {opt.label}
                          </div>
                          <div className="font-mono-num text-[12px] text-[#0F4C81] font-semibold">
                            Score {opt.objectiveScore} · ${(opt.estimatedAnnualCostUsd / 1_000_000).toFixed(1)}M/yr
                          </div>
                        </div>
                        <p className="text-[12px] text-slate-600 mt-1">{opt.selectionRationale}</p>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                  {searchResult.caveat}
                </p>
              </>
            )}
          </section>
        </div>
      )}

      {mode === 'dea' && analytics && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-2 text-[12.5px] text-slate-600">
            <h3 className="text-[14px] font-semibold text-slate-900">
              Input-Oriented VRS (BCC) Data Envelopment Analysis — Methodological Justification
            </h3>
            <p><strong className="text-slate-800">Decision-Making Unit (DMU):</strong> Country-level health system (n = {analytics.efficiency.items.length}).</p>
            <p><strong className="text-slate-800">Orientation & Returns to Scale:</strong> {analytics.efficiency.methodology}</p>
            <p><strong className="text-slate-800">Inputs:</strong> {analytics.efficiency.inputsUsed.join(' · ')}</p>
            <p><strong className="text-slate-800">Outputs:</strong> {analytics.efficiency.outputsUsed.join(' · ')}</p>
            <p className="text-[11.5px] text-slate-500">
              <strong>Important Limitation:</strong> {analytics.efficiency.excludedMetricsNote} Relative DEA efficiency measures distance to the empirical peer envelope and is NOT proof of causal clinical quality.
            </p>
          </div>
          <EChartBox
            title="VRS DEA Relative Efficiency Benchmark (Top 14 Countries)"
            subtitle="Compares global VRS frontier score alongside within-income-group peer VRS score"
            unit="0.00 – 1.00 efficiency score"
            option={deaOption}
            height={360}
          />
        </div>
      )}
    </div>
  );
}
