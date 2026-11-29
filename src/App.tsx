import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Database,
  FileText,
  Globe2,
  HeartPulse,
  Leaf,
  Menu,
  Package,
  Printer,
  Settings,
  Sliders,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type {
  AnalyticsFilter,
  AnalyticsPayload,
  PredictiveSuitePayload,
} from './engine/types';
import type { EvidenceIntelligencePayload } from './engine/evidenceEngine';
import { api, CHART_FOOTNOTE, type BootstrapResponse } from './lib/api';
import { loadSavedScenarios, type SavedScenarioItem } from './lib/scenarioStore';
import { GlobalFilterBar } from './components/GlobalFilterBar';
import { OverviewView } from './components/OverviewView';
import { GlobalIntelligenceView } from './components/GlobalIntelligenceView';
import { PandemicImpactView } from './components/PandemicImpactView';
import { CapacityBacklogView } from './components/CapacityBacklogView';
import { WorkforceIntelligenceView } from './components/WorkforceIntelligenceView';
import { HealthOutcomesView } from './components/HealthOutcomesView';
import { PredictiveIntelligenceView } from './components/PredictiveIntelligenceView';
import { ResourceOptimizationView } from './components/ResourceOptimizationView';
import { SupplyGuardView } from './components/SupplyGuardView';
import { GreenCareView } from './components/GreenCareView';
import { FutureSimView } from './components/FutureSimView';
import { AIAdvisorView } from './components/AIAdvisorView';
import { ExecutiveReportsView } from './components/ExecutiveReportsView';
import { DataManagementView } from './components/DataManagementView';
import { SettingsView } from './components/SettingsView';

type SectionId =
  | 'overview'
  | 'global'
  | 'pandemic'
  | 'capacity'
  | 'workforce'
  | 'outcomes'
  | 'predictive'
  | 'optimizer'
  | 'futuresim'
  | 'supplyguard'
  | 'greencare'
  | 'advisor'
  | 'reports'
  | 'data'
  | 'settings';

interface NavItem {
  id: SectionId;
  label: string;
  subtitle: string;
  icon: typeof Activity;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Intelligence',
    items: [
      {
        id: 'overview',
        label: 'Overview',
        subtitle: 'Global command summary & verified evidence registry',
        icon: Activity,
      },
      {
        id: 'global',
        label: 'Global Intelligence',
        subtitle: 'Country comparisons, WHO regions & health-system drill-down',
        icon: Globe2,
      },
      {
        id: 'pandemic',
        label: 'Pandemic Impact',
        subtitle: 'Four-phase shock trajectory, ICU surge & excess mortality',
        icon: BarChart3,
      },
      {
        id: 'capacity',
        label: 'Capacity & Backlog',
        subtitle: 'ED trough, staffed capacity & elective waiting dynamics',
        icon: HeartPulse,
      },
      {
        id: 'workforce',
        label: 'Workforce',
        subtitle: 'Annual Q4 burnout, vacancy correlation & retention pressure',
        icon: Users,
      },
      {
        id: 'outcomes',
        label: 'Outcomes & Spending',
        subtitle: 'Chronic prevalence, recorded incidence & UK vs EU expenditure',
        icon: TrendingUp,
      },
    ],
  },
  {
    title: 'Forecast & Simulate',
    items: [
      {
        id: 'predictive',
        label: 'Predictive Models',
        subtitle: 'Chronological zero-leakage forecasts & model governance',
        icon: Sparkles,
      },
      {
        id: 'optimizer',
        label: 'Resource Optimizer',
        subtitle: 'Deterministic interventions, constrained search & VRS DEA',
        icon: Sliders,
      },
      {
        id: 'futuresim',
        label: 'FutureSim',
        subtitle: 'Integrated policy workspace separating facts from assumptions',
        icon: Activity,
      },
    ],
  },
  {
    title: 'Operations',
    items: [
      {
        id: 'supplyguard',
        label: 'SupplyGuard',
        subtitle: 'Assumption-driven inventory, reorder & expiry planner',
        icon: Package,
      },
      {
        id: 'greencare',
        label: 'GreenCare',
        subtitle: 'Assumption-driven energy, water & clinical waste planner',
        icon: Leaf,
      },
    ],
  },
  {
    title: 'Governance & AI',
    items: [
      {
        id: 'advisor',
        label: 'AI Advisor',
        subtitle: 'Evidence-grounded Gemini briefings backed by live backend tools',
        icon: Bot,
      },
      {
        id: 'reports',
        label: 'Decision Briefs',
        subtitle: '15-section executive brief, print/PDF & structured exports',
        icon: FileText,
      },
      {
        id: 'data',
        label: 'Data & Validation',
        subtitle: 'Multi-CSV ingestion, schema/FK audit & data dictionary',
        icon: Database,
      },
      {
        id: 'settings',
        label: 'Settings',
        subtitle: 'Aggregation default, saved scenarios & disclosure policy',
        icon: Settings,
      },
    ],
  },
];

const ANALYTICAL_SECTIONS = new Set<SectionId>([
  'overview',
  'global',
  'pandemic',
  'capacity',
  'workforce',
  'outcomes',
]);

const VALID_SECTION_IDS = new Set<SectionId>(
  NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)),
);

export function App() {
  const [activeSection, setActiveSection] = useState<SectionId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [evidence, setEvidence] = useState<EvidenceIntelligencePayload | null>(null);
  const [predictive, setPredictive] = useState<PredictiveSuitePayload | null>(null);

  const [filter, setFilter] = useState<AnalyticsFilter>({
    aggregationMode: 'population_weighted',
  });
  const [datasetRevision, setDatasetRevision] = useState(0);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);
  const [appError, setAppError] = useState<string | null>(null);

  const [savedScenarios, setSavedScenarios] = useState<SavedScenarioItem[]>(() =>
    loadSavedScenarios(),
  );
  const [advisorPrefill, setAdvisorPrefill] = useState<string | undefined>(undefined);
  const [advisorScenarioContext, setAdvisorScenarioContext] = useState<string | undefined>(
    undefined,
  );
  const [futureSimTarget, setFutureSimTarget] = useState<{
    iso3: string;
    systemId?: number | null;
  } | null>(null);

  const activeNavMeta = useMemo(() => {
    for (const group of NAV_GROUPS) {
      const found = group.items.find((i) => i.id === activeSection);
      if (found) return { groupTitle: group.title, item: found };
    }
    return { groupTitle: 'Intelligence', item: NAV_GROUPS[0].items[0] };
  }, [activeSection]);

  const navigateTo = useCallback((section: string) => {
    if (VALID_SECTION_IDS.has(section as SectionId)) {
      setActiveSection(section as SectionId);
      setMobileMenuOpen(false);
    }
  }, []);

  const refreshSavedScenarios = useCallback(() => {
    setSavedScenarios(loadSavedScenarios());
  }, []);

  const handleDatasetChanged = useCallback(() => {
    setFilter((prev) => ({ aggregationMode: prev.aggregationMode }));
    setDatasetRevision((rev) => rev + 1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilter((prev) => ({ aggregationMode: prev.aggregationMode }));
  }, []);

  const handleSendToAdvisor = useCallback((question: string, context: string) => {
    setAdvisorPrefill(question);
    setAdvisorScenarioContext(context);
    setActiveSection('advisor');
  }, []);

  const handleSimulateInFutureSim = useCallback((iso3: string, systemId?: number | null) => {
    setFutureSimTarget({ iso3, systemId: systemId ?? null });
    setActiveSection('futuresim');
  }, []);

  // Load bootstrap + predictive models on mount and whenever active dataset version changes
  useEffect(() => {
    let active = true;
    setLoadingBootstrap(true);
    setAppError(null);

    Promise.all([api.bootstrap(), api.models()])
      .then(([boot, models]) => {
        if (!active) return;
        setBootstrap(boot);
        setPredictive(models);
      })
      .catch((err) => {
        if (!active) return;
        setAppError(err instanceof Error ? err.message : 'Failed to initialize MEDPULSE AI.');
      })
      .finally(() => {
        if (active) setLoadingBootstrap(false);
      });

    return () => {
      active = false;
    };
  }, [datasetRevision]);

  // Load filtered analytics & evidence engine outputs whenever filter or dataset changes
  useEffect(() => {
    let active = true;
    setLoadingAnalytics(true);

    Promise.all([api.analytics(filter), api.evidence(filter)])
      .then(([analyticsRes, evidenceRes]) => {
        if (!active) return;
        setAnalytics(analyticsRes);
        setEvidence(evidenceRes);
      })
      .catch((err) => {
        if (!active) return;
        setAppError(err instanceof Error ? err.message : 'Failed to compute analytics.');
      })
      .finally(() => {
        if (active) setLoadingAnalytics(false);
      });

    return () => {
      active = false;
    };
  }, [filter, datasetRevision]);

  const isAnalyticalSection = ANALYTICAL_SECTIONS.has(activeSection);
  const aggregationMode = filter.aggregationMode ?? 'population_weighted';

  const renderNavContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/80 select-none">
      {/* Brand Lockup */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200/70 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#0F4C81] text-white flex items-center justify-center shrink-0">
            <HeartPulse className="w-4 h-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[13px] font-bold tracking-tight text-slate-900 leading-none">
                MEDPULSE AI
              </div>
              <div className="text-[10px] text-slate-400 font-medium mt-0.5 truncate">
                Health Resilience Engine
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          className="hidden lg:inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                {group.title}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    onClick={() => navigateTo(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                      collapsed ? 'justify-center px-0 py-2' : 'px-2.5 py-1.5'
                    } ${
                      active
                        ? 'bg-[#EFF5FA] text-[#0F4C81] font-semibold'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#0F4C81]' : 'text-slate-400'
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Quiet Dataset Provenance Footer inside Sidebar */}
      {!collapsed && bootstrap && (
        <div className="p-3 border-t border-slate-200/70 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('data')}
            className="w-full text-left px-2.5 py-2 rounded-lg bg-[#F7F8FA] hover:bg-slate-100 border border-slate-200/70 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
              <span>Dataset v{bootstrap.datasetVersion.version}</span>
              <span className="font-mono-num text-[10px] text-slate-500">
                {bootstrap.countries.length}C · {bootstrap.systemsCount}S
              </span>
            </div>
            <div className="text-[10px] text-slate-500 truncate mt-0.5">
              {bootstrap.datasetVersion.label}
            </div>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 no-print ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        {renderNavContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[82vw] h-full z-10 shadow-xl">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3.5 right-3 z-20 w-7 h-7 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {renderNavContent(false)}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Single Minimal Top Bar — Zero Duplicated Controls */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-[11px] font-medium text-slate-400">
                  {activeNavMeta.groupTitle}
                </span>
                <span className="hidden sm:inline text-slate-300 text-xs">/</span>
                <h1 className="text-[15px] font-semibold tracking-tight text-slate-900 truncate">
                  {activeNavMeta.item.label}
                </h1>
              </div>
              <p className="hidden md:block text-[11px] text-slate-500 truncate -mt-0.5">
                {activeNavMeta.item.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Single authoritative Aggregation toggle on analytical pages only */}
            {isAnalyticalSection && (
              <div
                role="group"
                aria-label="Aggregation weighting"
                className="hidden sm:inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/70"
              >
                <button
                  type="button"
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      aggregationMode: 'population_weighted',
                    }))
                  }
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                    aggregationMode === 'population_weighted'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Pop-Weighted
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      aggregationMode: 'unweighted',
                    }))
                  }
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                    aggregationMode === 'unweighted'
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Simple Mean
                </button>
              </div>
            )}

            {/* Single Contextual Primary Action */}
            {activeSection === 'reports' ? (
              <button
                type="button"
                onClick={() => window.print()}
                className="h-8 px-3 text-[12px] font-semibold bg-[#0F4C81] hover:bg-[#0B3B64] text-white rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('reports')}
                className="h-8 px-3 text-[12px] font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Decision Brief</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {appError && (
            <div className="mb-5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-4">
              <span>{appError}</span>
              <button
                type="button"
                onClick={() => setDatasetRevision((r) => r + 1)}
                className="px-2.5 py-1 rounded-md bg-rose-700 text-white font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Single GlobalFilterBar — rendered ONLY on the 6 analytical pages */}
          {isAnalyticalSection && bootstrap && (
            <GlobalFilterBar
              countries={bootstrap.countries}
              dates={bootstrap.dates}
              areaTypes={bootstrap.areaTypes}
              filter={filter}
              onChange={setFilter}
            />
          )}

          {/* Active View Router */}
          {loadingBootstrap && !bootstrap ? (
            <div className="bg-white border border-slate-200/80 rounded-xl p-12 text-center text-sm text-slate-500">
              Loading validated healthcare dataset and analytical services...
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewView
                  analytics={analytics}
                  evidence={evidence}
                  loading={loadingAnalytics}
                  onNavigate={navigateTo}
                  onResetFilters={handleResetFilters}
                />
              )}

              {activeSection === 'global' && (
                <GlobalIntelligenceView
                  analytics={analytics}
                  filter={filter}
                  onResetFilters={handleResetFilters}
                  onSimulateInFutureSim={handleSimulateInFutureSim}
                />
              )}

              {activeSection === 'pandemic' && (
                <PandemicImpactView
                  analytics={analytics}
                  evidence={evidence}
                  onResetFilters={handleResetFilters}
                />
              )}

              {activeSection === 'capacity' && (
                <CapacityBacklogView
                  analytics={analytics}
                  evidence={evidence}
                  onResetFilters={handleResetFilters}
                />
              )}

              {activeSection === 'workforce' && (
                <WorkforceIntelligenceView
                  analytics={analytics}
                  evidence={evidence}
                  onResetFilters={handleResetFilters}
                />
              )}

              {activeSection === 'outcomes' && (
                <HealthOutcomesView
                  analytics={analytics}
                  evidence={evidence}
                  onResetFilters={handleResetFilters}
                />
              )}

              {activeSection === 'predictive' && bootstrap && (
                <PredictiveIntelligenceView
                  predictive={predictive}
                  countries={bootstrap.countries}
                  systems={bootstrap.systems}
                />
              )}

              {activeSection === 'optimizer' && bootstrap && (
                <ResourceOptimizationView
                  countries={bootstrap.countries}
                  analytics={analytics}
                  onScenarioSaved={refreshSavedScenarios}
                />
              )}

              {activeSection === 'futuresim' && bootstrap && (
                <FutureSimView
                  countries={bootstrap.countries}
                  systems={bootstrap.systems}
                  initialTarget={futureSimTarget}
                  onScenarioSaved={refreshSavedScenarios}
                  onSendToAdvisor={handleSendToAdvisor}
                  onOpenReports={() => navigateTo('reports')}
                />
              )}

              {activeSection === 'supplyguard' && (
                <SupplyGuardView onScenarioSaved={refreshSavedScenarios} />
              )}

              {activeSection === 'greencare' && (
                <GreenCareView onScenarioSaved={refreshSavedScenarios} />
              )}

              {activeSection === 'advisor' && (
                <AIAdvisorView
                  prefillQuestion={advisorPrefill}
                  scenarioContext={advisorScenarioContext}
                  onClearScenarioContext={() => setAdvisorScenarioContext(undefined)}
                  onNavigate={navigateTo}
                />
              )}

              {activeSection === 'reports' && (
                <ExecutiveReportsView savedScenarios={savedScenarios} />
              )}

              {activeSection === 'data' && (
                <DataManagementView onDatasetChanged={handleDatasetChanged} />
              )}

              {activeSection === 'settings' && (
                <SettingsView
                  aggregationMode={aggregationMode}
                  onChangeAggregation={(mode) =>
                    setFilter((prev) => ({ ...prev, aggregationMode: mode }))
                  }
                  datasetVersion={bootstrap?.datasetVersion ?? null}
                  savedScenarios={savedScenarios}
                  onScenariosUpdated={setSavedScenarios}
                />
              )}
            </>
          )}
        </main>

        {/* Single Quiet Institutional Disclosure Footer */}
        <footer className="mt-auto border-t border-slate-200/70 bg-white/70 px-4 sm:px-6 lg:px-8 py-3 no-print">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>{CHART_FOOTNOTE}</span>
            <span className="font-mono-num text-slate-400 shrink-0">
              MEDPULSE AI · Decision-Support Platform (Non-Clinical)
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
