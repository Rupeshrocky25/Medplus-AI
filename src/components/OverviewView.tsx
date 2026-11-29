import { ArrowUpRight, AlertCircle } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsPayload } from '../engine/types';
import type { EvidenceIntelligencePayload } from '../engine/evidenceEngine';
import { EChartBox } from './EChartBox';
import { EmptyFilterState } from './GlobalFilterBar';

interface OverviewViewProps {
  analytics: AnalyticsPayload | null;
  evidence: EvidenceIntelligencePayload | null;
  loading: boolean;
  onNavigate: (section: string) => void;
  onResetFilters: () => void;
}

export function OverviewView({
  analytics,
  evidence,
  loading,
  onNavigate,
  onResetFilters,
}: OverviewViewProps) {
  if (loading && !analytics) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-32 bg-white border border-slate-200/80 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!analytics || !evidence || analytics.kpis.observationsCount === 0) {
    return <EmptyFilterState onReset={onResetFilters} />;
  }

  const k = analytics.kpis;
  const eb = analytics.electiveBacklog;
  const latestQ = evidence.latestObservationQuarter;
  const aggLabel =
    evidence.aggregationMode === 'population_weighted'
      ? 'Population-weighted'
      : 'Unweighted mean';

  const kpiCards = [
    {
      label: 'ICU Bed Occupancy',
      value: `${k.avgIcuOccupancyPct}%`,
      unit: '% occupied beds',
      definition: 'Mean intensive-care occupancy across scoped quarters.',
      period: `${k.quartersIncluded} quarters (to ${latestQ})`,
      source: 'health_performance',
      tone: k.avgIcuOccupancyPct >= 82 ? 'text-rose-700' : 'text-slate-900',
    },
    {
      label: 'ED 4-Hour Performance',
      value: `${k.avgEd4hrPct}%`,
      unit: '% seen within 4 hrs',
      definition: 'Share of emergency visits seen within 4 hours.',
      period: `Trough: ${evidence.capacityAndCriticalCare.edTrough.valuePct ?? 'N/A'}% (${evidence.capacityAndCriticalCare.edTrough.quarter})`,
      source: 'health_performance',
      tone: k.avgEd4hrPct < 70 ? 'text-amber-700' : 'text-slate-900',
    },
    {
      label: 'Elective Wait Time',
      value: `${k.avgElectiveWaitWeeks} wks`,
      unit: 'median weeks',
      definition: 'Median surgical waiting duration.',
      period: `${evidence.electiveBacklog.year2019Vs2021Summary.countriesIncreased}/${evidence.electiveBacklog.year2019Vs2021Summary.countriesEvaluated} rose 2019→21`,
      source: 'health_performance',
      tone: 'text-slate-900',
    },
    {
      label: 'Workforce Strain (Q4)',
      value:
        k.hasWorkforceDataInWindow && k.avgVacancyRatePct !== null
          ? `${k.avgVacancyRatePct}% / ${k.avgBurnoutIndex}`
          : 'N/A',
      unit: 'vacancy % / burnout 0–100',
      definition: 'Annual Q4 clinical vacancy rate and burnout index.',
      period: k.hasWorkforceDataInWindow
        ? `Peak burnout: ${evidence.workforce.peakBurnoutYear ?? 'N/A'}`
        : 'No Q4 survey in active window',
      source: 'workforce (annual Q4)',
      tone: 'text-slate-900',
    },
    {
      label: 'Health Spending',
      value: `$${k.avgSpendPerCapitaUsd.toLocaleString()}`,
      unit: 'USD / capita / yr',
      definition: `Annualized nominal health spending (${aggLabel}).`,
      period: `${k.countriesIncluded} countries · ${k.regionsIncluded} systems`,
      source: 'health_performance',
      tone: 'text-slate-900',
    },
  ];

  const trendOption: EChartsOption = {
    grid: { left: 46, right: 48, top: 28, bottom: 32 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: analytics.pandemicShock.quarterlySeries.map((q) => q.year_quarter),
      axisLabel: { fontSize: 10, color: '#64748B', interval: 3 },
      axisLine: { lineStyle: { color: '#E2E8F0' } },
    },
    yAxis: [
      {
        type: 'value',
        name: '%',
        min: 40,
        max: 100,
        nameTextStyle: { fontSize: 10, color: '#94A3B8' },
        axisLabel: { fontSize: 10, color: '#64748B' },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      {
        type: 'value',
        name: 'Weeks',
        nameTextStyle: { fontSize: 10, color: '#94A3B8' },
        axisLabel: { fontSize: 10, color: '#64748B' },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'ICU Occupancy (%)',
        type: 'line',
        smooth: 0.25,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#0F4C81' },
        itemStyle: { color: '#0F4C81' },
        data: analytics.pandemicShock.quarterlySeries.map((q) => q.icu_occupancy_pct),
      },
      {
        name: 'ED 4-Hour (%)',
        type: 'line',
        smooth: 0.25,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#0F766E' },
        itemStyle: { color: '#0F766E' },
        data: analytics.pandemicShock.quarterlySeries.map((q) => q.ed_4hr_pct),
      },
      {
        name: 'Elective Wait (wks)',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.25,
        showSymbol: false,
        lineStyle: { width: 1.8, type: 'dashed', color: '#B45309' },
        itemStyle: { color: '#B45309' },
        data: analytics.pandemicShock.quarterlySeries.map((q) => q.elective_wait_weeks),
      },
    ],
  };

  const recoveryBarOption: EChartsOption = {
    grid: { left: 120, right: 28, top: 16, bottom: 26 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      axisLabel: { fontSize: 10, color: '#64748B' },
      splitLine: { lineStyle: { color: '#F1F5F9' } },
    },
    yAxis: {
      type: 'category',
      data: ['Recovered', 'Improving', 'Persistent Backlog', 'Worsening'],
      axisLabel: { fontSize: 11, color: '#334155' },
      axisLine: { lineStyle: { color: '#E2E8F0' } },
    },
    series: [
      {
        name: 'Countries',
        type: 'bar',
        barWidth: 18,
        data: [
          { value: eb.classCounts.Recovered, itemStyle: { color: '#0F766E', borderRadius: [0, 4, 4, 0] } },
          { value: eb.classCounts.Improving, itemStyle: { color: '#0F4C81', borderRadius: [0, 4, 4, 0] } },
          { value: eb.classCounts['Persistent Backlog'], itemStyle: { color: '#D97706', borderRadius: [0, 4, 4, 0] } },
          { value: eb.classCounts.Worsening, itemStyle: { color: '#BE123C', borderRadius: [0, 4, 4, 0] } },
        ],
      },
    ],
  };

  return (
    <div className="space-y-6">
      {/* Compact Scope Headline */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Global Health-System Command Overview
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            {k.countriesIncluded} countries · {k.regionsIncluded} fictional health systems · Latest quarter{' '}
            <span className="font-mono-num font-medium text-slate-700">{latestQ}</span> · {k.observationsCount.toLocaleString()} observations
          </p>
        </div>
      </div>

      {/* 5 Clean Institutional KPI Cards (each with definition, unit, date range, source) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-col justify-between"
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {card.label}
              </div>
              <div className={`text-2xl font-bold font-mono-num tracking-tight mt-2 ${card.tone}`}>
                {card.value}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">{card.unit}</div>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-0.5">
              <p className="text-[11px] text-slate-600 leading-snug">{card.definition}</p>
              <p className="text-[10.5px] text-slate-400 font-mono-num">
                {card.period} · {card.source}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Primary Visual Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <EChartBox
            title="System Pressure Trajectory (ICU, Urgent Care & Elective Backlog)"
            subtitle={aggLabel}
            unit="% / weeks"
            period={`2018 Q1 – ${latestQ}`}
            option={trendOption}
            height={300}
          />
        </div>
        <div className="lg:col-span-4">
          <EChartBox
            title="Pandemic Elective Recovery Classification"
            subtitle="2024 vs 2019 baseline & 2023→24 trend"
            unit="country count"
            period="2019 – 2024"
            option={recoveryBarOption}
            height={300}
          />
        </div>
      </div>

      {/* Evidence-Backed Alerts & Verified Evidence Registry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 bg-white border border-slate-200/80 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <AlertCircle className="w-4 h-4 text-amber-700" />
            <h3 className="text-[14px] font-semibold text-slate-900">
              Evidence-Backed System Alerts
            </h3>
          </div>
          <ul className="space-y-3">
            {evidence.pandemicImpact.recoverySummary.map((line, idx) => (
              <li
                key={idx}
                className="text-[12.5px] text-slate-600 leading-relaxed pl-3 border-l-2 border-slate-200"
              >
                {line}
              </li>
            ))}
          </ul>
          <p className="text-[10.5px] text-slate-400 mt-4 pt-3 border-t border-slate-100">
            Generated deterministically from active filter scope; zero hardcoded summaries.
          </p>
        </section>

        <section className="lg:col-span-8 bg-white border border-slate-200/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-[14px] font-semibold text-slate-900">
                Verified Challenge Evidence Registry
              </h3>
              <p className="text-[12px] text-slate-500">
                Reproducible analytical records with sample size, calculation method, and limitations.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {evidence.evidenceRegistry.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-mono-num font-semibold text-[#0F4C81]">
                      {ev.id}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">{ev.domain}</span>
                  </div>
                  <p className="text-[13px] font-semibold text-slate-900 mt-0.5">{ev.title}</p>
                  <p className="text-[12px] text-slate-600 mt-0.5 leading-relaxed">{ev.finding}</p>
                  <p className="text-[10.5px] text-slate-400 mt-1 font-mono-num">
                    n = {ev.sampleSize.toLocaleString()} · {ev.timePeriod} · {ev.sourceTable}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(ev.linkedSection)}
                  className="shrink-0 self-start text-[11.5px] font-medium text-[#0F4C81] hover:text-[#0B3B64] inline-flex items-center gap-1 cursor-pointer"
                >
                  Inspect
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
