import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Play, RotateCcw, Search, X } from 'lucide-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsFilter, AnalyticsPayload, CountrySnapshot } from '../engine/types';
import {
  DEFAULT_RESILIENCE_WEIGHTS,
  type ResilienceScorePayload,
  type ResilienceWeights,
} from '../engine/resilience';
import { api } from '../lib/api';
import { EChartBox } from './EChartBox';
import { EmptyFilterState } from './GlobalFilterBar';

interface GlobalIntelligenceViewProps {
  analytics: AnalyticsPayload | null;
  filter: AnalyticsFilter;
  onResetFilters: () => void;
  onSimulateInFutureSim: (iso3: string, systemId?: number | null) => void;
}

type SortKey =
  | 'resilience_score'
  | 'icu_occupancy_pct'
  | 'ed_4hr_pct'
  | 'elective_wait_weeks'
  | 'vacancy_rate_pct'
  | 'burnout_index'
  | 'health_spend_per_capita_usd'
  | 'efficiency_score';

const METRIC_DIRECTION: Record<SortKey, { label: string; better: string }> = {
  resilience_score: { label: 'Resilience', better: 'Higher is better (MEDPULSE 0–100)' },
  icu_occupancy_pct: { label: 'ICU %', better: 'Balanced (non-monotonic)' },
  ed_4hr_pct: { label: 'ED 4-hr %', better: 'Higher is better' },
  elective_wait_weeks: { label: 'Wait (wks)', better: 'Lower is better' },
  vacancy_rate_pct: { label: 'Vacancy %', better: 'Lower is better' },
  burnout_index: { label: 'Burnout', better: 'Lower is better' },
  health_spend_per_capita_usd: { label: 'Spend (USD)', better: 'Resource input' },
  efficiency_score: { label: 'VRS DEA', better: 'Higher is closer to frontier' },
};

export function GlobalIntelligenceView({
  analytics,
  filter,
  onResetFilters,
  onSimulateInFutureSim,
}: GlobalIntelligenceViewProps) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('resilience_score');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [selectedCountry, setSelectedCountry] = useState<CountrySnapshot | null>(null);
  const [weights, setWeights] = useState<ResilienceWeights>(DEFAULT_RESILIENCE_WEIGHTS);
  const [resilience, setResilience] = useState<ResilienceScorePayload | null>(null);

  useEffect(() => {
    let active = true;
    api
      .resilience(filter, weights)
      .then((res) => {
        if (active) setResilience(res);
      })
      .catch(() => {
        // Keep previous resilience state if transient error occurs
      });
    return () => {
      active = false;
    };
  }, [filter, weights]);

  const countries = analytics?.countries ?? [];
  const regions = analytics?.regions ?? [];

  const resilienceByIso = useMemo(() => {
    const map = new Map<string, ResilienceScorePayload['countries'][number]>();
    if (resilience) {
      for (const c of resilience.countries) map.set(c.iso3, c);
    }
    return map;
  }, [resilience]);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const getVal = (c: CountrySnapshot, k: SortKey) => {
      if (k === 'resilience_score') return resilienceByIso.get(c.iso3)?.overallScore ?? 0;
      return c[k];
    };
    return [...countries]
      .filter(
        (c) =>
          !q ||
          c.country_name.toLowerCase().includes(q) ||
          c.iso3.toLowerCase().includes(q) ||
          c.who_region.toLowerCase().includes(q) ||
          c.income_group.toLowerCase().includes(q),
      )
      .sort((a, b) =>
        sortDir === 'desc'
          ? getVal(b, sortKey) - getVal(a, sortKey)
          : getVal(a, sortKey) - getVal(b, sortKey),
      );
  }, [countries, search, sortKey, sortDir, resilienceByIso]);

  const whoGroupStats = useMemo(() => {
    const map = new Map<string, CountrySnapshot[]>();
    for (const c of countries) {
      if (!map.has(c.who_region)) map.set(c.who_region, []);
      map.get(c.who_region)!.push(c);
    }
    return Array.from(map.entries()).map(([who, list]) => {
      const avg = (fn: (x: CountrySnapshot) => number) =>
        Number((list.reduce((a, x) => a + fn(x), 0) / list.length).toFixed(2));
      return {
        who_region: who.replace(' Region', ''),
        count: list.length,
        icu: avg((x) => x.icu_occupancy_pct),
        ed: avg((x) => x.ed_4hr_pct),
        wait: avg((x) => x.elective_wait_weeks),
      };
    });
  }, [countries]);

  const incomeGroupStats = useMemo(() => {
    const order = ['High income', 'Upper middle income', 'Lower middle income', 'Low income'];
    return order
      .map((inc) => {
        const list = countries.filter((c) => c.income_group === inc);
        if (list.length === 0) return null;
        const avg = (fn: (x: CountrySnapshot) => number) =>
          Number((list.reduce((a, x) => a + fn(x), 0) / list.length).toFixed(2));
        return {
          income_group: inc.replace(' income', ''),
          count: list.length,
          spend: Math.round(avg((x) => x.health_spend_per_capita_usd)),
          beds: avg((x) => x.beds_per_1000),
          ed: avg((x) => x.ed_4hr_pct),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [countries]);

  if (!analytics || analytics.kpis.observationsCount === 0) {
    return <EmptyFilterState onReset={onResetFilters} />;
  }

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const whoOption: EChartsOption = {
    grid: { left: 48, right: 20, top: 30, bottom: 38 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: whoGroupStats.map((w) => `${w.who_region} (${w.count})`),
      axisLabel: { fontSize: 10.5, color: '#475569', interval: 0, rotate: 12 },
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
        barMaxWidth: 22,
        itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
        data: whoGroupStats.map((w) => w.icu),
      },
      {
        name: 'ED 4-Hour %',
        type: 'bar',
        barMaxWidth: 22,
        itemStyle: { color: '#0F766E', borderRadius: [4, 4, 0, 0] },
        data: whoGroupStats.map((w) => w.ed),
      },
    ],
  };

  const incomeOption: EChartsOption = {
    grid: { left: 56, right: 48, top: 30, bottom: 30 },
    legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#64748B' } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: incomeGroupStats.map((i) => `${i.income_group} (${i.count})`),
      axisLabel: { fontSize: 10.5, color: '#475569' },
    },
    yAxis: [
      {
        type: 'value',
        name: 'USD',
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
      {
        type: 'value',
        name: 'Beds/1k',
        splitLine: { show: false },
        axisLabel: { fontSize: 10, color: '#64748B' },
      },
    ],
    series: [
      {
        name: 'Spend / Capita (USD)',
        type: 'bar',
        barMaxWidth: 28,
        itemStyle: { color: '#0F4C81', borderRadius: [4, 4, 0, 0] },
        data: incomeGroupStats.map((i) => i.spend),
      },
      {
        name: 'Beds / 1,000',
        type: 'line',
        yAxisIndex: 1,
        lineStyle: { width: 2.2, color: '#0F766E' },
        itemStyle: { color: '#0F766E' },
        data: incomeGroupStats.map((i) => i.beds),
      },
    ],
  };

  const resilienceTrendOption: EChartsOption = resilience
    ? {
        grid: { left: 46, right: 18, top: 34, bottom: 28 },
        legend: { top: 0, right: 0, textStyle: { fontSize: 10.5, color: '#64748B' } },
        tooltip: { trigger: 'axis' },
        xAxis: {
          type: 'category',
          data: resilience.annualGlobalTrajectory.map((y) => String(y.year)),
          axisLabel: { fontSize: 11, color: '#475569' },
        },
        yAxis: {
          type: 'value',
          name: '0–100',
          min: 0,
          max: 100,
          splitLine: { lineStyle: { color: '#F1F5F9' } },
          axisLabel: { fontSize: 10, color: '#64748B' },
        },
        series: [
          {
            name: 'Overall Resilience',
            type: 'line',
            smooth: 0.2,
            lineStyle: { width: 2.8, color: '#0F4C81' },
            itemStyle: { color: '#0F4C81' },
            data: resilience.annualGlobalTrajectory.map((y) => y.overallScore),
          },
          {
            name: 'Urgent Care',
            type: 'line',
            smooth: 0.2,
            lineStyle: { width: 1.5, type: 'dashed', color: '#0F766E' },
            itemStyle: { color: '#0F766E' },
            data: resilience.annualGlobalTrajectory.map((y) => y.urgentCare),
          },
          {
            name: 'Elective Backlog',
            type: 'line',
            smooth: 0.2,
            lineStyle: { width: 1.5, type: 'dashed', color: '#B45309' },
            itemStyle: { color: '#B45309' },
            data: resilience.annualGlobalTrajectory.map((y) => y.electiveBacklog),
          },
          {
            name: 'Workforce Stability',
            type: 'line',
            smooth: 0.2,
            lineStyle: { width: 1.5, type: 'dashed', color: '#BE123C' },
            itemStyle: { color: '#BE123C' },
            data: resilience.annualGlobalTrajectory.map((y) => y.workforceStability),
          },
        ],
      }
    : {};

  const drillRegions = selectedCountry
    ? regions.filter((r) => r.country_id === selectedCountry.country_id)
    : [];
  const selectedResilience = selectedCountry ? resilienceByIso.get(selectedCountry.iso3) : null;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Global Health-System Intelligence & Resilience Index
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Country-level rankings, MEDPULSE Healthcare Resilience Score with interactive weight sensitivity, WHO region and income-group comparisons, and health-system drill-down.
        </p>
      </div>

      {/* Defensible MEDPULSE Healthcare Resilience Score Panel */}
      {resilience && (
        <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="max-w-3xl">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#0F4C81]">
                {resilience.indicatorLabel}
              </div>
              <h3 className="text-[15px] font-bold text-slate-900 mt-0.5">
                4-Pillar Operational Resilience & Weight Sensitivity Analysis
              </h3>
              <p className="text-[12px] text-slate-500 mt-1 leading-relaxed">
                {resilience.methodologyNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWeights(DEFAULT_RESILIENCE_WEIGHTS)}
              className="h-8 px-3 text-[11.5px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 text-slate-600 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Equal Weights (25% each)
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Weight Sensitivity Controls */}
            <div className="lg:col-span-5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Interactive Pillar Weights (Normalized to 100%)
              </div>
              {(
                [
                  ['urgentCare', 'Urgent Care Access (ED 4-hr %)'],
                  ['electiveBacklog', 'Elective Backlog Resilience (Wait inv.)'],
                  ['criticalCare', 'Acute-Care Quality Proxy (Readmissions)'],
                  ['workforceStability', 'Workforce Stability (Vacancy & Burnout)'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <div className="flex justify-between text-[11.5px] mb-0.5">
                    <span className="text-slate-700 font-medium">{label}</span>
                    <span className="font-mono-num font-semibold text-[#0F4C81]">
                      {resilience.appliedWeightsPct[key]}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={weights[key]}
                    onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                    className="w-full accent-[#0F4C81] cursor-pointer"
                  />
                </div>
              ))}

              <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 text-[11.5px] text-slate-600 space-y-1">
                <div className="font-semibold text-slate-800">
                  Sensitivity Check · Max Rank Shift: <span className="font-mono-num">{resilience.sensitivitySummary.maxAbsRankShift}</span> · Top-5 Overlap: <span className="font-mono-num">{resilience.sensitivitySummary.top5OverlapWithEqualWeight}/5</span>
                </div>
                <p>{resilience.sensitivitySummary.interpretation}</p>
                <p className="text-[11px] text-slate-500 pt-1">
                  <strong>Exclusions:</strong> {resilience.excludedMetricsRationale}
                </p>
              </div>
            </div>

            {/* Longitudinal Trajectory */}
            <div className="lg:col-span-7">
              <EChartBox
                title="Longitudinal MEDPULSE Resilience Trajectory (2018 – 2024)"
                subtitle="Fixed 2018–2024 panel bounds preserve comparability across Pre-Pandemic, Acute, Recovery, and Post-Pandemic phases"
                unit="0–100 index"
                period="2018 – 2024"
                option={resilienceTrendOption}
                height={255}
              />
            </div>
          </div>
        </section>
      )}

      {/* WHO Region & Income Group Comparisons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <EChartBox
          title="WHO Region Performance Comparison"
          subtitle="Simple country averages; note single-country WHO regions (Egypt, India)"
          unit="%"
          option={whoOption}
          height={265}
        />
        <EChartBox
          title="World Bank Income-Group Resource Profile"
          subtitle="Annualized health spend per capita vs physical bed density"
          unit="USD / beds per 1,000"
          option={incomeOption}
          height={265}
        />
      </div>

      {/* Country Comparison Table */}
      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">
              Country Comparison & System Drill-Down ({filteredCountries.length})
            </h3>
            <p className="text-[12px] text-slate-500">
              Active ranking: <strong className="text-slate-700">{METRIC_DIRECTION[sortKey].label}</strong> ({METRIC_DIRECTION[sortKey].better}). Click any row to inspect pillar breakdown and sub-national health systems.
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country, ISO3, WHO..."
              className="h-8 pl-8 pr-3 text-[12px] border border-slate-200 rounded-md w-56 focus:border-[#0F4C81] outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4">Country</th>
                <th className="py-2.5 px-3">WHO / Income</th>
                {(Object.keys(METRIC_DIRECTION) as SortKey[]).map((key) => (
                  <th key={key} className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort(key)}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      {METRIC_DIRECTION[key].label}
                      {sortKey === key &&
                        (sortDir === 'desc' ? (
                          <ArrowDown className="w-3 h-3 text-[#0F4C81]" />
                        ) : (
                          <ArrowUp className="w-3 h-3 text-[#0F4C81]" />
                        ))}
                    </button>
                  </th>
                ))}
                <th className="py-2.5 px-4 text-right">Recovery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[12.5px]">
              {filteredCountries.map((c) => {
                const isSelected = selectedCountry?.country_id === c.country_id;
                const rItem = resilienceByIso.get(c.iso3);
                return (
                  <tr
                    key={c.country_id}
                    onClick={() => setSelectedCountry(c)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#0F4C81]/[0.05]' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      <span>{c.country_name}</span>
                      <span className="ml-1.5 text-[11px] font-mono-num text-slate-400">{c.iso3}</span>
                    </td>
                    <td className="py-2.5 px-3 text-[11.5px] text-slate-500 whitespace-nowrap">
                      {c.who_region.replace(' Region', '')} · {c.income_group.replace(' income', '')}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num font-semibold text-[#0F4C81] whitespace-nowrap">
                      {rItem ? rItem.overallScore.toFixed(1) : '—'}
                      {rItem && rItem.rankShift !== 0 && (
                        <span
                          className={`ml-1 text-[10px] ${
                            rItem.rankShift > 0 ? 'text-teal-700' : 'text-rose-700'
                          }`}
                        >
                          {rItem.rankShift > 0 ? `+${rItem.rankShift}` : rItem.rankShift}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">{c.icu_occupancy_pct}%</td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">{c.ed_4hr_pct}%</td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">{c.elective_wait_weeks}w</td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">{c.vacancy_rate_pct}%</td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">{c.burnout_index}</td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">
                      ${c.health_spend_per_capita_usd.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num">{c.efficiency_score.toFixed(3)}</td>
                    <td className="py-2.5 px-4 text-right text-[11.5px] font-medium whitespace-nowrap">
                      <span
                        className={
                          c.recovery_class === 'Recovered'
                            ? 'text-teal-700'
                            : c.recovery_class === 'Improving'
                            ? 'text-[#0F4C81]'
                            : c.recovery_class === 'Worsening'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }
                      >
                        {c.recovery_class}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Country Detail & Health-System Drill-Down Panel */}
      {selectedCountry && (
        <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {selectedCountry.country_name} ({selectedCountry.iso3}) — Health-System Drill-Down
              </h3>
              <p className="text-[12px] text-slate-500 mt-0.5">
                {selectedCountry.healthcare_model} · {selectedCountry.who_region} · {selectedCountry.income_group} ·{' '}
                {selectedCountry.population_millions}M population · {drillRegions.length} fictional sub-national systems
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSimulateInFutureSim(selectedCountry.iso3, null)}
                className="h-8 px-3 text-[12px] font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0B3B64] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Simulate {selectedCountry.iso3} in FutureSim
              </button>
              <button
                type="button"
                onClick={() => setSelectedCountry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 cursor-pointer"
                aria-label="Close country detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedResilience && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50/80 border border-slate-200/70 rounded-lg p-3 text-[12px]">
              <div>
                <div className="text-[10.5px] text-slate-500">Overall Resilience (2024)</div>
                <div className="text-base font-bold font-mono-num text-[#0F4C81]">
                  {selectedResilience.overallScore} / 100
                </div>
                <div className="text-[10.5px] font-mono-num text-slate-500">
                  Pre→Post: {selectedResilience.deltaPreToPost !== null ? `${selectedResilience.deltaPreToPost >= 0 ? '+' : ''}${selectedResilience.deltaPreToPost}` : 'N/A'}
                </div>
              </div>
              <div>
                <div className="text-[10.5px] text-slate-500">Urgent Care Pillar</div>
                <div className="font-bold font-mono-num text-slate-900 mt-0.5">{selectedResilience.pillars.urgentCare ?? 'N/A'}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-slate-500">Elective Backlog Pillar</div>
                <div className="font-bold font-mono-num text-slate-900 mt-0.5">{selectedResilience.pillars.electiveBacklog ?? 'N/A'}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-slate-500">Acute-Care Quality Proxy</div>
                <div className="font-bold font-mono-num text-slate-900 mt-0.5">{selectedResilience.pillars.criticalCare ?? 'N/A'}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-slate-500">Workforce Pillar</div>
                <div className="font-bold font-mono-num text-slate-900 mt-0.5">{selectedResilience.pillars.workforceStability ?? 'N/A'}</div>
              </div>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-slate-500">
            ICU occupancy is shown as a separate pressure indicator and excluded from the resilience score: low and high occupancy can both be problematic, and this dataset cannot establish a clinically valid target range. The readmission pillar is a limited quality proxy.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 px-3">System</th>
                  <th className="py-2 px-3">Area Type</th>
                  <th className="py-2 px-3 text-right">Pop (k)</th>
                  <th className="py-2 px-3 text-right">Hospitals</th>
                  <th className="py-2 px-3 text-right">ICU %</th>
                  <th className="py-2 px-3 text-right">ED 4hr %</th>
                  <th className="py-2 px-3 text-right">Wait (wks)</th>
                  <th className="py-2 px-3 text-right">Vacancy %</th>
                  <th className="py-2 px-3 text-right">Burnout</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drillRegions.map((r) => (
                  <tr key={r.system_id} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3 font-medium text-slate-900">
                      <span className="font-mono-num text-[#0F4C81] mr-1.5">{r.system_code}</span>
                      {r.system_name}
                    </td>
                    <td className="py-2 px-3 text-slate-500">{r.area_type}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.population_thousands.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.hospitals_count}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.icu_occupancy_pct}%</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.ed_4hr_pct}%</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.elective_wait_weeks}w</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.vacancy_rate_pct}%</td>
                    <td className="py-2 px-3 text-right font-mono-num">{r.burnout_index}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSimulateInFutureSim(selectedCountry.iso3, r.system_id)}
                        className="text-[11px] font-semibold text-[#0F4C81] hover:underline cursor-pointer"
                      >
                        Simulate →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10.5px] text-slate-400">
            Note: Sub-national health systems are fictional partitions; area_type distributes population and hospitals without an intrinsic performance gradient.
          </p>
        </section>
      )}
    </div>
  );
}
