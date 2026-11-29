import type { EChartsOption } from 'echarts';
import type { AnalyticsPayload } from '../engine/types';
import type { EvidenceIntelligencePayload } from '../engine/evidenceEngine';
import { EChartBox } from './EChartBox';
import { EmptyFilterState } from './GlobalFilterBar';

interface WorkforceIntelligenceViewProps {
  analytics: AnalyticsPayload | null;
  evidence: EvidenceIntelligencePayload | null;
  onResetFilters: () => void;
}

export function WorkforceIntelligenceView({
  analytics,
  evidence,
  onResetFilters,
}: WorkforceIntelligenceViewProps) {
  if (!analytics || !evidence || analytics.kpis.observationsCount === 0) {
    return <EmptyFilterState onReset={onResetFilters} />;
  }

  const wf = evidence.workforce;
  const corr = wf.vacancyBurnoutCorrelation;
  const scatter = analytics.workforce.scatterSample;

  const annualOption: EChartsOption = {
    grid: { left: 46, right: 46, top: 30, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: wf.annualBurnoutTrend.map((y) => String(y.year)),
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Burnout',
        min: 30,
        max: 80,
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
      {
        type: 'value',
        name: 'Vacancy %',
        min: 0,
        max: 25,
        splitLine: { show: false },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
    ],
    series: [
      {
        name: 'Burnout (Pop-Weighted)',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 2.4, color: '#BE123C' },
        itemStyle: { color: '#BE123C' },
        data: wf.annualBurnoutTrend.map((y) => y.burnoutPopWeighted),
      },
      {
        name: 'Burnout (Simple Mean)',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 1.8, type: 'dashed', color: '#0F4C81' },
        itemStyle: { color: '#0F4C81' },
        data: wf.annualBurnoutTrend.map((y) => y.burnoutSimpleMean),
      },
      {
        name: 'Vacancy % (Pop-Weighted)',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 22,
        itemStyle: { color: 'rgba(15,118,110,0.3)', borderRadius: [3, 3, 0, 0] },
        data: wf.annualBurnoutTrend.map((y) => y.vacancyPopWeighted),
      },
    ],
  };

  const scatterOption: EChartsOption = {
    grid: { left: 48, right: 20, top: 24, bottom: 36 },
    tooltip: {
      trigger: 'item',
      formatter: (params: unknown) => {
        const p = params as { data?: [number, number, string, string, number] };
        const d = p.data;
        if (!d) return '';
        return `<strong>${d[2]}</strong> (${d[3]}, ${d[4]})<br/>Vacancy: ${d[0]}% · Burnout: ${d[1]}`;
      },
    },
    xAxis: {
      type: 'value',
      name: 'Vacancy Rate (%)',
      nameLocation: 'middle',
      nameGap: 24,
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    yAxis: {
      type: 'value',
      name: 'Burnout (0–100)',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      {
        type: 'scatter',
        symbolSize: 6,
        itemStyle: { color: 'rgba(15,76,129,0.55)' },
        data: scatter.map((s) => [
          s.vacancy_rate_pct,
          s.burnout_index,
          s.system_code,
          s.country_name,
          s.survey_year,
        ]),
      },
    ],
  };

  const ukEuVacOption: EChartsOption = {
    grid: { left: 46, right: 20, top: 30, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: wf.ukVsEuVacancyAnnual.map((u) => String(u.year)),
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: {
      type: 'value',
      name: 'Vacancy %',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      { name: 'United Kingdom', type: 'bar', barMaxWidth: 20, itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] }, data: wf.ukVsEuVacancyAnnual.map((u) => u.ukVacancyPct) },
      { name: 'EU Simple Country Mean', type: 'bar', barMaxWidth: 20, itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] }, data: wf.ukVsEuVacancyAnnual.map((u) => u.euSimpleVacancyPct) },
      { name: 'EU Pop-Weighted', type: 'line', smooth: 0.2, lineStyle: { width: 2, color: '#B45309' }, itemStyle: { color: '#B45309' }, data: wf.ukVsEuVacancyAnnual.map((u) => u.euPopWeightedVacancyPct) },
    ],
  };

  const staffingOption: EChartsOption = {
    grid: { left: 48, right: 48, top: 32, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: analytics.workforce.annualTrend.map((y) => String(y.year)),
      axisLabel: { fontSize: 11, color: '#475569' },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Per 1,000',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
      {
        type: 'value',
        name: 'Intl %',
        splitLine: { show: false },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
    ],
    series: [
      {
        name: 'Doctors / 1,000',
        type: 'bar',
        barMaxWidth: 18,
        itemStyle: { color: '#0F4C81', borderRadius: [3, 3, 0, 0] },
        data: analytics.workforce.annualTrend.map((y) => y.doctors_per_1000),
      },
      {
        name: 'Nurses / 1,000',
        type: 'bar',
        barMaxWidth: 18,
        itemStyle: { color: '#0F766E', borderRadius: [3, 3, 0, 0] },
        data: analytics.workforce.annualTrend.map((y) => y.nurses_per_1000),
      },
      {
        name: 'International Recruitment (%)',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.2,
        lineStyle: { width: 2.2, color: '#B45309' },
        itemStyle: { color: '#B45309' },
        data: analytics.workforce.annualTrend.map((y) => y.international_recruit_pct),
      },
    ],
  };

  const ukPost = wf.ukPost2022BurnoutVsHighIncome;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Workforce & Burnout Intelligence (Annual Q4 Survey)
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Annual Q4 staffing density, vacancy rates, burnout trajectory, UK vs EU comparisons, and statistical association diagnostics.
        </p>
      </div>

      {/* 4 Focused Workforce Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Peak Burnout Year</div>
          <div className="text-2xl font-bold font-mono-num text-rose-700 mt-1.5">
            {wf.peakBurnoutYear ?? 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            Peak index: <span className="font-mono-num font-medium text-slate-700">{wf.peakBurnoutValue ?? 'N/A'}</span> / 100
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Vacancy ↔ Burnout (r / ρ)</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1.5">
            {corr.pearsonR ?? 'N/A'} / {corr.spearmanRho ?? 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1 font-mono-num">
            {corr.pValueDisplay} · n = {corr.sampleSize.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">UK Post-2022 Burnout Shift</div>
          <div className="text-2xl font-bold font-mono-num text-slate-900 mt-1.5">
            {ukPost.ukChange2022To2024 !== null ? `${ukPost.ukChange2022To2024 >= 0 ? '+' : ''}${ukPost.ukChange2022To2024}` : 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            2022 ({ukPost.uk2022Burnout ?? 'N/A'}) → 2024 ({ukPost.uk2024Burnout ?? 'N/A'})
          </div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Other High-Income (2022→24)</div>
          <div className="text-2xl font-bold font-mono-num text-teal-700 mt-1.5">
            {ukPost.otherHighIncomeChange2022To2024 !== null
              ? `${ukPost.otherHighIncomeChange2022To2024 >= 0 ? '+' : ''}${ukPost.otherHighIncomeChange2022To2024}`
              : 'N/A'}
          </div>
          <div className="text-[11.5px] text-slate-500 mt-1">
            {ukPost.otherHighIncomeCountriesCount} peer nations ({ukPost.otherHighIncome2022Simple ?? 'N/A'} → {ukPost.otherHighIncome2024Simple ?? 'N/A'})
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title="Annual Workforce Burnout & Vacancy Trajectory"
          subtitle="Q4 survey observations across active geographic scope"
          unit="0–100 index · %"
          period="2018 – 2024 (Annual Q4)"
          option={annualOption}
          height={285}
        />
        <EChartBox
          title="Vacancy Rate vs Burnout Index Association"
          subtitle={corr.caveat}
          unit="% vs 0–100"
          period={`n = ${corr.sampleSize.toLocaleString()} region-year pairs`}
          option={scatterOption}
          height={285}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6">
          <EChartBox
            title="United Kingdom vs EU Annual Clinical Vacancy Rate"
            subtitle="Annual Q4 survey comparison (simple country mean vs pop-weighted EU)"
            unit="%"
            period="2018 – 2024"
            option={ukEuVacOption}
            height={270}
          />
        </div>

        <section className="lg:col-span-6 bg-white border border-slate-200/80 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-[14px] font-semibold text-slate-900">
              Highest Dual-Stress Fictional Systems (Latest Q4)
            </h3>
            <p className="text-[12px] text-slate-500">
              Systems exhibiting simultaneous elevated vacancy and burnout stress.
            </p>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 px-4">System</th>
                  <th className="py-2 px-3">Country</th>
                  <th className="py-2 px-3 text-right">Vacancy %</th>
                  <th className="py-2 px-4 text-right">Burnout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.workforce.highRiskRegionsLatest.slice(0, 8).map((r) => (
                  <tr key={r.system_id} className="hover:bg-slate-50/70">
                    <td className="py-2 px-4 font-mono-num text-[#0F4C81] font-medium">{r.system_code}</td>
                    <td className="py-2 px-3 text-slate-700">{r.country_name}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.vacancy_rate_pct}%</td>
                    <td className="py-2 px-4 text-right font-mono-num font-semibold text-rose-700">{r.burnout_index}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <EChartBox
        title="Clinical Staffing Density (Doctors & Nurses / 1,000) & International Recruitment Share"
        subtitle="Annual Q4 survey observations across active geographic scope (never interpolated across Q1–Q3)"
        unit="per 1,000 · %"
        period="2018 – 2024 (Annual Q4)"
        option={staffingOption}
        height={265}
      />
    </div>
  );
}
