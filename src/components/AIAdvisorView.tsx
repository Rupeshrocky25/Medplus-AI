import { useEffect, useState } from 'react';
import { ArrowUpRight, Send, ShieldCheck, Wrench, X } from 'lucide-react';
import type { AdvisorQueryResponse } from '../engine/types';
import { api } from '../lib/api';

interface AIAdvisorViewProps {
  prefillQuestion?: string;
  scenarioContext?: string;
  onClearScenarioContext: () => void;
  onNavigate: (section: string) => void;
}

const TOOL_TO_SECTION: Record<string, { section: string; label: string }> = {
  get_evidence_registry: { section: 'overview', label: 'Evidence Registry' },
  get_pandemic_shock_metrics: { section: 'pandemic', label: 'Pandemic Impact' },
  get_elective_backlog_analysis: { section: 'capacity', label: 'Capacity & Backlog' },
  get_workforce_statistics: { section: 'workforce', label: 'Workforce Intelligence' },
  get_efficiency_benchmark: { section: 'optimizer', label: 'VRS DEA Frontier' },
  get_predictive_forecast: { section: 'predictive', label: 'Predictive Models' },
  run_policy_simulation: { section: 'futuresim', label: 'FutureSim' },
  get_country_and_region_profile: { section: 'global', label: 'Global Intelligence' },
  get_data_quality_and_gaps: { section: 'data', label: 'Data Management' },
  get_resilience_score: { section: 'global', label: 'Resilience Score' },
};

const ADVISOR_STORAGE_KEY = 'medpulse_advisor_thread_v1';

const SUGGESTED_QUESTIONS = [
  'Which countries show the strongest Acute-phase ICU occupancy shock, and how did ED 4-hour performance respond?',
  'Where are elective surgery waiting times most concerning in 2024 compared with 2019, and how does the UK compare with the EU?',
  'How does clinical workforce vacancy relate to burnout across all 1,484 observations, and why is that not causal proof?',
  'What interventions can be tested for the UK using FutureSim, and what are the modeled trade-offs and unknowns?',
  'Does the dataset contain medicine stockouts or hospital carbon emissions?',
];

function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <span key={idx}>{part}</span>
      ),
    );
  };

  return (
    <div className="space-y-2 text-[13px] text-slate-700 leading-relaxed">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={i} className="text-[13.5px] font-bold text-slate-900 pt-2">
              {renderInline(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={i} className="text-[14.5px] font-bold text-slate-900 pt-2">
              {renderInline(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={i} className="flex gap-2 pl-2">
              <span className="text-slate-400 select-none">•</span>
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export function AIAdvisorView({
  prefillQuestion,
  scenarioContext,
  onClearScenarioContext,
  onNavigate,
}: AIAdvisorViewProps) {
  const [question, setQuestion] = useState(prefillQuestion ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<
    Array<{ question: string; response: AdvisorQueryResponse }>
  >(() => {
    try {
      const raw = window.sessionStorage.getItem(ADVISOR_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (prefillQuestion) setQuestion(prefillQuestion);
  }, [prefillQuestion]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ADVISOR_STORAGE_KEY, JSON.stringify(history.slice(0, 12)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const submit = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.queryAdvisor(q, scenarioContext || undefined);
      setHistory((prev) => [{ question: q, response: res }, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Advisor query failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Evidence-Grounded AI Healthcare Advisor
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Server-side Gemini analyst bound to 10 verified backend analytical tools. Cannot invent dataset metrics, fabricates zero external citations, and refuses patient-level clinical advice.
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setHistory([])}
            className="h-8 px-3 text-[11.5px] font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Clear Thread ({history.length})
          </button>
        )}
      </div>

      {/* Query Composer */}
      <section className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
        {scenarioContext && (
          <div className="flex items-center justify-between gap-2 bg-[#0F4C81]/[0.05] border border-[#0F4C81]/20 rounded-lg px-3 py-2 text-[12px] text-[#0F4C81]">
            <span>
              <strong>Active Scenario Attached:</strong> FutureSim parameters and outputs will be passed as scenario context (clearly distinguished from observed data).
            </span>
            <button
              type="button"
              onClick={onClearScenarioContext}
              className="p-1 hover:bg-[#0F4C81]/10 rounded cursor-pointer"
              aria-label="Detach scenario context"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder="Ask an analytical or intervention trade-off question backed by MEDPULSE data..."
            className="flex-1 h-10 px-3.5 text-[13px] border border-slate-200 rounded-lg focus:border-[#0F4C81] outline-none"
          />
          <button
            type="button"
            disabled={loading || !question.trim()}
            onClick={() => submit()}
            className="h-10 px-4 text-[12.5px] font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0B3B64] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? 'Querying Verified Tools...' : 'Ask Advisor'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((sq) => (
            <button
              key={sq}
              type="button"
              onClick={() => submit(sq)}
              disabled={loading}
              className="text-left text-[11.5px] text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-lg px-3 py-1.5 transition-colors cursor-pointer"
            >
              {sq}
            </button>
          ))}
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-[12px] text-rose-800">
            {error}
          </div>
        )}
      </section>

      {/* Conversation Responses with Tool Audit & Clickable Evidence Links */}
      {history.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-xl p-8 text-center">
          <ShieldCheck className="w-6 h-6 text-[#0F4C81] mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-900">Tool-Grounded Analytical Synthesis Ready</p>
          <p className="text-[12px] text-slate-500 mt-1 max-w-lg mx-auto">
            Every query invokes real server-side analytics, models, or simulations before generating a response and logs the exact tool calls executed.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {history.map((item, idx) => {
            const uniqueLinks = Array.from(
              new Map(
                item.response.toolsExecuted
                  .map((t) => TOOL_TO_SECTION[t.toolName])
                  .filter((x): x is { section: string; label: string } => Boolean(x))
                  .map((x) => [x.section, x]),
              ).values(),
            );
            return (
              <article
                key={idx}
                className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4"
              >
                <div className="pb-3 border-b border-slate-100">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Question
                  </div>
                  <p className="text-[14px] font-semibold text-slate-900 mt-0.5">{item.question}</p>
                </div>

                {/* Executed Backend Tools Audit Strip */}
                <div className="bg-slate-50 border border-slate-200/70 rounded-lg p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <Wrench className="w-3.5 h-3.5 text-[#0F4C81]" />
                      Verified Backend Tools Executed ({item.response.toolsExecuted.length})
                    </div>
                    <span className="text-[10.5px] font-mono-num text-slate-400">
                      Model: {item.response.modelUsed}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.response.toolsExecuted.map((t, tIdx) => (
                      <span
                        key={tIdx}
                        className="text-[11px] font-mono-num bg-white border border-slate-200 rounded px-2 py-0.5 text-slate-700"
                      >
                        {t.toolName}({Object.keys(t.args).length ? JSON.stringify(t.args) : ''})
                      </span>
                    ))}
                  </div>
                  {uniqueLinks.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[11px] text-slate-400">Inspect source views:</span>
                      {uniqueLinks.map((lnk) => (
                        <button
                          key={lnk.section}
                          type="button"
                          onClick={() => onNavigate(lnk.section)}
                          className="text-[11.5px] font-medium text-[#0F4C81] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          {lnk.label}
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <SafeMarkdown text={item.response.answer} />

                <div className="pt-3 border-t border-slate-100 text-[10.5px] text-slate-400">
                  {item.response.disclosure}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
