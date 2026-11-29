import type { EChartsOption } from 'echarts';
import type { AnalyticsPayload } from '../engine/types';
import type { EvidenceIntelligencePayload } from '../engine/evidenceEngine';
import { EChartBox } from './EChartBox';
import { EmptyFilterState } from './GlobalFilterBar';

interface PandemicImpactViewProps {
  analytics: AnalyticsPayload | null;
  evidence: EvidenceIntelligencePayload | null;
  onResetFilters: () => void;
}

export function PandemicImpactView({
  analytics,
  evidence,
  onResetFilters,
}: PandemicImpactViewProps) {
  if (!analytics || !evidence || analytics.kpis.observationsCount === 0) {
    return <EmptyFilterState onReset={onResetFilters} />;
  }

  const phases = evidence.pandemicImpact.phaseComparisons;
  const qSeries = analytics.pandemicShock.quarterlySeries;
  const topShock = evidence.capacityAndCriticalCare.icuPreVsAcuteByCountry.slice(0, 12);

  const phaseBarOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 32, bottom: 30 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: ['Pre-Pandemic', 'Acute Pandemic', 'Recovery', 'Post-Pandemic'],
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: {
      type: 'value',
      name: '%',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      {
        name: 'ICU Occupancy %',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
        data: [
          phases[0]?.prePandemic,
          phases[0]?.acutePandemic,
          phases[0]?.recovery,
          phases[0]?.postPandemic,
        ],
      },
      {
        name: 'ED 4-Hour %',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
        data: [
          phases[1]?.prePandemic,
          phases[1]?.acutePandemic,
          phases[1]?.recovery,
          phases[1]?.postPandemic,
        ],
      },
      {
        name: 'Respiratory %',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#B45309', borderRadius: [4, 4, 0, 0] },
        data: [
          phases[3]?.prePandemic,
          phases[3]?.acutePandemic,
          phases[3]?.recovery,
          phases[3]?.postPandemic,
        ],
      },
    ],
  };

  const excessOption: EChartsOption = {
    grid: { left: 50, right: 48, top: 28, bottom: 32 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: qSeries.map((q) => q.year_quarter),
      axisLabel: { fontSize: 10, color: '#64748B', interval: 3 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Excess / 100k',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
      {
        type: 'value',
        name: 'Resp %',
        splitLine: { show: false },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
    ],
    series: [
      {
        name: 'Excess Mortality (/100k)',
        type: 'bar',
        itemStyle: { color: '#0F4C81', borderRadius: [3, 3, 0, 0] },
        data: qSeries.map((q) => q.excess_mortality_per_100k),
      },
      {
        name: 'Respiratory Consult %',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.25,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#BE123C' },
        itemStyle: { color: '#BE123C' },
        data: qSeries.map((q) => q.respiratory_illness_pct),
      },
    ],
  };

  const icuShockOption: EChartsOption = {
    grid: { left: 110, right: 32, top: 18, bottom: 26 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      name: '+pp',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: topShock.map((c) => `${c.country_name} (${c.iso3})`),
      axisLabel: { fontSize: 11, color: '#334155' },
    },
    series: [
      {
        name: 'ICU Shift Pre→Acute (pp)',
        type: 'bar',
        barMaxWidth: 16,
        itemStyle: { color: '#0F4C81', borderRadius: [0, 4, 4, 0] },
        data: topShock.map((c) => c.preToAcutePp),
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Pandemic Impact Across Four Phases
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Pre-Pandemic (2018 Q1–2020 Q1) · Acute Pandemic (2020 Q2–2021 Q3) · Recovery (2021 Q4–2022 Q4) · Post-Pandemic (2023 Q1–2024 Q4)
        </p>
      </div>

      {/* Phase-Average vs Quarter-Specific Methodological Note */}
      <div className="bg-white border border-slate-200/80 rounded-xl px-4 py-3 text-[12px] text-slate-600 leading-relaxed">
        <strong className="text-slate-900">Phase Averages vs Quarter-Specific Extremes: </strong>
        {evidence.pandemicImpact.phaseVsQuarterNote}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title="Four-Phase System Comparison"
          subtitle="Phase averages across ICU, ED 4-hour access, and respiratory load"
          unit="%"
          period="2018 Q1 – 2024 Q4"
          option={phaseBarOption}
          height={280}
        />
        <EChartBox
          title="Quarterly Excess Mortality & Respiratory Wave"
          subtitle="Negative excess mortality indicates deaths below historical baseline; 2024 is partial-year"
          unit="deaths/100k · %"
          period="2018 Q1 – 2024 Q4"
          option={excessOption}
          height={280}
        />
      </div>

      {/* Four-Phase Comparative Matrix */}
      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-900">
            Four-Phase Absolute & Safe Relative Change Matrix
          </h3>
          <p className="text-[12px] text-slate-500">
            Relative percentage changes are automatically suppressed whenever baselines are zero or negative.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4">Metric</th>
                <th className="py-2.5 px-3 text-right">Pre-Pandemic</th>
                <th className="py-2.5 px-3 text-right">Acute</th>
                <th className="py-2.5 px-3 text-right">Recovery</th>
                <th className="py-2.5 px-3 text-right">Post-Pandemic</th>
                <th className="py-2.5 px-3 text-right">Pre→Acute Abs</th>
                <th className="py-2.5 px-3 text-right">Pre→Acute Rel %</th>
                <th className="py-2.5 px-4 text-right">Pre→Post Abs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {phases.map((p) => (
                <tr key={p.metric} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{p.label}</div>
                    <div className="text-[11px] text-slate-400">{p.unit}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{p.prePandemic ?? 'N/A'}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-medium">{p.acutePandemic ?? 'N/A'}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{p.recovery ?? 'N/A'}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{p.postPandemic ?? 'N/A'}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {p.preToAcuteAbsolute !== null
                      ? `${p.preToAcuteAbsolute >= 0 ? '+' : ''}${p.preToAcuteAbsolute}`
                      : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                    {p.preToAcuteRelative.defined && p.preToAcuteRelative.valuePct !== null
                      ? `${p.preToAcuteRelative.valuePct >= 0 ? '+' : ''}${p.preToAcuteRelative.valuePct}%`
                      : 'N/A (baseline ≤ 0)'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num">
                    {p.preToPostAbsolute !== null
                      ? `${p.preToPostAbsolute >= 0 ? '+' : ''}${p.preToPostAbsolute}`
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <EChartBox
        title="Country ICU Occupancy Shock Ranking (Pre-Pandemic → Acute Pandemic)"
        subtitle="Top 12 scoped countries by absolute percentage-point jump"
        unit="percentage points (pp)"
        period="2018 Q1–2020 Q1 vs 2020 Q2–2021 Q3"
        option={icuShockOption}
        height={320}
      />
    </div>
  );
}
