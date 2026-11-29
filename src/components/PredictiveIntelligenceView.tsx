import { useEffect, useState } from 'react';
import type { EChartsOption } from 'echarts';
import type {
  CountryRow,
  HealthSystemRow,
  PredictiveSuitePayload,
  ScopedForecastSeries,
} from '../engine/types';
import { api } from '../lib/api';
import { EChartBox } from './EChartBox';

interface PredictiveIntelligenceViewProps {
  predictive: PredictiveSuitePayload | null;
  countries: CountryRow[];
  systems: HealthSystemRow[];
}

type TargetKey =
  | 'icu_occupancy_pct'
  | 'ed_4hr_pct'
  | 'elective_wait_weeks'
  | 'vacancy_rate_pct';

export function PredictiveIntelligenceView({
  predictive,
  countries,
  systems,
}: PredictiveIntelligenceViewProps) {
  const [target, setTarget] = useState<TargetKey>('icu_occupancy_pct');
  const [selectedIso3, setSelectedIso3] = useState<string>('ALL');
  const [selectedSystemId, setSelectedSystemId] = useState<string>('');
  const [scopedSeries, setScopedSeries] = useState<ScopedForecastSeries | null>(null);
  const [loadingForecast, setLoadingForecast] = useState(false);

  const countrySystems =
    selectedIso3 === 'ALL'
      ? []
      : systems.filter(
          (s) =>
            countries.find((c) => c.iso3 === selectedIso3)?.country_id === s.country_id,
        );

  useEffect(() => {
    let active = true;
    setLoadingForecast(true);
    api
      .scopedForecast({
        target,
        iso3: selectedIso3,
        systemId: selectedSystemId ? Number(selectedSystemId) : undefined,
      })
      .then((res) => {
        if (active) setScopedSeries(res);
      })
      .catch(() => {
        if (active) setScopedSeries(null);
      })
      .finally(() => {
        if (active) setLoadingForecast(false);
      });
    return () => {
      active = false;
    };
  }, [target, selectedIso3, selectedSystemId]);

  if (!predictive) {
    return (
      <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center text-sm text-slate-500">
        Loading chronologically validated predictive models...
      </div>
    );
  }

  const activeRegReport =
    target === 'icu_occupancy_pct'
      ? predictive.icuModel
      : target === 'ed_4hr_pct'
      ? predictive.ed4hrModel
      : target === 'elective_wait_weeks'
      ? predictive.electiveWaitModel
      : predictive.workforceVacancyModel;

  const forecastOption: EChartsOption = {
    grid: { left: 50, right: 20, top: 32, bottom: 32 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      data: scopedSeries?.points.map((p) => p.period) ?? [],
      axisLabel: { fontSize: 10, color: '#64748B', interval: target === 'vacancy_rate_pct' ? 0 : 3 },
    },
    yAxis: {
      type: 'value',
      name: scopedSeries?.unit ?? '',
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { fontSize: 10, color: '#64748B' },
    },
    series: [
      {
        name: 'Observed Actual',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 2.3, color: '#0F172A' },
        itemStyle: { color: '#0F172A' },
        data: scopedSeries?.points.map((p) => p.actual) ?? [],
      },
      {
        name: 'Model Prediction / Forecast',
        type: 'line',
        smooth: 0.2,
        lineStyle: { width: 2.2, type: 'dashed', color: '#0F4C81' },
        itemStyle: { color: '#0F4C81' },
        data: scopedSeries?.points.map((p) => p.predicted) ?? [],
      },
      {
        name: '80% Upper Bound (Test RMSE)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 1, type: 'dotted', color: '#94A3B8' },
        itemStyle: { color: '#94A3B8' },
        data: scopedSeries?.points.map((p) => p.upper80) ?? [],
      },
      {
        name: '80% Lower Bound (Test RMSE)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 1, type: 'dotted', color: '#94A3B8' },
        itemStyle: { color: '#94A3B8' },
        data: scopedSeries?.points.map((p) => p.lower80) ?? [],
      },
    ],
  };

  const clf = predictive.workforceClassifier;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Predictive Healthcare Intelligence & Model Governance
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Five chronologically validated models across quarterly hospital metrics and annual Q4 workforce surveys. Forecasts are projections, not clinical guarantees.
        </p>
      </div>

      {/* Interactive Scope & Target Selector */}
      <div className="bg-white border border-slate-200/80 rounded-xl px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              ['icu_occupancy_pct', 'ICU Pressure (Quarterly)'],
              ['ed_4hr_pct', 'ED 4-Hour % (Quarterly)'],
              ['elective_wait_weeks', 'Elective Wait (Quarterly)'],
              ['vacancy_rate_pct', 'Workforce Vacancy (Annual Q4)'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTarget(k)}
              className={`h-8 px-3 text-[12px] font-medium rounded-md transition-colors cursor-pointer ${
                target === k
                  ? 'bg-[#0F4C81] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <select
            aria-label="Forecast country scope"
            className="h-8 px-2.5 text-[12px] bg-white border border-slate-200 rounded-md text-slate-700"
            value={selectedIso3}
            onChange={(e) => {
              setSelectedIso3(e.target.value);
              setSelectedSystemId('');
            }}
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

          {countrySystems.length > 0 && (
            <select
              aria-label="Forecast health system drill-down"
              className="h-8 px-2.5 text-[12px] bg-white border border-slate-200 rounded-md text-slate-700"
              value={selectedSystemId}
              onChange={(e) => setSelectedSystemId(e.target.value)}
            >
              <option value="">All {countrySystems.length} country systems</option>
              {countrySystems.map((s) => (
                <option key={s.system_id} value={s.system_id}>
                  {s.system_code} · {s.system_name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Forecast Chart + Selected Model Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <EChartBox
            title={`${activeRegReport.title} — ${scopedSeries?.scopeLabel ?? ''}`}
            subtitle={loadingForecast ? 'Computing forecast...' : scopedSeries?.cautionNote}
            unit={scopedSeries?.unit}
            period={`Train: ${activeRegReport.trainPeriod} · Test: ${activeRegReport.testPeriod}`}
            option={forecastOption}
            height={320}
          />
        </div>

        <section className="lg:col-span-4 bg-white border border-slate-200/80 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-num font-semibold text-[#0F4C81]">
                {activeRegReport.modelId}
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                  activeRegReport.metrics.beatsBestBaseline
                    ? 'bg-teal-50 text-teal-800'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                {activeRegReport.metrics.beatsBestBaseline ? 'Beats Baselines' : 'Baseline Preferred'}
              </span>
            </div>
            <p className="text-[12px] text-slate-600 mt-2">{activeRegReport.algorithm}</p>

            <div className="grid grid-cols-2 gap-3 mt-4">
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-[10.5px] uppercase text-slate-400 font-semibold">Held-Out Test MAE</div>
                <div className="text-lg font-bold font-mono-num text-slate-900 mt-0.5">
                  {activeRegReport.metrics.testMae}
                </div>
                <div className="text-[10.5px] text-slate-500 font-mono-num">
                  RMSE {activeRegReport.metrics.testRmse} · R² {activeRegReport.metrics.testR2}
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-[10.5px] uppercase text-slate-400 font-semibold">Persistence Baseline</div>
                <div className="text-lg font-bold font-mono-num text-slate-700 mt-0.5">
                  {activeRegReport.metrics.baselineTestMae}
                </div>
                <div className="text-[10.5px] text-slate-500 font-mono-num">
                  {activeRegReport.metrics.seasonalBaselineTestMae !== undefined
                    ? `Seasonal (t-4): ${activeRegReport.metrics.seasonalBaselineTestMae}`
                    : `MAPE: ${activeRegReport.metrics.testMapePct ?? 'N/A'}%`}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Standardized Feature Weights
              </div>
              <div className="space-y-1.5">
                {activeRegReport.featureWeights.map((fw) => (
                  <div key={fw.feature} className="flex items-center justify-between text-[11.5px]">
                    <span className="text-slate-600 truncate pr-2">{fw.feature}</span>
                    <span className="font-mono-num font-medium text-slate-900">
                      {fw.standardizedCoef >= 0 ? '+' : ''}
                      {fw.standardizedCoef}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
            {activeRegReport.limitations.map((l, idx) => (
              <p key={idx}>• {l}</p>
            ))}
          </div>
        </section>
      </div>

      {/* Model 5: Workforce Burnout Risk Classifier */}
      <section className="bg-white border border-slate-200/80 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">{clf.title}</h3>
            <p className="text-[12px] text-slate-500 mt-0.5">{clf.targetDefinition}</p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded bg-amber-50 text-amber-800">
            {clf.metrics.beatsBaselineOnF1 ? 'Beats Persistence F1' : 'Persistence F1 Higher — Retained for Risk Ranking'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 mt-4">
          <div className="bg-slate-50 rounded-lg p-3">
            <div className="text-[10.5px] uppercase text-slate-400">Precision</div>
            <div className="text-base font-bold font-mono-num mt-0.5">{clf.metrics.precision}</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-3">
            <div className="text-[10.5px] uppercase text-slate-400">Recall</div>
            <div className="text-base font-bold font-mono-num mt-0.5">{clf.metrics.recall}</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-3">
            <div className="text-[10.5px] uppercase text-slate-400">Test F1</div>
            <div className="text-base font-bold font-mono-num mt-0.5">{clf.metrics.f1}</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-3">
            <div className="text-[10.5px] uppercase text-slate-400">Baseline F1</div>
            <div className="text-base font-bold font-mono-num text-slate-700 mt-0.5">{clf.metrics.baselineF1}</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-3">
            <div className="text-[10.5px] uppercase text-slate-400">ROC-AUC</div>
            <div className="text-base font-bold font-mono-num text-[#0F4C81] mt-0.5">{clf.metrics.rocAuc}</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-3">
            <div className="text-[10.5px] uppercase text-slate-400">Class Positive %</div>
            <div className="text-base font-bold font-mono-num mt-0.5">{clf.positiveRateTestPct}%</div>
          </div>
        </div>

        <div className="mt-4 text-[11.5px] text-slate-600 flex flex-wrap gap-6">
          <span className="font-mono-num">
            Confusion Matrix (2023–2024 Holdout, n={clf.testSamples}): TP={clf.metrics.confusionMatrix.tp}, FP={clf.metrics.confusionMatrix.fp}, TN={clf.metrics.confusionMatrix.tn}, FN={clf.metrics.confusionMatrix.fn}
          </span>
        </div>
      </section>

      {/* Model Governance Registry */}
      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-[14px] font-semibold text-slate-900">
            Model Governance Registry ({predictive.modelRegistry.length} Models)
          </h3>
          <p className="text-[12px] text-slate-500">
            {predictive.validationProtocol}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4">Model ID & Target</th>
                <th className="py-2.5 px-3">Cadence</th>
                <th className="py-2.5 px-3">Train / Eval Window</th>
                <th className="py-2.5 px-3 text-right">Model Metric</th>
                <th className="py-2.5 px-3 text-right">Best Baseline</th>
                <th className="py-2.5 px-4">Governance Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {predictive.modelRegistry.map((m) => (
                <tr key={m.modelId} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4">
                    <div className="font-mono-num font-semibold text-slate-900">{m.modelId}</div>
                    <div className="text-[11px] text-slate-500">{m.target} · v{m.version}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{m.cadence}</td>
                  <td className="py-2.5 px-3 text-[11.5px] text-slate-600">
                    <div>{m.trainPeriod}</div>
                    <div className="text-slate-400">Eval: {m.evaluationPeriod}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                    {m.modelMetricValue}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-600">
                    {m.baselineMetricValue}
                  </td>
                  <td className="py-2.5 px-4 max-w-xs">
                    <span
                      className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded ${
                        m.status === 'validated_candidate'
                          ? 'bg-teal-50 text-teal-800'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {m.status === 'validated_candidate' ? 'Validated Candidate' : 'Baseline Preferred'}
                    </span>
                    <div className="text-[11px] text-slate-500 mt-1">{m.statusExplanation}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
