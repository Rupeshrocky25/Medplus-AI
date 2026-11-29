# MEDPULSE AI — System Architecture

## 1. High-Level Topology

MEDPULSE AI runs as a unified TypeScript full-stack application served from Express on port `3000`:

- **Server Entry (`server.ts`)**: Mounts Express JSON/CSV API routes under `/api/*`, attaches security headers and per-IP rate limiting, manages the versioned in-memory `DatasetStore`, executes all analytical/predictive/optimization engines server-side, proxies Gemini tool-calling requests using `process.env.GEMINI_API_KEY`, and serves the React SPA via Vite middleware in development or static `dist/` assets in production.
- **Core Analytical & Simulation Engine (`src/engine/*`)**: Pure TypeScript modules free of React UI coupling, shared by Express routes and Vitest verification suites.
- **React SPA (`src/App.tsx`, `src/components/*`, `src/lib/*`)**: Institutional light-theme command center built with React 19, Tailwind CSS v4, Apache ECharts, and typed API/storage clients.

## 2. Core Engine Modules

| Module | Responsibility |
| :--- | :--- |
| `src/engine/types.ts` | Canonical star-schema row interfaces, filter contracts, predictive/optimization/simulation payloads. |
| `src/engine/dataDictionary.ts` | Canonical 5-table schemas, 18 metric definitions with units/aggregation rules, synthetic source disclosures, and explicit data limitations. |
| `src/engine/stats.ts` | Deterministic statistical primitives (`sum`, `mean`, `median`, `weightedMean`, `percentagePointChange`, safe `relativePercentChange`, `ranking`, `correlation`, `periodComparison`, `trendSlope`). |
| `src/engine/ingestion.ts` | Papa Parse + Zod CSV validation, auto-table detection, PK/composite-key/FK/country-consistency/range checks, partial staging, and atomic versioned `DatasetStore`. |
| `src/engine/dataLoader.ts` | Bundled CSV loader (`public/assets/aistudio/*.csv`) and dynamic `buildAuditForDataset()` generator for uploaded dataset versions. |
| `src/engine/analytics.ts` | Filtered KPIs, country/system summaries, quarterly & annual trajectories, workforce correlations, and input-oriented VRS (BCC) DEA Simplex LP solver. |
| `src/engine/evidenceEngine.ts` | Phase 2 A–F analytical services (Capacity, Elective Backlog, UK vs EU Spending, Chronic/Cancer Outcomes, Workforce, Pandemic Phases) and reproducible `EvidenceRegistry`. |
| `src/engine/resilience.ts` | Defensible 4-pillar **MEDPULSE Healthcare Resilience Score** (0–100 normalized against fixed 2018–2024 panel bounds), missing-data weight renormalization, sensitivity rank-shift diagnostics, and longitudinal phase trajectory. |
| `src/engine/predictive.ts` | Phase 4 chronological zero-leakage train/validation/test forecasting across 5 targets (3 quarterly + 2 annual Q4 workforce targets), baseline comparisons, promotion governance, and `WeakMap` dataset-scoped caching. |
| `src/engine/optimizer.ts` | Phase 5 deterministic intervention scenario engine (Staffing, Bed/Capacity, Elective Backlog, Combined) and constrained discrete budget/staffing search with sensitivity sweeps. |
| `src/engine/simulators.ts` | Phase 6/7 `runPolicySimulation` (country & individual health-system scope + budget ceiling check), `runSupplyGuardSimulation`, and `runGreenCareSimulation` with strict domain validation and zero-fabrication guards. |

## 3. API Surface (`server.ts`)

- **Bootstrap & Metadata**: `GET /api/health`, `GET /api/bootstrap`, `GET /api/dictionary`
- **Data Ingestion & Versioning**: `GET /api/data/status`, `POST /api/data/stage`, `POST /api/data/commit`, `POST /api/data/clear-staging`, `POST /api/data/reset`
- **Analytical, Evidence & Resilience Services**: `POST /api/analytics`, `POST /api/evidence`, `POST /api/resilience`
- **Predictive Intelligence**: `GET /api/models`, `GET /api/models/forecast`
- **Optimization & Simulation**: `POST /api/optimize/scenario`, `POST /api/optimize/search`, `POST /api/simulate/policy`, `POST /api/simulate/supply`, `POST /api/simulate/greencare`
- **Reporting & Exports**: `GET /api/report`, `GET /api/export/countries.csv`, `GET /api/export/evidence.csv`, `GET /api/export/model-evaluation.json`, `GET /api/export/methodology-dictionary.json`
- **Evidence-Grounded AI Advisor**: `POST /api/advisor/query` (binds Gemini to 10 verified backend analytical tools via `FunctionCallingConfigMode.ANY`, with automatic retry and free-tier fallback).

## 4. UI Architecture & Anti-Duplication Design

- **Navigation**: Single collapsible left sidebar organized into 4 groups (`Intelligence`, `Forecast & Simulate`, `Operations`, `Governance & AI`) containing 15 distinct views.
- **Top Header**: Single minimal row showing section breadcrumb, the single authoritative `Pop-Weighted / Simple Mean` toggle (analytical pages only), and a single contextual action (`Decision Brief` or `Print / PDF`).
- **Filtering**: Single shared `GlobalFilterBar` mounted exclusively on the 6 analytical intelligence pages (`overview`, `global`, `pandemic`, `capacity`, `workforce`, `outcomes`).
- **Persistence**: User-configured scenarios (`Resource Optimizer`, `FutureSim`, `SupplyGuard`, `GreenCare`) persist locally via `src/lib/scenarioStore.ts` (`localStorage`) with JSON export and report inclusion.

## 5. Security & Governance Boundaries

- `GEMINI_API_KEY` stays strictly server-side (`process.env`).
- All API request bodies are validated with Zod; CSV exports neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`).
- AI Advisor responses render through safe React text/markdown components without `dangerouslySetInnerHTML`.
- Rate limiting and iframe-compatible security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) protect Express endpoints.
