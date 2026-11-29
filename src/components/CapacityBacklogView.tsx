import type { EChartsOption } from 'echarts';
import type { AnalyticsPayload } from '../engine/types';
import type { EvidenceIntelligencePayload } from '../engine/evidenceEngine';
import { EChartBox } from './EChartBox';
import { EmptyFilterState } from './GlobalFilterBar';

interface CapacityBacklogViewProps {
  analytics: AnalyticsPayload | null;
  evidence: EvidenceIntelligencePayload | null;
  onResetFilters: () => void;
}

export function CapacityBacklogView({
  analytics,
  evidence,
  onResetFilters,
}: CapacityBacklogViewProps) {
  if (!evidence || evidence.observationsIncluded === 0) {
    return <EmptyFilterState onReset={onResetFilters} />;
  }

  const cap = evidence.capacityAndCriticalCare;
  const eb = evidence.electiveBacklog;
  const topBeds = cap.bedsVsStaffedCapacityByCountry.slice(0, 12);
  const qSeries = analytics?.pandemicShock.quarterlySeries ?? [];

  const edOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 28, bottom: 32 },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: cap.edQuarterlyTrend.map((q) => q.year_quarter),
      axisLabel: { fontSize: 10, color: '#64748B', interval: 3 },
    },
    yAxis: {
      type: 'value',
      name: '%',
      min: 40,
      max: 100,
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      {
        name: 'ED 4-Hour Performance (%)',
        type: 'line',
        smooth: 0.25,
        lineStyle: { width: 2.4, color: '#0F766E' },
        itemStyle: { color: '#0F766E' },
        areaStyle: { color: 'rgba(15,118,110,0.08)' },
        data: cap.edQuarterlyTrend.map((q) => q.ed4hrPct),
      },
    ],
  };

  const bedsOption: EChartsOption = {
    grid: { left: 108, right: 24, top: 28, bottom: 26 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      name: 'beds/1k',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: topBeds.map((c) => `${c.country_name} (${c.iso3})`),
      axisLabel: { fontSize: 11, color: '#334155' },
    },
    series: [
      {
        name: 'Physical Beds / 1,000',
        type: 'bar',
        barMaxWidth: 10,
        itemStyle: { color: '#CBD5E1', borderRadius: [0, 3, 3, 0] },
        data: topBeds.map((c) => c.bedsPer1000Latest),
      },
      {
        name: 'Vacancy-Adjusted Staffed Proxy',
        type: 'bar',
        barMaxWidth: 10,
        itemStyle: { color: '#0F4C81', borderRadius: [0, 3, 3, 0] },
        data: topBeds.map((c) => c.effectiveStaffedBedProxy),
      },
    ],
  };

  const nordicOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 32, bottom: 32 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: eb.nordicGermanyPost2021Quarterly.map((q) => q.year_quarter),
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    yAxis: {
      type: 'value',
      name: 'Weeks',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      { name: 'Sweden', type: 'line', smooth: 0.2, lineStyle: { width: 2, color: '#0F4C81' }, itemStyle: { color: '#0F4C81' }, data: eb.nordicGermanyPost2021Quarterly.map((q) => q.SWE) },
      { name: 'Norway', type: 'line', smooth: 0.2, lineStyle: { width: 2, color: '#0F766E' }, itemStyle: { color: '#0F766E' }, data: eb.nordicGermanyPost2021Quarterly.map((q) => q.NOR) },
      { name: 'Denmark', type: 'line', smooth: 0.2, lineStyle: { width: 2, color: '#B45309' }, itemStyle: { color: '#B45309' }, data: eb.nordicGermanyPost2021Quarterly.map((q) => q.DNK) },
      { name: 'Finland', type: 'line', smooth: 0.2, lineStyle: { width: 2, color: '#6366F1' }, itemStyle: { color: '#6366F1' }, data: eb.nordicGermanyPost2021Quarterly.map((q) => q.FIN) },
      { name: 'Germany', type: 'line', smooth: 0.2, lineStyle: { width: 2.2, type: 'dashed', color: '#334155' }, itemStyle: { color: '#334155' }, data: eb.nordicGermanyPost2021Quarterly.map((q) => q.DEU) },
    ],
  };

  const ukEuOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 32, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: eb.ukVsEuAnnual.map((u) => String(u.year)),
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: {
      type: 'value',
      name: 'Weeks',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      { name: 'United Kingdom', type: 'bar', barMaxWidth: 20, itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] }, data: eb.ukVsEuAnnual.map((u) => u.ukWaitWeeks) },
      { name: 'EU Simple Country Mean', type: 'bar', barMaxWidth: 20, itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] }, data: eb.ukVsEuAnnual.map((u) => u.euSimpleMeanWaitWeeks) },
      { name: 'EU Pop-Weighted Mean', type: 'line', smooth: 0.2, lineStyle: { width: 2, color: '#B45309' }, itemStyle: { color: '#B45309' }, data: eb.ukVsEuAnnual.map((u) => u.euPopWeightedWaitWeeks) },
    ],
  };

  const losReadmOption: EChartsOption = {
    grid: { left: 48, right: 48, top: 32, bottom: 32 },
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
        name: 'Days',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
      {
        type: 'value',
        name: 'Readm %',
        splitLine: { show: false },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
    ],
    series: [
      {
        name: 'Avg Length of Stay (days)',
        type: 'line',
        smooth: 0.25,
        lineStyle: { width: 2.2, color: '#0F4C81' },
        itemStyle: { color: '#0F4C81' },
        data: qSeries.map((q) => q.avg_length_of_stay_days),
      },
      {
        name: '30-Day Readmission (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.25,
        lineStyle: { width: 2.2, color: '#B45309' },
        itemStyle: { color: '#B45309' },
        data: qSeries.map((q) => q.readmission_30d_pct),
      },
    ],
  };

  const s19 = eb.year2019Vs2021Summary;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Capacity, Critical Care & Elective Backlog
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Emergency throughput trough, physical vs staffed bed capacity, length of stay & 30-day readmissions, 2019→2021 waiting-time expansion, and European post-2021 trajectories.
        </p>
      </div>

      {/* Key Capacity & Backlog Callout Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">ED 4-Hour Trough</div>
          <div className="text-2xl font-bold font-mono-num text-rose-700 mt-1.5">
            {cap.edTrough.valuePct ?? 'N/A'}%
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            Lowest quarter: <span className="font-mono-num font-medium text-slate-700">{cap.edTrough.quarter}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Wait Time 2019 → 2021</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1.5">
            {s19.countriesIncreased} / {s19.countriesEvaluated}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            Increased ({s19.countriesDecreased} decreased, {s19.countriesUnchanged} unchanged)
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Mean Elective Wait Shift</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1.5">
            {s19.meanWait2019Weeks ?? 'N/A'}w → {s19.meanWait2021Weeks ?? 'N/A'}w
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            2024 mean: <span className="font-mono-num font-medium text-slate-700">{s19.meanWait2024Weeks ?? 'N/A'}w</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">UK 2024 vs 2019 Baseline</div>
          <div className="text-2xl font-bold font-mono-num text-amber-700 mt-1.5">
            {eb.ukVsEuAnnual[eb.ukVsEuAnnual.length - 1]?.ukVs2019Pct !== null &&
            eb.ukVsEuAnnual[eb.ukVsEuAnnual.length - 1]?.ukVs2019Pct !== undefined
              ? `+${eb.ukVsEuAnnual[eb.ukVsEuAnnual.length - 1].ukVs2019Pct}%`
              : 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            UK {eb.ukVsEuAnnual[eb.ukVsEuAnnual.length - 1]?.ukWaitWeeks ?? 'N/A'}w vs EU simple {eb.ukVsEuAnnual[eb.ukVsEuAnnual.length - 1]?.euSimpleMeanWaitWeeks ?? 'N/A'}w
          </div>
        </div>
      </div>

      {/* Physical Beds vs Staffed Capacity Distinction */}
      <div className="bg-white border border-slate-200/80 rounded-xl px-4 py-3 text-[12px] text-slate-600 leading-relaxed">
        <strong className="text-slate-900">Physical Beds vs Staffed Capacity: </strong>
        {cap.staffedCapacityExplanation}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title="ED Four-Hour Performance Quarterly Trajectory"
          subtitle={cap.edTrough.distinctionNote}
          unit="% seen within 4 hours"
          period="2018 Q1 – 2024 Q4"
          option={edOption}
          height={280}
        />
        <EChartBox
          title="Physical Beds vs Vacancy-Adjusted Staffed Capacity Proxy"
          subtitle="Top 12 scoped countries (2024). Physical beds require active clinical staffing."
          unit="beds / 1,000 population"
          period="2024"
          option={bedsOption}
          height={280}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title="Nordic Countries & Germany: Post-2021 Elective Wait Trajectories"
          subtitle="Quarter-by-quarter median waiting times (Sweden, Norway, Denmark, Finland, Germany)"
          unit="weeks"
          period="2022 Q1 – 2024 Q4"
          option={nordicOption}
          height={280}
        />
        <EChartBox
          title="United Kingdom vs EU Annual Elective Wait Comparison"
          subtitle="Displays both EU simple country mean and population-weighted EU average"
          unit="weeks"
          period="2018 – 2024"
          option={ukEuOption}
          height={280}
        />
      </div>

      {qSeries.length > 0 && (
        <EChartBox
          title="Hospital Flow & Quality: Average Length of Stay vs 30-Day Readmission Rate"
          subtitle="Tracks inpatient bed-turnover velocity alongside readmission quality guardrail across filtered scope"
          unit="days · %"
          period="2018 Q1 – 2024 Q4"
          option={losReadmOption}
          height={265}
        />
      )}
    </div>
  );
}
