import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { AnalyticsFilter, CountryRow, DateRow, PandemicPhase } from '../engine/types';

interface GlobalFilterBarProps {
  countries: CountryRow[];
  dates: DateRow[];
  areaTypes: string[];
  filter: AnalyticsFilter;
  onChange: (next: AnalyticsFilter) => void;
}

const PHASES: PandemicPhase[] = [
  'Pre-Pandemic',
  'Acute Pandemic',
  'Recovery',
  'Post-Pandemic',
];

export function GlobalFilterBar({
  countries,
  dates,
  areaTypes,
  filter,
  onChange,
}: GlobalFilterBarProps) {
  const whoRegions = Array.from(new Set(countries.map((c) => c.who_region))).sort();
  const incomeGroups = Array.from(new Set(countries.map((c) => c.income_group)));
  const sortedDates = [...dates].sort((a, b) => a.date_id - b.date_id);

  const hasActiveFilter = Boolean(
    filter.countryIds?.length ||
      filter.whoRegions?.length ||
      filter.incomeGroups?.length ||
      filter.pandemicPhases?.length ||
      filter.areaTypes?.length ||
      filter.startDateId ||
      filter.endDateId,
  );

  const selectCls =
    'h-8 px-2.5 text-[12px] bg-white border border-slate-200 rounded-md text-slate-700 hover:border-slate-300 focus:border-[#0F4C81] transition-colors cursor-pointer';

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl px-4 py-3 mb-6 no-print">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Scope
        </div>

        <select
          aria-label="Filter by country"
          className={selectCls}
          value={filter.countryIds?.[0] ?? ''}
          onChange={(e) => {
            const v = e.target.value ? [Number(e.target.value)] : undefined;
            onChange({ ...filter, countryIds: v });
          }}
        >
          <option value="">All countries ({countries.length})</option>
          {[...countries]
            .sort((a, b) => a.country_name.localeCompare(b.country_name))
            .map((c) => (
              <option key={c.country_id} value={c.country_id}>
                {c.country_name} ({c.iso3})
              </option>
            ))}
        </select>

        <select
          aria-label="Filter by WHO region"
          className={selectCls}
          value={filter.whoRegions?.[0] ?? ''}
          onChange={(e) =>
            onChange({
              ...filter,
              whoRegions: e.target.value ? [e.target.value] : undefined,
            })
          }
        >
          <option value="">All WHO regions</option>
          {whoRegions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by income group"
          className={selectCls}
          value={filter.incomeGroups?.[0] ?? ''}
          onChange={(e) =>
            onChange({
              ...filter,
              incomeGroups: e.target.value ? [e.target.value] : undefined,
            })
          }
        >
          <option value="">All income groups</option>
          {incomeGroups.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by pandemic phase"
          className={selectCls}
          value={filter.pandemicPhases?.[0] ?? ''}
          onChange={(e) =>
            onChange({
              ...filter,
              pandemicPhases: e.target.value
                ? [e.target.value as PandemicPhase]
                : undefined,
            })
          }
        >
          <option value="">All pandemic phases</option>
          {PHASES.map((ph) => (
            <option key={ph} value={ph}>
              {ph}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by health-system area type"
          className={selectCls}
          value={filter.areaTypes?.[0] ?? ''}
          onChange={(e) =>
            onChange({
              ...filter,
              areaTypes: e.target.value ? [e.target.value] : undefined,
            })
          }
        >
          <option value="">All system types</option>
          {areaTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Start quarter"
            className={selectCls}
            value={filter.startDateId ?? ''}
            onChange={(e) =>
              onChange({
                ...filter,
                startDateId: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          >
            <option value="">From 2018 Q1</option>
            {sortedDates.map((d) => (
              <option key={d.date_id} value={d.date_id}>
                {d.year_quarter}
              </option>
            ))}
          </select>
          <span className="text-slate-300 text-xs">–</span>
          <select
            aria-label="End quarter"
            className={selectCls}
            value={filter.endDateId ?? ''}
            onChange={(e) =>
              onChange({
                ...filter,
                endDateId: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          >
            <option value="">To 2024 Q4</option>
            {sortedDates.map((d) => (
              <option key={d.date_id} value={d.date_id}>
                {d.year_quarter}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => onChange({ aggregationMode: filter.aggregationMode })}
            className="ml-auto h-8 px-2.5 text-[12px] font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset scope
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyFilterState({ onReset }: { onReset: () => void }) {
  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-10 text-center">
      <p className="text-sm font-semibold text-slate-900">No observations match the active filter combination</p>
      <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
        The selected geography, health-system type, and quarter range contain zero records in the validated dataset.
        Metrics are not fabricated or defaulted to zero.
      </p>
      <button
        type="button"
        onClick={onReset}
        className="mt-4 h-8 px-3.5 text-xs font-semibold bg-[#0F4C81] text-white rounded-md hover:bg-[#0B3B64] transition-colors cursor-pointer"
      >
        Reset all filters
      </button>
    </div>
  );
}
