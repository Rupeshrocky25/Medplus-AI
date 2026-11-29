import { useEffect, useState } from 'react';
import { BookmarkPlus, Download, Play } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import type { GreenCareInput, GreenCareResult } from '../engine/types';
import { api } from '../lib/api';
import { downloadJsonFile, saveScenarioItem } from '../lib/scenarioStore';
import { EChartBox } from './EChartBox';

const DEFAULT_GREEN: GreenCareInput = {
  facilityLabel: '500-Bed Regional Acute Hospital',
  annualBedsCount: 500,
  baselineElectricityKwh: 14_000_000,
  baselineWaterM3: 180_000,
  baselineClinicalWasteKg: 420_000,
  baselineGeneralWasteKg: 260_000,
  wasteTreatmentMethod: 'autoclave',
  electricityReductionPct: 15,
  waterReductionPct: 12,
  wasteReductionPct: 18,
  reuseRecyclingPct: 20,
  renewableSharePct: 35,
  electricityCostPerKwhUsd: 0.16,
  waterCostPerM3Usd: 2.8,
  wasteCostPerKgUsd: 1.4,
  gridEmissionFactorKgCo2PerKwh: 0.233,
  waterEmissionFactorKgCo2PerM3: 0.344,
  wasteEmissionFactorKgCo2PerKg: 1.074,
  emissionFactorSource: 'User-entered UK Gov / DEFRA reference factors',
};

export function GreenCareView({ onScenarioSaved }: { onScenarioSaved: () => void }) {
  const [input, setInput] = useState<GreenCareInput>(DEFAULT_GREEN);
  const [result, setResult] = useState<GreenCareResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const runCalc = async (payload: GreenCareInput) => {
    setError(null);
    try {
      const res = await api.simulateGreenCare(payload);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'GreenCare calculation failed.');
    }
  };

  useEffect(() => {
    runCalc(DEFAULT_GREEN);
  }, []);

  const compareOption: EChartsOption = result
    ? {
        grid: { left: 60, right: 20, top: 30, bottom: 28 },
        legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: {
          type: 'category',
          data: ['Annual Utility & Waste Cost ($k)', 'Total CO₂e (tonnes)'],
          axisLabel: { fontSize: 11, color: '#475569' },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { fontSize: 10, color: '#64748B' },
        },
        series: [
          {
            name: 'Baseline',
            type: 'bar',
            barMaxWidth: 32,
            itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] },
            data: [
              Number((result.baseline.annualCostUsd / 1000).toFixed(1)),
              result.baseline.co2eTonnes ?? 0,
            ],
          },
          {
            name: 'Scenario Target',
            type: 'bar',
            barMaxWidth: 32,
            itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
            data: [
              Number((result.projected.annualCostUsd / 1000).toFixed(1)),
              result.projected.co2eTonnes ?? 0,
            ],
          },
        ],
      }
    : {};

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          GreenCare — Healthcare Sustainability Planner
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Transparent facility energy, water, waste, and carbon conversion scenario tool. Clear any emission factor to verify that MedPulse never fabricates missing conversion factors.
        </p>
      </div>

      {/* Mandatory Persistent Phase 6 Label */}
      <div className="bg-slate-900 text-slate-100 rounded-xl px-4 py-3 text-[12px]">
        <strong>Operational Assumption Disclosure: </strong>
        Scenario estimate based on user-entered assumptions — not measured operational data from the hackathon dataset.
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-[12px] text-rose-800">{error}</div>
      )}
      {savedToast && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-[12px] text-teal-800">{savedToast}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-5 space-y-3">
          <h3 className="text-[14px] font-semibold text-slate-900">Facility & Emission Factor Inputs</h3>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Facility Label</label>
              <input
                type="text"
                value={input.facilityLabel}
                onChange={(e) => setInput({ ...input, facilityLabel: e.target.value })}
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Waste Treatment</label>
              <select
                value={input.wasteTreatmentMethod ?? 'autoclave'}
                onChange={(e) =>
                  setInput({
                    ...input,
                    wasteTreatmentMethod: e.target.value as 'autoclave' | 'incineration' | 'mixed',
                  })
                }
                className="w-full h-8 px-2 text-[12px] border border-slate-200 rounded-md"
              >
                <option value="autoclave">Autoclave / Steam</option>
                <option value="incineration">Thermal Incineration</option>
                <option value="mixed">Mixed Treatment</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Facility Beds</label>
              <input
                type="number"
                value={input.annualBedsCount}
                onChange={(e) => setInput({ ...input, annualBedsCount: Number(e.target.value) })}
                className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
              />
            </div>

            {(
              [
                ['baselineElectricityKwh', 'Electricity (kWh/yr)'],
                ['baselineWaterM3', 'Water (m³/yr)'],
                ['baselineClinicalWasteKg', 'Clinical Waste (kg/yr)'],
                ['baselineGeneralWasteKg', 'General Waste (kg/yr)'],
                ['electricityReductionPct', 'Electricity Cut (%)'],
                ['renewableSharePct', 'Renewable Elec (%)'],
                ['waterReductionPct', 'Water Cut (%)'],
                ['wasteReductionPct', 'Waste Cut (%)'],
                ['reuseRecyclingPct', 'Reuse / Recycling (%)'],
                ['electricityCostPerKwhUsd', 'Elec Tariff ($/kWh)'],
              ] as const
            ).map(([k, label]) => (
              <div key={k}>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">{label}</label>
                <input
                  type="number"
                  step="any"
                  value={input[k] ?? 0}
                  onChange={(e) => setInput({ ...input, [k]: Number(e.target.value) })}
                  className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
                />
              </div>
            ))}

            {/* Nullable Emission Factors */}
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Grid Factor (kg CO₂e/kWh)</label>
              <input
                type="number"
                step="0.001"
                placeholder="Blank = omitted"
                value={input.gridEmissionFactorKgCo2PerKwh ?? ''}
                onChange={(e) =>
                  setInput({
                    ...input,
                    gridEmissionFactorKgCo2PerKwh: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Water Factor (kg CO₂e/m³)</label>
              <input
                type="number"
                step="0.001"
                placeholder="Blank = omitted"
                value={input.waterEmissionFactorKgCo2PerM3 ?? ''}
                onChange={(e) =>
                  setInput({
                    ...input,
                    waterEmissionFactorKgCo2PerM3: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Waste Factor (kg CO₂e/kg)</label>
              <input
                type="number"
                step="0.001"
                placeholder="Blank = omitted"
                value={input.wasteEmissionFactorKgCo2PerKg ?? ''}
                onChange={(e) =>
                  setInput({
                    ...input,
                    wasteEmissionFactorKgCo2PerKg: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Emission Factor Source</label>
              <input
                type="text"
                value={input.emissionFactorSource ?? ''}
                onChange={(e) => setInput({ ...input, emissionFactorSource: e.target.value })}
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => runCalc(input)}
              className="flex-1 h-9 px-3 text-[12px] font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5F59] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Estimate Scenario
            </button>
            <button
              type="button"
              onClick={() => {
                if (!result) return;
                saveScenarioItem({
                  module: 'greencare',
                  name: input.facilityLabel,
                  summary: `Est. Savings $${result.deltas.annualCostSavingsUsd.toLocaleString()}/yr · CO₂e Delta: ${result.deltas.co2eSavedTonnes !== null ? `${result.deltas.co2eSavedTonnes} t` : 'Omitted (missing factor)'}`,
                  payload: { input, result },
                });
                onScenarioSaved();
                setSavedToast('GreenCare scenario saved.');
                setTimeout(() => setSavedToast(null), 2500);
              }}
              className="h-9 px-3 text-[12px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" /> Save
            </button>
            <button
              type="button"
              onClick={() => result && downloadJsonFile('medpulse_greencare_scenario.json', { input, result })}
              className="h-9 px-3 text-[12px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              aria-label="Export GreenCare scenario"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        <div className="lg:col-span-7 space-y-5">
          {result && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Est. CO₂e Reduction</div>
                  <div className="text-xl font-bold font-mono-num text-teal-700 mt-1">
                    {result.deltas.co2eSavedTonnes !== null ? `${result.deltas.co2eSavedTonnes} t` : 'Omitted'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {result.deltas.co2eReductionPct !== null ? `${result.deltas.co2eReductionPct}% vs baseline` : 'Missing emission factor'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Est. Cost Savings</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    ${result.deltas.annualCostSavingsUsd.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">USD / year (user tariffs)</div>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Electricity Saved</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    {(result.deltas.electricitySavedKwh / 1000).toLocaleString()} MWh
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Water: {result.deltas.waterSavedM3.toLocaleString()} m³</div>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Waste Diverted</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    {(result.deltas.wasteReducedKg / 1000).toFixed(1)} t
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Per-bed CO₂e: {result.deltas.co2eSavedPerBedKg ?? 'N/A'} kg</div>
                </div>
              </div>

              {result.missingEmissionFactors.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-[12px] text-amber-900">
                  <strong>Missing Conversion Factors: </strong>
                  {result.emissionFactorNote}
                </div>
              )}

              <EChartBox
                title="Before vs After Sustainability Scenario Comparison"
                subtitle={result.emissionFactorNote}
                option={compareOption}
                height={230}
                footnote={result.scenarioLabel}
              />

              {/* Explicit Formula & Factor Transparency Table */}
              <section className="bg-white border border-slate-200/80 rounded-xl p-5">
                <h4 className="text-[13px] font-semibold text-slate-900 mb-3">
                  Formula, Units & Conversion Factor Audit Trail
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[12px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
                        <th className="py-2 pr-3">Stream & Formula</th>
                        <th className="py-2 px-2 text-right">Factor</th>
                        <th className="py-2 px-2 text-right">Base CO₂e (t)</th>
                        <th className="py-2 pl-2 text-right">Target CO₂e (t)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.streams.map((st) => (
                        <tr key={st.stream}>
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-slate-900">{st.stream}</div>
                            <div className="text-[10.5px] font-mono-num text-slate-400">{st.formula}</div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num">
                            {st.emissionFactor !== null ? `${st.emissionFactor} ${st.emissionFactorUnit}` : 'Missing'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num">
                            {st.baselineCo2Tonnes ?? 'Omitted'}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono-num font-semibold">
                            {st.projectedCo2Tonnes ?? 'Omitted'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
