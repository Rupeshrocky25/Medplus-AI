import { useEffect, useState } from 'react';
import { BookmarkPlus, Download, Play } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import type { SupplyGuardInput, SupplyGuardResult } from '../engine/types';
import { api } from '../lib/api';
import { downloadJsonFile, saveScenarioItem } from '../lib/scenarioStore';
import { EChartBox } from './EChartBox';

const DEFAULT_SUPPLY: SupplyGuardInput = {
  itemName: 'IV Broad-Spectrum Antibiotic (1g Vial)',
  category: 'Critical Medicines',
  supplierName: 'Regional Pharma Logistics',
  currentStockUnits: 4200,
  usableStockOverride: null,
  dailyConsumptionUnits: 260,
  expectedDemandChangePct: 10,
  leadTimeDays: 12,
  safetyStockDays: 7,
  minOrderQty: 3000,
  storageCapacityUnits: 12000,
  unitCostUsd: 14.5,
  unitsExpiringWithin30Days: 600,
};

export function SupplyGuardView({ onScenarioSaved }: { onScenarioSaved: () => void }) {
  const [input, setInput] = useState<SupplyGuardInput>(DEFAULT_SUPPLY);
  const [result, setResult] = useState<SupplyGuardResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const runCalc = async (payload: SupplyGuardInput) => {
    setError(null);
    try {
      const res = await api.simulateSupply(payload);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SupplyGuard calculation failed.');
    }
  };

  useEffect(() => {
    runCalc(DEFAULT_SUPPLY);
  }, []);

  const trajOption: EChartsOption = result
    ? {
        grid: { left: 54, right: 20, top: 30, bottom: 28 },
        legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
        tooltip: { trigger: 'axis' },
        xAxis: {
          type: 'category',
          data: result.trajectory30Days.map((d) => `Day ${d.day}`),
          axisLabel: { fontSize: 10, color: '#64748B', interval: 4 },
        },
        yAxis: {
          type: 'value',
          name: 'Units',
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { fontSize: 10, color: '#64748B' },
        },
        series: [
          {
            name: 'With Suggested Order',
            type: 'line',
            smooth: 0.1,
            lineStyle: { width: 2.3, color: '#0F766E' },
            itemStyle: { color: '#0F766E' },
            data: result.trajectory30Days.map((d) => d.projectedStockWithOrder),
          },
          {
            name: 'Without Reorder',
            type: 'line',
            smooth: 0.1,
            lineStyle: { width: 2, type: 'dashed', color: '#BE123C' },
            itemStyle: { color: '#BE123C' },
            data: result.trajectory30Days.map((d) => d.projectedStockNoOrder),
          },
          {
            name: 'Reorder Point',
            type: 'line',
            showSymbol: false,
            lineStyle: { width: 1.5, type: 'dotted', color: '#B45309' },
            itemStyle: { color: '#B45309' },
            data: result.trajectory30Days.map((d) => d.reorderPoint),
          },
        ],
      }
    : {};

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          SupplyGuard — Inventory & Procurement Planner
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Deterministic days-of-inventory, reorder point, expiry-waste, MOQ, and storage-limit scenario calculator.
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
          <h3 className="text-[14px] font-semibold text-slate-900">User-Entered Supply Assumptions</h3>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Medicine / Supply Name</label>
              <input
                type="text"
                value={input.itemName}
                onChange={(e) => setInput({ ...input, itemName: e.target.value })}
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
              <input
                type="text"
                value={input.category ?? ''}
                onChange={(e) => setInput({ ...input, category: e.target.value })}
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Supplier</label>
              <input
                type="text"
                value={input.supplierName ?? ''}
                onChange={(e) => setInput({ ...input, supplierName: e.target.value })}
                className="w-full h-8 px-2.5 text-[12px] border border-slate-200 rounded-md"
              />
            </div>

            {(
              [
                ['currentStockUnits', 'Current Physical Stock'],
                ['dailyConsumptionUnits', 'Daily Consumption (units/day)'],
                ['expectedDemandChangePct', 'Expected Demand Δ (%)'],
                ['leadTimeDays', 'Supplier Lead Time (days)'],
                ['safetyStockDays', 'Safety Stock Buffer (days)'],
                ['unitsExpiringWithin30Days', 'Units Expiring ≤ 30 Days'],
                ['minOrderQty', 'Minimum Order Qty (MOQ)'],
                ['storageCapacityUnits', 'Storage Capacity (units)'],
                ['unitCostUsd', 'Unit Cost (USD)'],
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

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Usable Stock Override (Optional)
              </label>
              <input
                type="number"
                step="any"
                placeholder="Default = physical stock"
                value={input.usableStockOverride ?? ''}
                onChange={(e) =>
                  setInput({
                    ...input,
                    usableStockOverride: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full h-8 px-2.5 text-[12px] font-mono-num border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => runCalc(input)}
              className="flex-1 h-9 px-3 text-[12px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0B3B64] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Calculate Plan
            </button>
            <button
              type="button"
              onClick={() => {
                if (!result) return;
                saveScenarioItem({
                  module: 'supplyguard',
                  name: input.itemName,
                  summary: `Usable ${result.usableStockUnits.toLocaleString()} units · ${result.daysOfInventoryDisplay} · Order ${result.suggestedOrderQty.toLocaleString()} ($${result.estimatedOrderCostUsd.toLocaleString()})`,
                  payload: { input, result },
                });
                onScenarioSaved();
                setSavedToast('SupplyGuard scenario saved (included in Reports if desired).');
                setTimeout(() => setSavedToast(null), 2500);
              }}
              className="h-9 px-3 text-[12px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" /> Save
            </button>
            <button
              type="button"
              onClick={() => result && downloadJsonFile('medpulse_supplyguard_scenario.json', { input, result })}
              className="h-9 px-3 text-[12px] font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              aria-label="Export SupplyGuard scenario"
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
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Days of Inventory</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    {result.daysOfInventoryRemaining !== null ? `${result.daysOfInventoryRemaining}d` : 'N/A'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Usable: {result.usableStockUnits.toLocaleString()}</div>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Reorder Point</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    {result.reorderPointUnits.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Rate: {result.effectiveDailyConsumption}/day</div>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Suggested Order</div>
                  <div className="text-xl font-bold font-mono-num text-[#0F4C81] mt-1">
                    {result.suggestedOrderQty.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Expiry waste: {result.projectedExpiryWasteUnits}</div>
                </div>
                <div className="bg-white border border-slate-200/80 rounded-xl p-4">
                  <div className="text-[10.5px] uppercase font-semibold text-slate-400">Est. Order Cost</div>
                  <div className="text-xl font-bold font-mono-num text-slate-900 mt-1">
                    ${result.estimatedOrderCostUsd.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">User unit cost</div>
                </div>
              </div>

              {/* Risk Flags */}
              <div className="bg-white border border-slate-200/80 rounded-xl p-4 space-y-2">
                {result.riskFlags.map((flag) => (
                  <div
                    key={flag.code}
                    className={`text-[12px] px-3 py-2 rounded-lg border ${
                      flag.level === 'critical'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : flag.level === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-teal-50 border-teal-200 text-teal-800'
                    }`}
                  >
                    <strong className="font-mono-num mr-1.5">{flag.code}:</strong>
                    {flag.message}
                  </div>
                ))}
              </div>

              <EChartBox
                title="30-Day Inventory Depletion & Replenishment Trajectory"
                subtitle="Compares status quo depletion against replenishment arriving after supplier lead time"
                unit="units"
                option={trajOption}
                height={240}
                footnote={result.scenarioLabel}
              />

              {/* Sensitivity Table */}
              <section className="bg-white border border-slate-200/80 rounded-xl p-5">
                <h4 className="text-[13px] font-semibold text-slate-900 mb-3">Demand Sensitivity (±20%)</h4>
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-400">
                      <th className="py-2">Case</th>
                      <th className="py-2 text-right">Daily Rate</th>
                      <th className="py-2 text-right">Days Left</th>
                      <th className="py-2 text-right">Reorder Pt</th>
                      <th className="py-2 text-right">Order Qty</th>
                      <th className="py-2 text-right">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.sensitivitySummary.map((s) => (
                      <tr key={s.scenario}>
                        <td className="py-2 font-medium text-slate-800">{s.scenario}</td>
                        <td className="py-2 text-right font-mono-num">{s.dailyConsumption}</td>
                        <td className="py-2 text-right font-mono-num">{s.daysOfInventory}</td>
                        <td className="py-2 text-right font-mono-num">{s.reorderPoint.toLocaleString()}</td>
                        <td className="py-2 text-right font-mono-num">{s.suggestedOrder.toLocaleString()}</td>
                        <td className="py-2 text-right font-mono-num">${s.estimatedCostUsd.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
