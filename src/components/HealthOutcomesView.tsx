import type { EChartsOption } from 'echarts';
import type { AnalyticsPayload } from '../engine/types';
import type { EvidenceIntelligencePayload } from '../engine/evidenceEngine';
import { EChartBox } from './EChartBox';
import { EmptyFilterState } from './GlobalFilterBar';

interface HealthOutcomesViewProps {
  analytics: AnalyticsPayload | null;
  evidence: EvidenceIntelligencePayload | null;
  onResetFilters: () => void;
}

const LINE_COLORS = ['#0F4C81', '#0F766E', '#B45309', '#6366F1', '#BE123C', '#475569'];

export function HealthOutcomesView({
  analytics,
  evidence,
  onResetFilters,
}: HealthOutcomesViewProps) {
  if (!evidence || evidence.observationsIncluded === 0) {
    return <EmptyFilterState onReset={onResetFilters} />;
  }

  const out = evidence.healthOutcomes;
  const sp = evidence.spending;
  const wholeSp = sp.wholePeriodUkVsEu;
  const qSeries = analytics?.pandemicShock.quarterlySeries ?? [];
  const years = out.cvdByWhoRegionAnnual[0]?.yearly.map((y) => String(y.year)) ?? [];

  const cvdOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 38, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 10.5, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: years, axisLabel: { fontSize: 11, color: '#475569' } },
    yAxis: {
      type: 'value',
      name: '% (Crude)',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: out.cvdByWhoRegionAnnual.map((reg, i) => ({
      name: `${reg.who_region.replace(' Region', '')} (${reg.countriesCount})`,
      type: 'line',
      smooth: 0.2,
      lineStyle: { width: 2, color: LINE_COLORS[i % LINE_COLORS.length] },
      itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
      data: reg.yearly.map((y) => y.valuePct),
    })),
  };

  const diabetesOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 38, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 10.5, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: years, axisLabel: { fontSize: 11, color: '#475569' } },
    yAxis: {
      type: 'value',
      name: '% (Age-Adj)',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: out.diabetesByWhoRegionAnnual.map((reg, i) => ({
      name: `${reg.who_region.replace(' Region', '')} (${reg.countriesCount})`,
      type: 'line',
      smooth: 0.2,
      lineStyle: { width: 2, color: LINE_COLORS[i % LINE_COLORS.length] },
      itemStyle: { color: LINE_COLORS[i % LINE_COLORS.length] },
      data: reg.yearly.map((y) => y.valuePct),
    })),
  };

  const cancerOption: EChartsOption = {
    grid: { left: 54, right: 20, top: 30, bottom: 32 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: out.cancerIncidenceByIncomeGroup.map((c) => `${c.income_group.replace(' income', '')} (${c.countriesCount})`),
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: {
      type: 'value',
      name: 'Cases / 100k',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      {
        name: 'Simple Country Mean',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
        data: out.cancerIncidenceByIncomeGroup.map((c) => c.simpleCountryMeanPer100k),
      },
      {
        name: 'Population-Weighted Mean',
        type: 'bar',
        barMaxWidth: 24,
        itemStyle: { color: '#94A3B8', borderRadius: [4, 4, 0, 0] },
        data: out.cancerIncidenceByIncomeGroup.map((c) => c.popWeightedMeanPer100k),
      },
    ],
  };

  const spendingOption: EChartsOption = {
    grid: { left: 58, right: 20, top: 32, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: sp.ukVsEuAnnual.map((u) => String(u.year)),
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: {
      type: 'value',
      name: 'USD / capita',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      {
        name: 'United Kingdom (USD)',
        type: 'bar',
        barMaxWidth: 18,
        itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
        data: sp.ukVsEuAnnual.map((u) => u.ukSpendUsd),
      },
      {
        name: 'EU Simple Country Mean (USD)',
        type: 'bar',
        barMaxWidth: 18,
        itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
        data: sp.ukVsEuAnnual.map((u) => u.euSimpleCountryMeanUsd),
      },
      {
        name: 'EU Pop-Weighted Mean (USD)',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 2.2, color: '#B45309' },
        itemStyle: { color: '#B45309' },
        data: sp.ukVsEuAnnual.map((u) => u.euPopWeightedMeanUsd),
      },
    ],
  };

  const mortRespOption: EChartsOption = {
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
        name: 'Deaths/1k',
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
        name: 'Crude Mortality (/1,000)',
        type: 'line',
        smooth: 0.25,
        lineStyle: { width: 2.2, color: '#334155' },
        itemStyle: { color: '#334155' },
        data: qSeries.map((q) => q.mortality_per_1000),
      },
      {
        name: 'Respiratory Illness (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.25,
        lineStyle: { width: 2.2, color: '#BE123C' },
        itemStyle: { color: '#BE123C' },
        data: qSeries.map((q) => q.respiratory_illness_pct),
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Health Outcomes & Health Spending
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          WHO-region chronic disease trends, recorded cancer incidence across income tiers, crude mortality & respiratory presentations, and UK vs EU per-capita expenditure (whole-period & annual).
        </p>
      </div>

      {/* Whole-Period UK vs EU Spending Comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            UK Whole-Period Spend ({wholeSp.periodLabel})
          </div>
          <div className="text-2xl font-bold font-mono-num text-[#0F4C81] mt-1.5">
            ${wholeSp.ukSpendUsd?.toLocaleString() ?? 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            USD per capita/year (matched 2018–2024 window)
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            EU Simple Country Mean ({wholeSp.euCountriesIncluded} States)
          </div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1.5">
            ${wholeSp.euSimpleCountryMeanUsd?.toLocaleString() ?? 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1 font-mono-num">
            UK vs EU simple: {wholeSp.ukMinusEuSimpleUsd !== null ? `${wholeSp.ukMinusEuSimpleUsd >= 0 ? '+' : ''}$${wholeSp.ukMinusEuSimpleUsd.toLocaleString()}` : 'N/A'} ({wholeSp.ukRatioToEuSimplePct ?? 'N/A'}%)
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            EU Population-Weighted Mean
          </div>
          <div className="text-2xl font-bold font-mono-num text-teal-700 mt-1.5">
            ${wholeSp.euPopWeightedMeanUsd?.toLocaleString() ?? 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1 font-mono-num">
            UK vs EU pop-wtd: {wholeSp.ukMinusEuPopWeightedUsd !== null ? `${wholeSp.ukMinusEuPopWeightedUsd >= 0 ? '+' : ''}$${wholeSp.ukMinusEuPopWeightedUsd.toLocaleString()}` : 'N/A'} ({wholeSp.ukRatioToEuPopWeightedPct ?? 'N/A'}%)
          </div>
        </div>
      </div>

      {/* Rate Alignment Warning */}
      <div className="bg-white border border-slate-200/80 rounded-xl px-4 py-3 text-[12px] text-slate-600 leading-relaxed">
        <strong className="text-slate-900">Epidemiological Rate Alignment: </strong>
        {out.rateDefinitionWarning}
      </div>

      {/* CVD & Diabetes by WHO Region */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title="Cardiovascular Disease Prevalence by WHO Region (Crude)"
          subtitle="All-age crude prevalence — reflects demographic age profile alongside disease burden"
          unit="%"
          period="2018 – 2024"
          option={cvdOption}
          height={285}
        />
        <EChartBox
          title="Diabetes Prevalence by WHO Region (Age-Adjusted 20–79)"
          subtitle="Age-adjusted comparative adult prevalence; do not directly equate with crude CVD"
          unit="%"
          period="2018 – 2024"
          option={diabetesOption}
          height={285}
        />
      </div>

      {/* Cancer Incidence + UK vs EU Spending */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title={`Recorded Cancer Incidence by Income Group (${out.cancerHighVsLowRatio ?? 'N/A'}× High vs Low)`}
          subtitle={out.cancerIncidenceCaveat}
          unit="recorded cases / 100,000"
          period="2018 Q1 – 2024 Q4"
          option={cancerOption}
          height={285}
        />
        <EChartBox
          title="UK vs EU Annual Per-Capita Health Spending"
          subtitle={sp.aggregationDisclosure}
          unit="USD / capita / year"
          period="2018 – 2024 (matched calendar years)"
          option={spendingOption}
          height={285}
        />
      </div>

      {qSeries.length > 0 && (
        <EChartBox
          title="Crude All-Cause Mortality (/1,000) & Respiratory Illness Presentation (%)"
          subtitle="Note: Mortality per 1,000 is crude (not age-standardized) and reflects population age distribution alongside acute respiratory waves."
          unit="deaths / 1,000 · %"
          period="2018 Q1 – 2024 Q4"
          option={mortRespOption}
          height={265}
        />
      )}
    </div>
  );
}
