import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import { api, type EvidenceReportResponse } from '../lib/api';
import { downloadJsonFile, type SavedScenarioItem } from '../lib/scenarioStore';
import { EChartBox } from './EChartBox';

interface ExecutiveReportsViewProps {
  savedScenarios: SavedScenarioItem[];
}

export function ExecutiveReportsView({ savedScenarios }: ExecutiveReportsViewProps) {
  const [report, setReport] = useState<EvidenceReportResponse | null>(null);
  const [mode, setMode] = useState<'executive' | 'technical'>('executive');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .report()
      .then(setReport)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load report.'));
  }, []);

  if (error) {
    return <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-800">{error}</div>;
  }

  if (!report) {
    return (
      <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center text-sm text-slate-500">
        Assembling verified executive decision brief...
      </div>
    );
  }

  const optScenarios = savedScenarios.filter((s) => s.module === 'optimizer' || s.module === 'futuresim');
  const supplyScenarios = savedScenarios.filter((s) => s.module === 'supplyguard');
  const greenScenarios = savedScenarios.filter((s) => s.module === 'greencare');
  const qSeries = report.quarterlySeries ?? [];
  const resSummary = report.resilienceSummary;

  const trajectoryChartOption: EChartsOption = {
    grid: { left: 46, right: 44, top: 30, bottom: 28 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 10.5, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: qSeries.map((q) => q.year_quarter),
      axisLabel: { fontSize: 9.5, color: '#64748B', interval: 3 },
    },
    yAxis: [
      {
        type: 'value',
        name: '%',
        min: 50,
        max: 95,
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { fontSize: 9.5, color: '#64748B' },
      },
      {
        type: 'value',
        name: 'Wait (w)',
        splitLine: { show: false },
        axisLabel: { fontSize: 9.5, color: '#64748B' },
      },
    ],
    series: [
      {
        name: 'ICU Occupancy %',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 2, color: '#0F4C81' },
        itemStyle: { color: '#0F4C81' },
        data: qSeries.map((q) => q.icu_occupancy_pct),
      },
      {
        name: 'ED 4-Hour %',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 2, color: '#0F766E' },
        itemStyle: { color: '#0F766E' },
        data: qSeries.map((q) => q.ed_4hr_pct),
      },
      {
        name: 'Elective Wait (wks)',
        type: 'line',
        yAxisIndex: 1,
        smooth: 0.2,
        lineStyle: { width: 2, type: 'dashed', color: '#B45309' },
        itemStyle: { color: '#B45309' },
        data: qSeries.map((q) => q.elective_wait_weeks),
      },
    ],
  };

  const phaseResilienceOption: EChartsOption = resSummary
    ? {
        grid: { left: 46, right: 18, top: 30, bottom: 28 },
        legend: { top: 0, right: 0, textStyle: { fontSize: 10.5, color: '#64748B' } },
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: {
          type: 'category',
          data: resSummary.phaseGlobalSummary.map((p) => p.phase),
          axisLabel: { fontSize: 10, color: '#475569' },
        },
        yAxis: {
          type: 'value',
          name: '0–100',
          min: 0,
          max: 100,
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { fontSize: 9.5, color: '#64748B' },
        },
        series: [
          {
            name: 'Overall Resilience',
            type: 'bar',
            barMaxWidth: 26,
            itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
            data: resSummary.phaseGlobalSummary.map((p) => p.overallScore),
          },
          {
            name: 'Workforce Stability',
            type: 'bar',
            barMaxWidth: 26,
            itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
            data: resSummary.phaseGlobalSummary.map((p) => p.workforceStability),
          },
        ],
      }
    : {};

  return (
    <div className="space-y-6">
      {/* Controls Strip — Print/PDF lives solely in top header bar to avoid button duplication */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Executive Reporting & Decision Briefs
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Board-ready 15-section evidence brief with embedded charts, compiled exclusively from verified backend outputs and saved scenarios. Use Print / PDF in the top bar to export.
          </p>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('executive')}
            className={`px-3 py-1 text-[12px] font-semibold rounded-md cursor-pointer ${
              mode === 'executive' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Short Executive Brief
          </button>
          <button
            type="button"
            onClick={() => setMode('technical')}
            className={`px-3 py-1 text-[12px] font-semibold rounded-md cursor-pointer ${
              mode === 'technical' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Detailed Technical Report
          </button>
        </div>
      </div>

      {/* Structured Data Exports */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex flex-wrap items-center gap-2.5 no-print">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
          Structured Exports
        </span>
        <a
          href="/api/export/countries.csv"
          download
          className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 text-slate-700"
        >
          <Download className="w-3.5 h-3.5" /> Country Benchmarks (CSV)
        </a>
        <a
          href="/api/export/evidence.csv"
          download
          className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 text-slate-700"
        >
          <Download className="w-3.5 h-3.5" /> Evidence Registry (CSV)
        </a>
        <a
          href="/api/export/model-evaluation.json"
          download
          className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 text-slate-700"
        >
          <Download className="w-3.5 h-3.5" /> Model Evaluation (JSON)
        </a>
        <a
          href="/api/export/methodology-dictionary.json"
          download
          className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 text-slate-700"
        >
          <Download className="w-3.5 h-3.5" /> Methodology & Dictionary (JSON)
        </a>
        <button
          type="button"
          onClick={() =>
            downloadJsonFile('medpulse_saved_scenarios_export.json', {
              exportedAt: new Date().toISOString(),
              disclosure: report.disclosure,
              scenarios: savedScenarios,
            })
          }
          className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 text-slate-700 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Scenarios ({savedScenarios.length})
        </button>
      </div>

      {/* Printable 15-Section Board Report Document */}
      <article className="bg-white border border-slate-200/80 rounded-xl p-6 sm:p-8 space-y-6">
        {/* 1. Title & Scope */}
        <header className="pb-5 border-b border-slate-200">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[#0F4C81]">
            MEDPULSE AI · {mode === 'executive' ? 'Executive Decision Brief' : 'Detailed Technical Evidence Report'}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
            Healthcare System Resilience, Backlog & Resource Optimization Brief
          </h1>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-slate-500 mt-2 font-mono-num">
            <span>Scope: {report.kpis.countriesIncluded} countries · {report.kpis.regionsIncluded} fictional systems</span>
            <span>Dataset: v{report.datasetVersion.version} ({report.datasetVersion.label})</span>
            <span>Aggregation: {report.kpis.aggregationMethod}</span>
            <span>Generated: {new Date(report.generatedAt).toLocaleString()}</span>
          </div>
        </header>

        {/* 2. Executive Summary */}
        <section className="space-y-2 print-break-inside-avoid">
          <h3 className="text-[14px] font-bold text-slate-900">1–2. Executive Summary</h3>
          <p className="text-[13px] text-slate-700 leading-relaxed">
            Across {report.kpis.observationsCount.toLocaleString()} quarterly performance observations (2018 Q1–2024 Q4) and {report.workforce.sampleSize.toLocaleString()} annual Q4 workforce surveys, acute pandemic demand drove ICU occupancy from {report.pandemicShock.icuPreMean}% to {report.pandemicShock.icuAcuteMean}% (+{report.pandemicShock.icuChangePp} pp). While respiratory consultations normalized post-pandemic ({report.pandemicShock.respiratoryPostMean}%), urgent-care ED 4-hour access remains structurally below pre-pandemic levels ({report.pandemicShock.edPostMean}% vs {report.pandemicShock.edPreMean}%) and elective surgery wait times rose in {report.electiveBacklog.year2019Vs2021Summary.countriesIncreased} of {report.electiveBacklog.year2019Vs2021Summary.countriesEvaluated} countries between 2019 and 2021.
          </p>
        </section>

        {/* Embedded Executive Evidence Charts with Captions */}
        {qSeries.length > 0 && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 print-break-inside-avoid">
            <EChartBox
              title="Figure 1: Quarterly ICU Pressure, ED 4-Hour Access & Elective Wait Trajectory"
              subtitle="Population-weighted global trajectory (2018 Q1 – 2024 Q4)"
              unit="% · weeks"
              period="2018 Q1 – 2024 Q4"
              option={trajectoryChartOption}
              height={230}
            />
            {resSummary && (
              <EChartBox
                title="Figure 2: MEDPULSE Healthcare Resilience Score Across Pandemic Phases"
                subtitle="MEDPULSE analytical indicator (not an official WHO index); 4 equal-weighted operational pillars"
                unit="0–100 index"
                period="Pre → Post-Pandemic"
                option={phaseResilienceOption}
                height={230}
              />
            )}
          </section>
        )}

        {/* 3. Strongest Quantified Findings */}
        <section className="space-y-2.5 print-break-inside-avoid">
          <h3 className="text-[14px] font-bold text-slate-900">3. Five Strongest Quantified Findings</h3>
          <div className="space-y-2">
            {report.evidenceRegistry.slice(0, 5).map((f) => (
              <div key={f.id} className="border-l-2 border-[#0F4C81] pl-3.5 py-0.5">
                <div className="text-[12.5px] font-semibold text-slate-900">
                  {f.id} · {f.title} — <span className="font-mono-num text-[#0F4C81]">{f.numericResult}</span>
                </div>
                <p className="text-[12px] text-slate-600">{f.finding}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4 & 5. Capacity, Pandemic Impact & Elective Backlog */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5 print-break-inside-avoid">
          <div className="border border-slate-200/80 rounded-lg p-4 space-y-1.5">
            <h3 className="text-[13.5px] font-bold text-slate-900">4. Healthcare Capacity & Pandemic Impact</h3>
            <p className="text-[12px] text-slate-600 leading-relaxed">
              Pre-Pandemic ICU occupancy averaged {report.pandemicShock.icuPreMean}%, surging to {report.pandemicShock.icuAcuteMean}% during the Acute phase (+{report.pandemicShock.icuChangePp} pp / +{report.pandemicShock.icuRelativeChangePct}% relative). ED 4-hour compliance bottomed at {report.pandemicShock.edTroughValue}% in {report.pandemicShock.edTroughQuarter}. Acute excess mortality averaged {report.pandemicShock.excessMortalityAcuteMean} per 100k (2024 partial-year mean: {report.pandemicShock.excessMortality2024PartialMean} per 100k).
            </p>
          </div>
          <div className="border border-slate-200/80 rounded-lg p-4 space-y-1.5">
            <h3 className="text-[13.5px] font-bold text-slate-900">5. Elective Backlog & Service Performance</h3>
            <p className="text-[12px] text-slate-600 leading-relaxed">
              Between 2019 and 2021, waits rose in {report.electiveBacklog.year2019Vs2021Summary.countriesIncreased} countries and fell in {report.electiveBacklog.year2019Vs2021Summary.countriesDecreased}. Recovery classification (2024 vs 2019): {report.electiveBacklog.classCounts.Recovered ?? 0} Recovered, {report.electiveBacklog.classCounts.Improving ?? 0} Improving, {report.electiveBacklog.classCounts['Persistent Backlog'] ?? 0} Persistent Backlog, {report.electiveBacklog.classCounts.Worsening ?? 0} Worsening.
              {report.electiveBacklog.ukVsEu2024
                ? ` UK 2024 wait stood at ${report.electiveBacklog.ukVsEu2024.uk_wait_weeks}w vs EU ${report.electiveBacklog.ukVsEu2024.eu_wait_weeks}w (+${report.electiveBacklog.ukVsEu2024.uk_vs_2019_pct}% vs 2019).`
                : ''}
            </p>
          </div>
        </section>

        {/* 6 & 7. Workforce, Spending & Health Outcomes */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5 print-break-inside-avoid">
          <div className="border border-slate-200/80 rounded-lg p-4 space-y-1.5">
            <h3 className="text-[13.5px] font-bold text-slate-900">6. Workforce & Burnout (Annual Q4)</h3>
            <p className="text-[12px] text-slate-600 leading-relaxed">
              Burnout peaked in {report.workforce.peakBurnoutYear} at {report.workforce.peakBurnoutValue}/100. Across n={report.workforce.sampleSize.toLocaleString()} region-years, vacancy rate correlates with burnout at Pearson r = {report.workforce.pearsonR}, Spearman ρ = {report.workforce.spearmanRho} ({report.workforce.pValueDisplay}; correlational, not causal proof). Post-2022 UK burnout shifted {report.workforce.ukPost2022BurnoutChange} points vs {report.workforce.highIncomePost2022BurnoutChange} across high-income peers.
            </p>
          </div>
          <div className="border border-slate-200/80 rounded-lg p-4 space-y-1.5">
            <h3 className="text-[13.5px] font-bold text-slate-900">7. Spending & Health Outcomes</h3>
            <p className="text-[12px] text-slate-600 leading-relaxed">
              Whole-period (2018–2024) UK spend averaged ${report.spending.wholePeriodUkVsEu?.ukSpendUsd?.toLocaleString() ?? 'N/A'}/capita vs EU simple mean ${report.spending.wholePeriodUkVsEu?.euSimpleCountryMeanUsd?.toLocaleString() ?? 'N/A'} (EU pop-weighted: ${report.spending.wholePeriodUkVsEu?.euPopWeightedMeanUsd?.toLocaleString() ?? 'N/A'}). In {report.spending.latestYear}, UK spend was ${report.spending.ukVsEuAnnual[report.spending.ukVsEuAnnual.length - 1]?.ukSpendUsd?.toLocaleString() ?? 'N/A'}/capita. Recorded cancer incidence in High-Income countries is {report.outcomes.cancerHighVsLowRatio ?? 'N/A'}× Low-Income countries—reflecting screening, diagnostic capacity, and age structure rather than true underlying prevalence.
            </p>
          </div>
        </section>

        {/* 8. Predictive Intelligence */}
        <section className="space-y-2 print-break-inside-avoid">
          <h3 className="text-[14px] font-bold text-slate-900">8. Predictive Intelligence & Chronological Validation</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 px-2">Cadence</th>
                  <th className="py-2 px-2 text-right">Held-Out Metric</th>
                  <th className="py-2 px-2 text-right">Best Baseline</th>
                  <th className="py-2 pl-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.predictiveSummary.modelRegistry.map((m) => (
                  <tr key={m.modelId}>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-900">{m.modelId}</td>
                    <td className="py-1.5 px-2 text-slate-600">{m.cadence}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num font-semibold">{m.modelMetricValue}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num text-slate-600">{m.baselineMetricValue}</td>
                    <td className="py-1.5 pl-2 text-slate-700">{m.status === 'validated_candidate' ? 'Validated Candidate' : 'Baseline Preferred'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 9, 10, 11. Configured Scenarios */}
        <section className="space-y-3 print-break-inside-avoid">
          <h3 className="text-[14px] font-bold text-slate-900">9–11. Configured Optimization, SupplyGuard & GreenCare Scenarios</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[12px]">
            <div className="border border-slate-200/80 rounded-lg p-3.5">
              <div className="font-semibold text-slate-900 mb-1">9. Optimization / FutureSim</div>
              {optScenarios.length > 0 ? (
                optScenarios.slice(0, 3).map((s) => (
                  <p key={s.id} className="text-slate-600 mb-1">• <strong>{s.name}:</strong> {s.summary}</p>
                ))
              ) : (
                <p className="text-slate-500">No optimization or FutureSim scenarios saved yet. Save a scenario in Resource Optimization or FutureSim to embed it here.</p>
              )}
            </div>
            <div className="border border-slate-200/80 rounded-lg p-3.5">
              <div className="font-semibold text-slate-900 mb-1">10. SupplyGuard (User Assumptions)</div>
              {supplyScenarios.length > 0 ? (
                supplyScenarios.slice(0, 2).map((s) => (
                  <p key={s.id} className="text-slate-600 mb-1">• <strong>{s.name}:</strong> {s.summary}</p>
                ))
              ) : (
                <p className="text-slate-500">Not configured. No inventory data exists in the hackathon dataset.</p>
              )}
            </div>
            <div className="border border-slate-200/80 rounded-lg p-3.5">
              <div className="font-semibold text-slate-900 mb-1">11. GreenCare (User Assumptions)</div>
              {greenScenarios.length > 0 ? (
                greenScenarios.slice(0, 2).map((s) => (
                  <p key={s.id} className="text-slate-600 mb-1">• <strong>{s.name}:</strong> {s.summary}</p>
                ))
              ) : (
                <p className="text-slate-500">Not configured. No utility or emissions telemetry exists in the hackathon dataset.</p>
              )}
            </div>
          </div>
        </section>

        {/* 12. Recommended Governance & Operational Actions */}
        <section className="space-y-2 print-break-inside-avoid">
          <h3 className="text-[14px] font-bold text-slate-900">12. Evidence-Bounded Recommended Actions</h3>
          <ul className="space-y-1.5 text-[12.5px] text-slate-700 list-disc pl-5">
            <li>Prioritize staffed-bed capacity planning alongside physical bed counts; expanding beds without concurrent vacancy reduction cannot relieve critical-care bottlenecks.</li>
            <li>Target elective backlog clearance in countries classified as Persistent Backlog or Worsening using transparent theater throughput arithmetic paired with cancellation-rate tracking.</li>
            <li>Pair workforce retention audits with continuous burnout risk ranking (ROC-AUC {report.predictiveSummary.workforceClassifier.rocAuc}) while recognizing annual Q4 survey cadence limits.</li>
          </ul>
        </section>

        {/* 13. Methodology (Concise in Executive, Expanded in Technical) */}
        <section className="space-y-2 print-break-inside-avoid">
          <h3 className="text-[14px] font-bold text-slate-900">13. Methodology & Data Integrity</h3>
          <p className="text-[12px] text-slate-600 leading-relaxed">
            Star-schema integrity verified across {report.audit.tables.length} tables with {report.audit.foreignKeys.reduce((a, f) => a + f.orphanCount, 0)} foreign-key orphans. All predictive models enforce strict chronological train/test cutoffs with zero future leakage.
            {mode === 'technical'
              ? ` Efficiency benchmarking uses ${report.efficiency.methodology} (${report.efficiency.frontierCountries.length} global VRS frontier countries). ${resSummary?.methodologyNote ?? ''}`
              : ' Switch to Detailed Technical Report mode for full DEA Simplex and MEDPULSE Resilience Score methodology.'}
          </p>
        </section>

        {/* 14 & 15. Data Limitations & Mandatory Synthetic Disclosure */}
        <section className="space-y-1.5 pt-4 border-t border-slate-200 print-break-inside-avoid">
          <h3 className="text-[13px] font-bold text-slate-900">14–15. Data Limitations & Mandatory Synthetic Disclosure</h3>
          <ul className="text-[11.5px] text-slate-600 space-y-1 list-disc pl-5">
            {report.audit.methodologicalCaveats.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11.5px] text-slate-700 font-medium">
            {report.fullDisclosure}
          </div>
        </section>
      </article>
    </div>
  );
}
