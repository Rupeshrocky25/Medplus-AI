import { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, FileText, GitCompare, MessageSquare, Play } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import type {
  CountryRow,
  HealthSystemRow,
  PolicySimulationInput,
  PolicySimulationResult,
} from '../engine/types';
import { api } from '../lib/api';
import { saveScenarioItem } from '../lib/scenarioStore';
import { EChartBox } from './EChartBox';

interface FutureSimViewProps {
  countries: CountryRow[];
  systems: HealthSystemRow[];
  initialTarget?: { iso3: string; systemId?: number | null } | null;
  onScenarioSaved: () => void;
  onSendToAdvisor: (question: string, context: string) => void;
  onOpenReports: () => void;
}

const DEFAULT_POLICY: PolicySimulationInput = {
  iso3: 'GBR',
  systemId: null,
  spendChangePct: 8,
  doctorsChangePct: 6,
  nursesChangePct: 10,
  bedsChangePct: 8,
  demandChangePct: 4,
  losChangePct: -6,
  icuDemandChangePct: 5,
  budgetCeilingDeltaUsdM: null,
};

export function FutureSimView({
  countries,
  systems,
  initialTarget,
  onScenarioSaved,
  onSendToAdvisor,
  onOpenReports,
}: FutureSimViewProps) {
  const [pressureArea, setPressureArea] = useState<'icu' | 'elective' | 'workforce'>('icu');
  const [input, setInput] = useState<PolicySimulationInput>(() => ({
    ...DEFAULT_POLICY,
    iso3: initialTarget?.iso3 ?? DEFAULT_POLICY.iso3,
    systemId: initialTarget?.systemId ?? null,
  }));
  const [result, setResult] = useState<PolicySimulationResult | null>(null);
  const [pinnedAlt, setPinnedAlt] = useState<{
    label: string;
    input: PolicySimulationInput;
    result: PolicySimulationResult;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const selectedCountryObj = useMemo(
    () => countries.find((c) => c.iso3 === input.iso3) ?? null,
    [countries, input.iso3],
  );

  const countrySystems = useMemo(() => {
    if (!selectedCountryObj) return [];
    return systems
      .filter((s) => s.country_id === selectedCountryObj.country_id)
      .sort((a, b) => a.system_code.localeCompare(b.system_code));
  }, [systems, selectedCountryObj]);

  const runSim = async (payload: PolicySimulationInput) => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.simulatePolicy(payload);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'FutureSim failed.');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (initialTarget) {
      const next: PolicySimulationInput = {
        ...DEFAULT_POLICY,
        iso3: initialTarget.iso3,
        systemId: initialTarget.systemId ?? null,
      };
      setInput(next);
      setPinnedAlt(null);
      runSim(next);
    } else {
      runSim(DEFAULT_POLICY);
    }
  }, [initialTarget]);

  const applyPreset = (area: 'icu' | 'elective' | 'workforce') => {
    setPressureArea(area);
    const next: PolicySimulationInput =
      area === 'icu'
        ? { ...input, bedsChangePct: 10, losChangePct: -8, nursesChangePct: 10, doctorsChangePct: 5, icuDemandChangePct: 8, demandChangePct: 2 }
        : area === 'elective'
        ? { ...input, spendChangePct: 10, bedsChangePct: 6, doctorsChangePct: 8, nursesChangePct: 12, losChangePct: -5, demandChangePct: 6, icuDemandChangePct: 0 }
        : { ...input, spendChangePct: 12, doctorsChangePct: 10, nursesChangePct: 15, bedsChangePct: 4, losChangePct: -4, demandChangePct: 2, icuDemandChangePct: 2 };
    setInput(next);
    runSim(next);
  };

  const chartOption: EChartsOption = result
    ? {
        grid: { left: 48, right: 20, top: 32, bottom: 28 },
        legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: {
          type: 'category',
          data: ['ICU Occupancy (%)', 'Little’s Law ICU (%)', 'Elective Wait (wks)'],
          axisLabel: { fontSize: 11, color: '#475569' },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { fontSize: 10, color: '#64748B' },
        },
        series: [
          {
            name: '2024 Observed Baseline',
            type: 'bar',
            barMaxWidth: 24,
            itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] },
            data: [
              result.baseline.icuOccupancyPct,
              result.baseline.icuOccupancyPct,
              result.baseline.electiveWaitWeeks,
            ],
          },
          ...(pinnedAlt
            ? [
                {
                  name: pinnedAlt.label,
                  type: 'bar' as const,
                  barMaxWidth: 24,
                  itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
                  data: [
                    pinnedAlt.result.modelBasedProjections.projectedIcuOccupancyPct,
                    pinnedAlt.result.directMathematicalConsequences.littlesLawOccupancyPressurePct,
                    pinnedAlt.result.modelBasedProjections.projectedElectiveWaitWeeks,
                  ],
                },
              ]
            : []),
          {
            name: pinnedAlt ? 'Current Scenario (Alt B)' : 'Simulated Outcome',
            type: 'bar',
            barMaxWidth: 24,
            itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
            data: [
              result.modelBasedProjections.projectedIcuOccupancyPct,
              result.directMathematicalConsequences.littlesLawOccupancyPressurePct,
              result.modelBasedProjections.projectedElectiveWaitWeeks,
            ],
          },
        ],
      }
    : {};

  const buildAdvisorContext = () => {
    if (!result) return '';
    return JSON.stringify(
      {
        scope: result.scopeLabel,
        granularity: result.scopeGranularity,
        pressureArea,
        sliders: input,
        baseline: result.baseline,
        directMath: result.directMathematicalConsequences,
        modelProjections: result.modelBasedProjections,
        pinnedAlternative: pinnedAlt
          ? {
              label: pinnedAlt.label,
              projectedIcu: pinnedAlt.result.modelBasedProjections.projectedIcuOccupancyPct,
              projectedWait: pinnedAlt.result.modelBasedProjections.projectedElectiveWaitWeeks,
              spendDeltaUsdM: pinnedAlt.result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions,
            }
          : null,
      },
      null,
      2,
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          FutureSim — Integrated Policy & Health-System Decision Simulator
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Select a country or individual regional health system, inspect its 2024 baseline, compare alternative interventions side by side, audit budget constraints, save, and launch into Decision Briefs.
        </p>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-[12px] text-rose-800">{error}</div>
      )}
      {savedToast && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-[12px] text-teal-800">{savedToast}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">1. Target Country</label>
              <select
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
                value={input.iso3 ?? 'ALL'}
                onChange={(e) => {
                  const next = { ...input, iso3: e.target.value, systemId: null };
                  setInput(next);
                  setPinnedAlt(null);
                  runSim(next);
                }}
              >
                <option value="ALL">All 32 Countries (Global)</option>
                {[...countries].sort((a, b) => a.country_name.localeCompare(b.country_name)).map((c) => (
                  <option key={c.iso3} value={c.iso3}>{c.country_name} ({c.iso3})</option>
                ))}
              </select>
            </div>

            {countrySystems.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Regional Health System (Optional Drill-Down)
                </label>
                <select
                  className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
                  value={input.systemId ?? ''}
                  onChange={(e) => {
                    const sysId = e.target.value ? Number(e.target.value) : null;
                    const next = { ...input, systemId: sysId };
                    setInput(next);
                    setPinnedAlt(null);
                    runSim(next);
                  }}
                >
                  <option value="">All {countrySystems.length} Systems in {selectedCountryObj?.country_name}</option>
                  {countrySystems.map((s) => (
                    <option key={s.system_id} value={s.system_id}>
                      {s.system_code} · {s.system_name} ({s.area_type})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">2. Pressure Focus Preset</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['icu', 'ICU Surge'],
                  ['elective', 'Elective'],
                  ['workforce', 'Workforce'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => applyPreset(k)}
                  className={`h-8 text-[11.5px] font-medium rounded-md cursor-pointer transition-colors ${
                    pressureArea === k
                      ? 'bg-[#0F4C81] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              3. Intervention Assumptions (%)
            </div>
            {(
              [
                ['spendChangePct', 'Health Spend / Capita', -30, 50],
                ['doctorsChangePct', 'Doctors / 1,000', -30, 50],
                ['nursesChangePct', 'Nurses / 1,000', -30, 50],
                ['bedsChangePct', 'Beds / 1,000', -30, 50],
                ['losChangePct', 'Avg Length of Stay', -30, 30],
                ['icuDemandChangePct', 'ICU Demand Shock', -30, 50],
                ['demandChangePct', 'Elective Demand Shock', -30, 50],
              ] as const
            ).map(([k, label, min, max]) => (
              <div key={k}>
                <div className="flex justify-between text-[11.5px] mb-0.5">
                  <span className="text-slate-600">{label}</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {input[k] >= 0 ? `+${input[k]}%` : `${input[k]}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={input[k]}
                  onChange={(e) => setInput({ ...input, [k]: Number(e.target.value) })}
                  className="w-full accent-[#0F4C81] cursor-pointer"
                />
              </div>
            ))}

            <div className="pt-1">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Optional Annual Budget Delta Ceiling ($M/yr)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                placeholder="No ceiling set"
                value={input.budgetCeilingDeltaUsdM ?? ''}
                onChange={(e) =>
                  setInput({
                    ...input,
                    budgetCeilingDeltaUsdM: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={running}
              onClick={() => runSim(input)}
              className="w-full h-9 text-[12px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0B3B64] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> {running ? 'Simulating...' : 'Run FutureSim'}
            </button>

            <button
              type="button"
              disabled={!result}
              onClick={() => {
                if (!result) return;
                setPinnedAlt({
                  label: 'Pinned Alt A',
                  input: { ...input },
                  result,
                });
              }}
              className="w-full h-8 text-[11.5px] font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <GitCompare className="w-3.5 h-3.5 text-[#0F766E]" />
              {pinnedAlt ? 'Update Pinned Alternative A' : 'Pin Current Run as Alternative A'}
            </button>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!result}
                onClick={() => {
                  if (!result) return;
                  saveScenarioItem({
                    module: 'futuresim',
                    name: `FutureSim · ${result.scopeLabel}`,
                    summary: `ICU ${result.baseline.icuOccupancyPct}%→${result.modelBasedProjections.projectedIcuOccupancyPct}% · Wait ${result.baseline.electiveWaitWeeks}w→${result.modelBasedProjections.projectedElectiveWaitWeeks}w · ΔSpend ${result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions >= 0 ? '+' : ''}$${result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions.toLocaleString()}M/yr`,
                    payload: { input, result },
                  });
                  onScenarioSaved();
                  setSavedToast('Scenario saved and embedded into Decision Briefs.');
                  setTimeout(() => setSavedToast(null), 2800);
                }}
                className="h-8 px-2 text-[11.5px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> Save
              </button>
              <button
                type="button"
                disabled={!result}
                onClick={() =>
                  result &&
                  onSendToAdvisor(
                    `Analyze the trade-offs, risks, and evidence behind this FutureSim scenario for ${result.scopeLabel}.`,
                    buildAdvisorContext(),
                  )
                }
                className="h-8 px-2 text-[11.5px] font-medium border border-[#0F4C81]/30 text-[#0F4C81] bg-[#0F4C81]/[0.04] rounded-lg hover:bg-[#0F4C81]/10 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" /> Advisor
              </button>
              <button
                type="button"
                onClick={onOpenReports}
                className="h-8 px-2 text-[11.5px] font-medium border border-teal-200 text-teal-800 bg-teal-50/70 rounded-lg hover:bg-teal-100/70 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" /> Brief
              </button>
            </div>
          </div>
        </section>

        <div className="lg:col-span-8 space-y-5">
          {result && (
            <>
              {/* Observed 2024 Baseline Inspection Strip */}
              <section className="bg-white border border-slate-200/80 rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      Observed 2024 Baseline Snapshot · {result.populationCoveredMillions.toLocaleString()}M population
                    </div>
                    <div className="text-[13.5px] font-bold text-slate-900">{result.scopeLabel}</div>
                  </div>
                  <div className="text-[11.5px] font-mono-num">
                    Est. Spend Δ:{' '}
                    <strong className="text-slate-900">
                      {result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions >= 0 ? '+' : ''}
                      ${result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions.toLocaleString()}M/yr
                    </strong>
                    {result.directMathematicalConsequences.withinBudgetCeiling !== null && (
                      <span
                        className={`ml-2 font-semibold ${
                          result.directMathematicalConsequences.withinBudgetCeiling
                            ? 'text-teal-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {result.directMathematicalConsequences.withinBudgetCeiling
                          ? 'Within Budget Ceiling'
                          : 'Exceeds Budget Ceiling'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-[11.5px]">
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                    <div className="text-slate-400 text-[10px]">ICU %</div>
                    <div className="font-mono-num font-bold text-slate-900">{result.baseline.icuOccupancyPct}%</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                    <div className="text-slate-400 text-[10px]">ED 4-hr %</div>
                    <div className="font-mono-num font-bold text-slate-900">{result.baseline.ed4hrPct}%</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                    <div className="text-slate-400 text-[10px]">Wait (wks)</div>
                    <div className="font-mono-num font-bold text-slate-900">{result.baseline.electiveWaitWeeks}w</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                    <div className="text-slate-400 text-[10px]">Beds / 1k</div>
                    <div className="font-mono-num font-bold text-slate-900">{result.baseline.bedsPer1000}</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                    <div className="text-slate-400 text-[10px]">Vacancy %</div>
                    <div className="font-mono-num font-bold text-slate-900">{result.baseline.vacancyRatePct}%</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                    <div className="text-slate-400 text-[10px]">Burnout</div>
                    <div className="font-mono-num font-bold text-slate-900">{result.baseline.burnoutIndex}</div>
                  </div>
                </div>
              </section>

              <EChartBox
                title={`Baseline vs FutureSim Outcome — ${result.scopeLabel}`}
                subtitle={
                  pinnedAlt
                    ? 'Comparing 2024 Observed Baseline against Pinned Alternative A and Current Alternative B'
                    : result.baselinePeriod
                }
                option={chartOption}
                height={245}
              />

              {pinnedAlt && (
                <section className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[12px] font-semibold text-slate-900">
                      Side-by-Side Alternative Comparison
                    </div>
                    <button
                      type="button"
                      onClick={() => setPinnedAlt(null)}
                      className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Clear Pinned Alt A
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[12px] font-mono-num">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] text-slate-400 uppercase font-sans">
                          <th className="py-1.5 pr-3">Metric</th>
                          <th className="py-1.5 px-3 text-right">2024 Baseline</th>
                          <th className="py-1.5 px-3 text-right text-[#0F766E]">Pinned Alt A</th>
                          <th className="py-1.5 pl-3 text-right text-[#0F4C81]">Current Alt B</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr>
                          <td className="py-1.5 pr-3 font-sans text-slate-700">Projected ICU Occupancy</td>
                          <td className="py-1.5 px-3 text-right">{result.baseline.icuOccupancyPct}%</td>
                          <td className="py-1.5 px-3 text-right">{pinnedAlt.result.modelBasedProjections.projectedIcuOccupancyPct}%</td>
                          <td className="py-1.5 pl-3 text-right font-semibold">{result.modelBasedProjections.projectedIcuOccupancyPct}%</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 pr-3 font-sans text-slate-700">Projected Elective Wait</td>
                          <td className="py-1.5 px-3 text-right">{result.baseline.electiveWaitWeeks}w</td>
                          <td className="py-1.5 px-3 text-right">{pinnedAlt.result.modelBasedProjections.projectedElectiveWaitWeeks}w</td>
                          <td className="py-1.5 pl-3 text-right font-semibold">{result.modelBasedProjections.projectedElectiveWaitWeeks}w</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 pr-3 font-sans text-slate-700">Effective Bed Capacity</td>
                          <td className="py-1.5 px-3 text-right">1.00×</td>
                          <td className="py-1.5 px-3 text-right">{pinnedAlt.result.directMathematicalConsequences.effectiveBedCapacityFactor}×</td>
                          <td className="py-1.5 pl-3 text-right font-semibold">{result.directMathematicalConsequences.effectiveBedCapacityFactor}×</td>
                        </tr>
                        <tr>
                          <td className="py-1.5 pr-3 font-sans text-slate-700">Est. Annual Spend Delta</td>
                          <td className="py-1.5 px-3 text-right">$0M</td>
                          <td className="py-1.5 px-3 text-right">${pinnedAlt.result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions.toLocaleString()}M</td>
                          <td className="py-1.5 pl-3 text-right font-semibold">${result.directMathematicalConsequences.estimatedAnnualSpendDeltaUsdMillions.toLocaleString()}M</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Strict Epistemic Separation Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Layer 1 · Deterministic Capacity & Cost Math
                  </div>
                  <p className="text-[13px] font-semibold text-slate-900 mt-1">
                    Effective Bed Capacity: <span className="font-mono-num">{result.directMathematicalConsequences.effectiveBedCapacityFactor}×</span> · Little’s Law ICU: <span className="font-mono-num">{result.directMathematicalConsequences.littlesLawOccupancyPressurePct}%</span>
                  </p>
                  <ul className="mt-2 space-y-1 text-[11.5px] text-slate-600">
                    {result.directMathematicalConsequences.notes.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                </section>

                <section className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0F4C81]">
                    Layer 2 · Model-Based Projection (Ridge)
                  </div>
                  <p className="text-[13px] font-semibold text-slate-900 mt-1">
                    Projected ICU: <span className="font-mono-num">{result.modelBasedProjections.projectedIcuOccupancyPct}%</span> ({result.modelBasedProjections.icuDeltaPp >= 0 ? '+' : ''}{result.modelBasedProjections.icuDeltaPp} pp) · Wait: <span className="font-mono-num">{result.modelBasedProjections.projectedElectiveWaitWeeks}w</span> ({result.modelBasedProjections.electiveWaitDeltaWeeks >= 0 ? '+' : ''}{result.modelBasedProjections.electiveWaitDeltaWeeks}w)
                  </p>
                  <p className="mt-2 text-[11.5px] text-slate-600">{result.modelBasedProjections.modelNote}</p>
                </section>

                <section className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                    Layer 3 · Explicit Scenario Assumptions
                  </div>
                  <ul className="mt-2 space-y-1 text-[11.5px] text-slate-600">
                    {result.scenarioAssumptions.map((a, i) => (
                      <li key={i}>• {a}</li>
                    ))}
                  </ul>
                </section>

                <section className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
                    Layer 4 · Unknown / Unmeasured Causal Effects
                  </div>
                  <ul className="mt-2 space-y-1 text-[11.5px] text-slate-600">
                    {result.unknownCausalEffects.map((u, i) => (
                      <li key={i}>• {u}</li>
                    ))}
                  </ul>
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
