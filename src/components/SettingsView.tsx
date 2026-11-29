import { Trash2, Download } from 'lucide-react';
import type { DatasetVersionRecord } from '../engine/ingestion';
import {
  clearAllSavedScenarios,
  deleteSavedScenario,
  downloadJsonFile,
  type SavedScenarioItem,
} from '../lib/scenarioStore';

interface SettingsViewProps {
  aggregationMode: 'population_weighted' | 'unweighted';
  onChangeAggregation: (mode: 'population_weighted' | 'unweighted') => void;
  datasetVersion: DatasetVersionRecord | null;
  savedScenarios: SavedScenarioItem[];
  onScenariosUpdated: (next: SavedScenarioItem[]) => void;
}

export function SettingsView({
  aggregationMode,
  onChangeAggregation,
  datasetVersion,
  savedScenarios,
  onScenariosUpdated,
}: SettingsViewProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Platform Settings, Saved Scenarios & Disclosures
        </h2>
        <p className="text-[13px] text-slate-500 mt-0.5">
          Configure global analytical aggregation, inspect saved scenarios across modules, and review mandatory synthetic-data governance rules.
        </p>
      </div>

      {/* Global Aggregation Method */}
      <section className="bg-white border border-slate-200/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <h3 className="text-[14px] font-semibold text-slate-900">Default Analytical Aggregation Method</h3>
          <p className="text-[12px] text-slate-500 mt-0.5 leading-relaxed">
            India and China represent 57.8% of total 32-country population. Population-weighted averages reflect human-scale global impact, while simple averages weight every region or country equally.
          </p>
        </div>
        <div className="inline-flex bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeAggregation('population_weighted')}
            className={`px-3 py-1.5 text-[12px] font-semibold rounded-md cursor-pointer ${
              aggregationMode === 'population_weighted' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Population-Weighted
          </button>
          <button
            type="button"
            onClick={() => onChangeAggregation('unweighted')}
            className={`px-3 py-1.5 text-[12px] font-semibold rounded-md cursor-pointer ${
              aggregationMode === 'unweighted' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Unweighted Mean
          </button>
        </div>
      </section>

      {/* Saved Scenarios Library (persisted across reload via localStorage) */}
      <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-semibold text-slate-900">
              Saved Scenarios Library ({savedScenarios.length})
            </h3>
            <p className="text-[12px] text-slate-500">
              Persisted locally in your browser and automatically surfaced inside Executive Reports.
            </p>
          </div>
          {savedScenarios.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadJsonFile('medpulse_all_saved_scenarios.json', savedScenarios)
                }
                className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export All
              </button>
              <button
                type="button"
                onClick={() => onScenariosUpdated(clearAllSavedScenarios())}
                className="h-8 px-3 text-[12px] font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear All
              </button>
            </div>
          )}
        </div>

        {savedScenarios.length === 0 ? (
          <p className="text-[12.5px] text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
            No scenarios saved yet. Save a run from Resource Optimization, FutureSim, SupplyGuard, or GreenCare to compare and export it here.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {savedScenarios.map((s) => (
              <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-mono-num uppercase font-semibold text-[#0F4C81]">
                      {s.module}
                    </span>
                    <span className="text-[13px] font-semibold text-slate-900">{s.name}</span>
                  </div>
                  <p className="text-[12px] text-slate-600 mt-0.5">{s.summary}</p>
                  <p className="text-[10.5px] font-mono-num text-slate-400 mt-0.5">
                    Saved {new Date(s.savedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => downloadJsonFile(`${s.module}_${s.id}.json`, s)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                    aria-label="Export scenario"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onScenariosUpdated(deleteSavedScenario(s.id))}
                    className="p-1.5 text-slate-400 hover:text-rose-700 rounded hover:bg-rose-50 cursor-pointer"
                    aria-label="Delete scenario"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Version & Mandatory Transparency Policy */}
      <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-2 text-[12.5px] text-slate-600">
        <h3 className="text-[14px] font-semibold text-slate-900">Transparency & Synthetic-Data Policy</h3>
        {datasetVersion && (
          <p className="font-mono-num text-[12px] text-slate-700">
            Active Dataset: v{datasetVersion.version} ({datasetVersion.label}) · Activated {new Date(datasetVersion.activatedAt).toLocaleString()}
          </p>
        )}
        <p>
          • <strong>Mandatory Disclosure:</strong> Source: Hackathon synthetic health-system scenario dataset. Operational performance, workforce and expenditure values are simulated.
        </p>
        <p>
          • <strong>Non-Measured Modules:</strong> SupplyGuard and GreenCare operate exclusively on user-entered assumptions and never claim discovered stockouts or measured environmental savings from the dataset.
        </p>
        <p>
          • <strong>Clinical Boundary:</strong> MEDPULSE AI provides health-system operational intelligence only and never generates individual patient diagnoses or clinical treatment recommendations.
        </p>
      </section>
    </div>
  );
}
