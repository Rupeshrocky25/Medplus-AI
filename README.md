# MEDPULSE AI — Global Healthcare Resilience & Resource Optimization Platform

MEDPULSE AI is an evidence-grounded healthcare intelligence, predictive analytics, deterministic resource optimization, and executive decision-support platform built on a validated 5-table health-system dataset (`country`, `date`, `health_system`, `health_performance`, `workforce`).

> **Mandatory Data Disclosure:** Source: Hackathon synthetic health-system scenario dataset. Operational performance, workforce, and expenditure values are simulated. MEDPULSE AI is a non-clinical decision-support platform and does not provide individual patient medical advice, diagnosis, or treatment recommendations.

## Key Capabilities

1. **Data Ingestion, Validation & Modeling (Phase 1)**
   - Multi-file CSV drag-and-drop and file-select upload powered by Papa Parse and Zod schemas.
   - Primary-key, composite-key, foreign-key, country-system consistency, and numeric range validation.
   - Staging workflow with atomic activation that never corrupts the active valid dataset if an upload fails.
   - Dataset versioning, rollback to bundled baseline, and interactive searchable Data Dictionary.

2. **Healthcare Intelligence & Evidence Engine (Phase 2)**
   - Deterministic, reusable statistical primitives (`src/engine/stats.ts`) with safe division, explicit weighted vs simple mean labeling, and negative/zero baseline guards.
   - Analytical services (`src/engine/evidenceEngine.ts`) covering Capacity & Critical Care, Elective Backlog (2019→2021 shifts, Nordic + Germany post-2021 quarterly, UK vs EU annual), Health Spending, Chronic Disease & Cancer Incidence (with recorded-incidence caveat), Annual Q4 Workforce & Burnout correlations (Pearson r, Spearman ρ, exact p-value), and Pandemic Shock across all four phases.
   - Reproducible Evidence Registry (`EV-01` through `EV-07`) with provenance and caveats.

3. **Global Healthcare Command Center & Resilience Score (Phase 3)**
   - Clean, light institutional interface organized into 4 navigation groups (Intelligence, Forecast & Simulate, Operations, Governance & AI) with zero duplicated controls.
   - Single shared `GlobalFilterBar` on analytical pages supporting Country, WHO Region, Income Group, Pandemic Phase, Health-System Area Type, and Quarter Range, with honest empty-filter states.
   - Interactive Apache ECharts visualizations, Country → Health-System drill-down without invented map coordinates, and the **MEDPULSE Healthcare Resilience Score** (4-pillar composite analytical indicator with interactive weight sensitivity diagnostics).

4. **Predictive Healthcare Intelligence (Phase 4)**
   - Chronological zero-leakage train/validation/test splits across 5 targets: ICU Occupancy, ED 4-Hour Performance, Elective Waiting Time (quarterly), plus Annual Q4 Workforce Vacancy Rate and Workforce Burnout Risk Classifier (handled separately at annual Q4 frequency).
   - Direct comparison against Last-Observation and Seasonal-Naive baselines with an explicit baseline-preferred governance rule when a model does not beat the naive baseline on held-out test data.

5. **Resource Optimization Engine (Phase 5)**
   - Deterministic intervention engine across Staffing, Bed/Capacity (explicitly separating physical beds from staffed beds), Elective Backlog queue arithmetic, and Combined scenarios.
   - Constrained discrete budget and staffing search optimizer with explicit infeasibility diagnostics and sensitivity sweeps.
   - Input-oriented VRS (BCC) Data Envelopment Analysis (DEA) efficiency frontier with full DMU, orientation, and returns-to-scale methodology caveats.

6. **SupplyGuard & GreenCare Operational Planners (Phase 6)**
   - Transparent assumption-driven inventory, reorder point, MOQ/storage, usable-stock override, and expiry planning (`SupplyGuard`) and energy, water, clinical waste, and emissions planning (`GreenCare`).
   - Nullable emission factors never fabricate carbon savings when factors are omitted; zero-consumption and invalid-input edge cases are handled safely.
   - Persistent disclosure banner distinguishing user-entered planning assumptions from observed dataset records.

7. **FutureSim & Evidence-Grounded AI Advisor (Phase 7)**
   - Integrated FutureSim workspace supporting both country and individual sub-national health-system scopes, budget ceiling checks, side-by-side Alternative A vs Alternative B comparison, and strict 4-layer epistemic separation (Observed, Deterministic, Model-Based, Assumptions & Unknowns).
   - Server-side Gemini AI Advisor bound strictly to 10 live backend evidence tools with tool-call audit traces, session persistence, clickable links to analytical views, and clinical boundary enforcement.

8. **Executive Reporting & Decision Briefs (Phase 8)**
   - 15-section Executive and Technical Decision Brief with embedded printable charts, board-ready Print/PDF layout (`@media print`), and CSV/JSON exports (country summary, evidence registry, model evaluation, methodology/dictionary, saved scenarios).

## Quick Start

```bash
npm ci            # Install exact dependency tree from package-lock.json
npm test          # Run Vitest unit & integration suites
npm run lint      # TypeScript strict type-check
npm run build     # Production Vite client + bundled Express server
npm run test:e2e  # Build and run desktop/mobile Chromium acceptance tests
npm run dev       # Start full-stack Express + Vite server on http://localhost:3000
npm start         # Start production server after npm run build
```

## Environment Variables

See `.env.example` for configuration. `GEMINI_API_KEY` is consumed strictly on the server inside `server.ts` and is never exposed to the browser bundle. In production, dataset mutation endpoints are disabled until authenticated administrative access is implemented. The current dataset is in-memory and scenarios are browser-local; use only the bundled synthetic scenario data for demos.
