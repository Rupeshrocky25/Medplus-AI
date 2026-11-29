import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { api, type DataDictionaryResponse, type DataStatusResponse } from '../lib/api';
import type { TableKey } from '../engine/ingestion';

interface DataManagementViewProps {
  onDatasetChanged: () => void;
}

const TABLE_ORDER: TableKey[] = [
  'country',
  'date',
  'health_system',
  'health_performance',
  'workforce',
];

export function DataManagementView({ onDatasetChanged }: DataManagementViewProps) {
  const [tab, setTab] = useState<'ingestion' | 'dictionary'>('ingestion');
  const [status, setStatus] = useState<DataStatusResponse | null>(null);
  const [dict, setDict] = useState<DataDictionaryResponse | null>(null);
  const [dictSearch, setDictSearch] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedPreviewTable, setSelectedPreviewTable] = useState<TableKey | null>(null);

  const loadAll = async () => {
    const [st, dc] = await Promise.all([api.dataStatus(), api.dictionary()]);
    setStatus(st);
    setDict(dc);
  };

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const files: Array<{ fileName: string; csvText: string }> = [];
      for (const file of Array.from(fileList)) {
        const text = await file.text();
        files.push({ fileName: file.name, csvText: text });
      }
      const res = await api.stageCsvFiles(files);
      const unknown = res.identified.filter((x) => !x.table);
      await loadAll();
      setMessage({
        type: unknown.length > 0 ? 'err' : 'ok',
        text:
          unknown.length > 0
            ? `Staged ${res.identified.length - unknown.length} table(s); could not identify: ${unknown.map((u) => u.fileName).join(', ')}.`
            : `Staged ${res.identified.length} file(s) and validated schemas, keys, ranges, and foreign-key joins.`,
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to stage CSV files.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.commitStagedDataset(labelInput || undefined);
      await loadAll();
      onDatasetChanged();
      setLabelInput('');
      setMessage({
        type: 'ok',
        text: `Activated dataset v${res.version?.version}: "${res.version?.label}". All analytics and predictive models refreshed.`,
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Activation blocked due to validation errors.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearStaging = async () => {
    await api.clearStaging();
    await loadAll();
    setMessage({ type: 'ok', text: 'Staging area cleared. Active dataset untouched.' });
  };

  const handleResetDefault = async () => {
    setBusy(true);
    try {
      await api.resetDataset();
      await loadAll();
      onDatasetChanged();
      setMessage({ type: 'ok', text: 'Restored bundled synthetic challenge dataset.' });
    } finally {
      setBusy(false);
    }
  };

  const staging = status?.staging;
  const productionReadOnly = import.meta.env.PROD && status?.writesDisabledInProduction === true;
  const filteredMetrics = (dict?.metrics ?? []).filter((m) => {
    const q = dictSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.column.toLowerCase().includes(q) ||
      m.label.toLowerCase().includes(q) ||
      m.table.toLowerCase().includes(q) ||
      m.interpretationRule.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Data Management, Validation & Data Dictionary
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Papa Parse + Zod multi-table CSV ingestion with staging isolation, foreign-key integrity checks, versioning, and metric definitions.
          </p>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('ingestion')}
            className={`px-3 py-1.5 text-[12px] font-semibold rounded-md cursor-pointer ${
              tab === 'ingestion' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            CSV Ingestion & Versions
          </button>
          <button
            type="button"
            onClick={() => setTab('dictionary')}
            className={`px-3 py-1.5 text-[12px] font-semibold rounded-md cursor-pointer ${
              tab === 'dictionary' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Data Dictionary ({dict?.metrics.length ?? 0})
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-xl px-4 py-3 text-[12px] border ${
            message.type === 'ok'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {message.text}
        </div>
      )}

      {productionReadOnly && (
        <div role="status" className="rounded-xl px-4 py-3 text-[12px] border bg-amber-50 border-amber-200 text-amber-900">
          Dataset uploads, activation and reset are disabled on the production server until authenticated administrative access is configured.
        </div>
      )}

      {tab === 'ingestion' && (
        <div className="space-y-6">
          {/* Active Dataset Banner */}
          {status && (
            <section className="bg-white border border-slate-200/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Database className="w-5 h-5 text-[#0F4C81] mt-0.5 shrink-0" />
                <div>
                  <div className="text-[14px] font-semibold text-slate-900">
                    Active Dataset v{status.versionInfo.current.version} — {status.versionInfo.current.label}
                  </div>
                  <div className="text-[12px] text-slate-500 font-mono-num mt-0.5">
                    country: {status.versionInfo.current.counts.country} · date: {status.versionInfo.current.counts.date} · health_system: {status.versionInfo.current.counts.health_system} · health_performance: {status.versionInfo.current.counts.health_performance.toLocaleString()} · workforce: {status.versionInfo.current.counts.workforce.toLocaleString()}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy || productionReadOnly}
                onClick={handleResetDefault}
                className="h-8 px-3 text-[12px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Bundled Default
              </button>
            </section>
          )}

          {/* Multi-File Drag-and-Drop Uploader */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
            className={`bg-white border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
              isDragging ? 'border-[#0F4C81] bg-[#0F4C81]/[0.03]' : 'border-slate-200'
            }`}
          >
            <Upload className="w-6 h-6 text-[#0F4C81] mx-auto mb-2" />
            <p className="text-[14px] font-semibold text-slate-900">
              Drop up to 5 CSV tables here (or browse files)
            </p>
            <p className="text-[12px] text-slate-500 mt-1 max-w-lg mx-auto">
              Upload <code>country</code>, <code>date</code>, <code>health_system</code>, <code>health_performance</code>, and <code>workforce</code> together or one at a time. Files are staged and validated first—invalid uploads never overwrite the active dataset.
            </p>
            <label className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 text-[12px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0B3B64] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {busy ? 'Validating CSVs...' : 'Select CSV Files'}
              <input
                type="file"
                accept=".csv,text/csv"
                multiple
                disabled={productionReadOnly}
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </label>
          </section>

          {/* Staging Validation Matrix */}
          {staging && (
            <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[14px] font-semibold text-slate-900">
                    Staging Validation Report ({staging.stagedTables.length}/5 tables staged)
                  </h3>
                  <p className="text-[12px] text-slate-500 font-mono-num">
                    Errors: {staging.totalErrors} · Warnings: {staging.totalWarnings} · Ready to activate:{' '}
                    <strong className={staging.validForActivation ? 'text-teal-700' : 'text-amber-700'}>
                      {staging.validForActivation ? 'YES' : 'NO'}
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Optional version label..."
                    className="h-8 px-2.5 text-[12px] border border-slate-200 rounded-md w-48"
                  />
                  <button
                    type="button"
                    disabled={!staging.validForActivation || busy || productionReadOnly}
                    onClick={handleActivate}
                    className="h-8 px-3.5 text-[12px] font-semibold bg-[#0F766E] text-white rounded-md hover:bg-[#0D5F59] disabled:opacity-40 cursor-pointer"
                  >
                    Activate Staged Dataset
                  </button>
                  {staging.stagedTables.length > 0 && (
                    <button
                      type="button"
                      disabled={productionReadOnly}
                      onClick={handleClearStaging}
                      className="h-8 px-2.5 text-[12px] text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                {TABLE_ORDER.map((t) => {
                  const rep = staging.tableReports[t];
                  const activePreview =
                    (selectedPreviewTable && staging.tableReports[selectedPreviewTable]
                      ? selectedPreviewTable
                      : staging.stagedTables[0]) === t;
                  return (
                    <button
                      type="button"
                      key={t}
                      disabled={!rep}
                      onClick={() => rep && setSelectedPreviewTable(t)}
                      className={`text-left border rounded-lg p-3 text-[12px] transition-colors ${
                        rep
                          ? activePreview
                            ? 'border-[#0F4C81] bg-[#0F4C81]/[0.03] cursor-pointer'
                            : 'border-slate-200/80 hover:border-slate-300 cursor-pointer'
                          : 'border-slate-200/70 opacity-75 cursor-default'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-semibold text-slate-900">{t}</span>
                        {rep ? (
                          rep.valid ? (
                            <CheckCircle2 className="w-4 h-4 text-teal-600" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-600" />
                          )
                        ) : (
                          <span className="text-[10.5px] text-slate-400">Pending</span>
                        )}
                      </div>
                      {rep ? (
                        <div className="mt-1.5 text-[11px] text-slate-500 space-y-0.5 font-mono-num">
                          <div>Rows: {rep.rowCount.toLocaleString()}</div>
                          <div>Cols: {rep.columnCount}</div>
                          <div>Dup PKs: {rep.duplicatePrimaryKeys}</div>
                          <div>Range errs: {rep.invalidRangeRows}</div>
                        </div>
                      ) : (
                        <div className="mt-1.5 text-[11px] text-slate-400">Not staged yet</div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Combined per-table + cross-table validation issues */}
              {(() => {
                const tableIssues = TABLE_ORDER.flatMap(
                  (t) => staging.tableReports[t]?.issues ?? [],
                );
                const allIssues = [...tableIssues, ...staging.relationshipIssues];
                if (allIssues.length === 0 || staging.stagedTables.length === 0) return null;
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Validation Diagnostics ({allIssues.length})
                    </div>
                    {allIssues.slice(0, 10).map((iss, idx) => (
                      <div
                        key={idx}
                        className={`text-[11.5px] font-mono-num ${
                          iss.severity === 'error' ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        [{iss.table} · {iss.code}] {iss.message}
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Clickable Table Row Preview */}
              {staging.stagedTables.length > 0 && (() => {
                const previewKey =
                  selectedPreviewTable && staging.tableReports[selectedPreviewTable]
                    ? selectedPreviewTable
                    : staging.stagedTables[0];
                const rep = staging.tableReports[previewKey];
                if (!rep || rep.previewRows.length === 0) return null;
                const cols = rep.detectedColumns.slice(0, 7);
                return (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Staged Row Preview ({rep.table} · first {Math.min(5, rep.previewRows.length)} rows · click any staged table card above to switch)
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11.5px] font-mono-num">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            {cols.map((c) => (
                              <th key={c} className="py-1.5 pr-3">{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rep.previewRows.slice(0, 5).map((r, rIdx) => (
                            <tr key={rIdx}>
                              {cols.map((c) => (
                                <td key={c} className="py-1.5 pr-3 text-slate-700">{r[c]}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {tab === 'dictionary' && dict && (
        <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-slate-900">
                Canonical Data Dictionary & Interpretation Rules
              </h3>
              <p className="text-[12px] text-slate-500">
                Exact column types, units, ranges, and statistical interpretation guardrails.
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dictSearch}
                onChange={(e) => setDictSearch(e.target.value)}
                placeholder="Filter columns or rules..."
                className="h-8 pl-8 pr-3 text-[12px] border border-slate-200 rounded-md w-56"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Column & Table</th>
                  <th className="py-2.5 px-3">Unit / Range</th>
                  <th className="py-2.5 px-4">Interpretation Rule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMetrics.map((m) => (
                  <tr key={`${m.table}-${m.column}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 align-top whitespace-nowrap">
                      <div className="font-mono-num font-semibold text-slate-900">{m.column}</div>
                      <div className="text-[11px] text-slate-400">{m.table} · {m.label}</div>
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap font-mono-num text-[11.5px] text-slate-600">
                      <div>{m.unit}</div>
                      <div className="text-slate-400">{m.rangeNote}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 leading-relaxed">{m.interpretationRule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
