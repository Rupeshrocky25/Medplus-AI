# MEDPULSE AI — Technical Architecture & Methodology Report

## Current Audit Verification (2026-11-29)

- Dataset CSV counts match the requested 32 country, 28 date, 212 system, 5,936 performance, and 1,484 workforce rows.
- `npm test`: 43 tests pass. `npm run lint` passes. `npm run build` builds both Vite assets and a bundled `dist/server.js`.
- `npm ci` succeeded in a fresh temporary directory from `package-lock.json` (251 packages, zero vulnerabilities). Workspace `npm ci` itself was blocked by Windows refusing to unlink a locked Lightning CSS binary in the existing `node_modules`.
- `npm audit` reports zero known vulnerabilities. The production client JS chunk remains ~1.54 MB minified.
- Playwright: 17 pass, 3 intentional skips across desktop/mobile Chrome. Covered API health/bootstrap, filter/reset, all desktop navigation, mobile navigation/filter/upload/report, CSV staging, forecast metrics, FutureSim A/B, SupplyGuard, GreenCare missing-factor handling, report/CSV, print invocation, missing Gemini credentials, and production mutation rejection.
- Live Gemini provider response, PDF page-break/pagination inspection, and cloud deployment remain unverified.
- Baseline dataset integrity now checks fact `country_id` against both country and system, checks workforce's direct country FK, and validates Q4 survey year against the date dimension. Nine relationship checks pass on bundled data.
- Anonymous dataset mutation is rejected in production with HTTP 403 before JSON-body parsing. The client displays production read-only mode; authentication/admin workflow is still absent.
- The resilience score no longer awards lower ICU occupancy automatically. ICU occupancy remains a separate observed pressure metric because the data does not establish a clinically valid optimal band; 30-day readmission is disclosed as a limited quality proxy.

See the requirements matrix for per-feature status and limitations.

## 1. System Architecture Overview

MEDPULSE AI is a unified TypeScript full-stack healthcare intelligence and decision-support platform designed around a strict separation between **verified analytical computation** (`src/engine/*`), **server-side orchestration and security boundaries** (`server.ts`), and **declarative visualization** (`src/components/*`).

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ React 19 SPA (Tailwind CSS v4 + Apache ECharts + localStorage Scenarios)│
│ 4 Navigation Groups · 15 Views · Zero Chart-Side Statistical Math       │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Typed Fetch API (/api/*)
┌───────────────────────────────▼─────────────────────────────────────────┐
│ Express Server (server.ts · Port 3000)                                  │
│ • Split JSON Body Limits (1 MB standard / 15 MB CSV staging only)       │
│ • Security Headers (nosniff, Referrer-Policy, Permissions-Policy)       │
│ • Advisor Per-IP Sliding-Window Rate Limiter (20 req / 60 s)            │
│ • CSV Formula-Injection Sanitizer (escapeCsvCell)                       │
│ • Server-Side Gemini Tool-Calling Proxy (10 Verified Evidence Tools)    │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ Pure TypeScript Engine Calls
┌───────────────────────────────▼─────────────────────────────────────────┐
│ Core Engine Layer (src/engine/*)                                        │
│ ingestion.ts · stats.ts · analytics.ts · evidenceEngine.ts              │
│ resilience.ts · predictive.ts · optimizer.ts · simulators.ts            │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Star-Schema Data Model & Ingestion Pipeline

The platform operates on a validated 5-table relational star schema (`src/engine/ingestion.ts`, `DATA_DICTIONARY.md`):

| Table | Role | Baseline Rows | Grain / Keys |
| :--- | :--- | :---: | :--- |
| `country` | Dimension | 32 | PK `country_id`; attributes: `iso3`, `who_region`, `income_group`, `is_oecd_member`, `is_eu_member`, `healthcare_model`, `population_millions` |
| `date` | Dimension | 28 | PK `date_id`; `2018 Q1–2024 Q4`, `pandemic_phase`, `is_acute_pandemic` |
| `health_system` | Dimension | 212 | PK `system_id`, FK `country_id`; `system_code`, `area_type`, `population_thousands`, `hospitals_count` |
| `health_performance` | Quarterly Fact | 5,936 | PK `perf_id`, unique `(system_id, date_id)`, FKs `system_id`, `country_id`, `date_id` |
| `workforce` | Annual Q4 Fact | 1,484 | PK `workforce_id`, unique `(system_id, date_id)` (`quarter = 4` only), `survey_year`, staffing, vacancy, burnout, international recruitment |

### Ingestion Integrity Guarantees
1. **Schema & Range Validation:** Every uploaded CSV is parsed via Papa Parse and validated row-by-row with Zod schemas.
2. **Relational Referential Integrity:** Enforces unique primary keys, composite uniqueness on `(system_id, date_id)`, foreign-key existence, and cross-table consistency (`row.country_id === health_system[row.system_id].country_id`).
3. **Atomic Staging & Versioning:** Uploads enter a staging buffer (`/api/data/stage`). Only a complete, zero-error 5-table staging bundle can be atomically promoted (`/api/data/commit`). Failed uploads never mutate the active dataset, and one-click rollback (`/api/data/reset`) restores the bundled baseline.

---

## 3. Statistical & Analytical Methodology (`stats.ts`, `analytics.ts`, `evidenceEngine.ts`)

### 3.1 Explicit Aggregation Labeling
- **Population-Weighted Mean (Default):** Weights each regional health-system observation by `health_system.population_thousands`. Because India and China account for `57.8%` of total 32-country population, this mode reflects human-weighted global exposure.
- **Simple Mean (Toggleable):** Equal-weight arithmetic average across included observations or countries, exposing country-level structural differences without mega-population dominance.
- **Zero/Negative Baseline Protection:** Relative percent change (`(after - before) / |before|`) is explicitly suppressed (`defined: false`) whenever `baseline <= 0` (such as negative pre-pandemic excess mortality), preventing misleading percentage artifacts.
- **Cadence Discipline:** Annual Q4 workforce observations (`n = 1,484`) are never linearly interpolated across Q1–Q3. Filtering to Q1–Q3 returns `null` (`N/A`) rather than `0`.

### 3.2 MEDPULSE Healthcare Resilience Score (`src/engine/resilience.ts`)
Explicitly labeled as an **Analytical Indicator developed by MEDPULSE AI (NOT an official WHO, OECD, or international index)**, the Resilience Score synthesizes four non-redundant operational pillars on a `0–100` scale:

1. **Urgent Care Access (`urgentCare`):** `ed_4hr_pct` (higher is better)
2. **Elective Backlog Resilience (`electiveBacklog`):** `elective_wait_weeks` (inverted — lower wait scores higher)
3. **Critical Care Headroom & Quality (`criticalCare`):** equal average of inverted `icu_occupancy_pct` and inverted `readmission_30d_pct`
4. **Workforce Stability (`workforceStability`):** equal average of inverted `vacancy_rate_pct` and inverted `burnout_index`

**Mathematical Specification:**
- **Fixed Panel Normalization Bounds:** Min-max bounds `[min_m, max_m]` are anchored across the full `2018–2024` panel so longitudinal shifts (`Pre-Pandemic 70.9 → Acute 60.5 → Recovery 52.0 → Post-Pandemic 60.5`) remain comparable on an invariant scale rather than shifting with single-year cross-sections.
- **Excluded Metrics:** Crude all-cause mortality (`mortality_per_1000`, unadjusted for age structure) and recorded cancer incidence (`cancer_incidence_per_100k`, heavily confounded by screening/registry capacity — `9.34×` high-vs-low income gap) are deliberately excluded from the composite score.
- **Missing-Data Rule:** If a pillar is missing for a given filter/window, its weight is **renormalized across available pillars** (`score = Σ(w_i · p_i) / Σ(w_i)` for available `i`) and `missingPillarsCount` is reported — missing data is never imputed as `0`.
- **Interactive Weight Sensitivity:** Users can shift pillar weights dynamically; the engine recomputes `rankShift`, `maxAbsRankShift`, `meanAbsRankShift`, and `top5OverlapWithEqualWeight` against the equal-weight baseline (e.g., shifting to `60/10/15/15` produces `maxAbsRankShift = 13`), preventing opaque black-box rankings.

---

## 4. Predictive Intelligence & Chronological Validation (`src/engine/predictive.ts`)

### 4.1 Strict Zero-Leakage Protocol
- **No random row splits:** All 5 models use strict chronological train / validation / test partitions.
- **Strictly causal features:** Lagged predictors (`t-1`, `t-4` for quarterly; `y-1` for annual Q4) and static structural descriptors are computed exclusively from observations strictly preceding the forecast timestamp.
- **Dataset-scoped caching:** Model training outputs are cached via `WeakMap<StarSchemaDataset, ActivePredictiveBundle>`, automatically invalidating and retraining whenever a new dataset version is committed.

### 4.2 Verified Held-Out Evaluation Results

| Model ID | Target & Cadence | Algorithm | Held-Out Test Metric | Naive Baseline Metric | Governance Status |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `icu-pressure-ridge-v2` | `icu_occupancy_pct` (Quarterly) | Pooled Panel Ridge (`λ = 4.0`) | **MAE `3.022`** (`R² = 0.694`) | Persistence `3.438` | `validated_candidate` |
| `ed-4hr-ridge-v1` | `ed_4hr_pct` (Quarterly) | Pooled Panel Ridge (`λ = 4.0`) | **MAE `2.605`** | Persistence `2.749` | `validated_candidate` |
| `elective-wait-ridge-v2` | `elective_wait_weeks` (Quarterly) | Pooled Panel Ridge (`λ = 4.0`) | **MAE `1.055`** (`R² = 0.848`) | Persistence `1.107` | `validated_candidate` |
| `workforce-vacancy-ridge-annual-v1` | `vacancy_rate_pct` (Annual Q4) | Annual Panel Ridge (`λ = 4.0`) | MAE `2.522` | **Persistence `2.329`** | `baseline_preferred` |
| `workforce-burnout-risk-logistic-v2` | Dual-Stress Burnout Risk (Annual Q4) | L2 Logistic Regression | F1 `0.37` (ROC-AUC `0.878`) | **Naive `0.39`** | `baseline_preferred` |

**Engineering Honesty Note:** Because annual Q4 workforce panels contain only 7 annual waves (`2018–2024`), persistence baselines remain highly competitive on held-out 2024 Q4 data. Rather than hiding this or fabricating confidence scores, MEDPULSE AI surfaces both metrics side-by-side and flags both annual workforce models `baseline_preferred`.

---

## 5. Optimization, Frontier Efficiency & Operational Planners

### 5.1 Deterministic Resource Optimizer (`src/engine/optimizer.ts`)
- **Physical vs Staffed Capacity Separation:** Adding physical beds (`beds_per_1000`) does **not** automatically add operational staffed capacity; effective staffed capacity is constrained by `staffedBedRatioPct` and staffing deltas.
- **Queue Arithmetic:** Elective backlog trajectory uses explicit arithmetic: `effectiveWeeklyThroughput = (baselineWeeklyProcedures + extraSessions × proceduresPerSession) × (1 - cancellationRate)` minus `weeklyDemandInflow`.
- **Constrained Discrete Search:** Searches combinations of staffing, beds, and operating sessions against `maxAnnualBudgetUsd`, `targetIcuCeilingPct`, and `minWeeklyBacklogClearanceCases`, returning top feasible plans or explicit infeasibility diagnostics.

### 5.2 Input-Oriented VRS (BCC) DEA Frontier (`src/engine/analytics.ts`)
- **DMUs:** 32 countries evaluated on 2024 indicators.
- **Model:** Variable Returns to Scale (Banker–Charnes–Cooper) input-oriented Simplex LP solver (pure TypeScript) with dual-feasibility verification (`verify.ts`).
- **Caveats Explicitly Surfaced:** DEA frontier scores (`1.00` for 15 countries) measure *relative* efficiency within the 32-country sample under chosen inputs/outputs and do not represent absolute clinical quality or causal productivity.

### 5.3 FutureSim 4-Layer Epistemic Separation (`src/engine/simulators.ts`)
Supports Global, Country, and **individual sub-national Health-System (`systemId`)** scopes with optional `budgetCeilingDeltaUsdM` checks and **Pinned Alternative A vs Current Alternative B** comparison, explicitly partitioning every output into:
1. **Observed 2024 Dataset Baseline**
2. **Direct Mathematical Consequences** (Little's Law occupancy pressure, arithmetic spend delta & budget ceiling pass/fail)
3. **Model-Based Projections** (Ridge sensitivity estimates for ICU occupancy & elective waiting weeks)
4. **User-Entered Assumptions & Unknown Causal Effects** (explicitly naming unmodeled behavioral, epidemiological, and clinical-outcome feedbacks)

### 5.4 SupplyGuard & GreenCare Zero-Fabrication Architecture
- **SupplyGuard:** Computes `DOI = usableStock / effectiveDailyConsumption`, `ROP = effectiveDailyConsumption × leadTime + safetyStock`, and suggested order quantity constrained by MOQ, storage capacity, optional `usableStockOverride`, and expiry waste. Handles zero consumption safely (`N/A` / ∞ display).
- **GreenCare:** Computes electricity, water, and clinical/general waste reductions and cost savings. Emission factors (`grid`, `water`, `waste`) are **nullable** — omitting any factor marks that stream `missing_emission_factor` with `null` CO₂e rather than silently inventing carbon credits.

---

## 6. Evidence-Grounded Gemini AI Advisor & Security Hardening

- **Tool Grounding (`server.ts`):** Uses `@google/genai` strictly server-side with `FunctionCallingConfigMode.ANY` on Round 0 across **10 verified backend analytical tools** (`get_dataset_audit`, `get_global_kpis`, `get_country_profile`, `get_pandemic_shock_metrics`, `get_elective_backlog_analysis`, `get_workforce_analysis`, `get_efficiency_ranking`, `get_predictive_models`, `get_evidence_registry`, `get_resilience_score`).
- **Free-Tier Resilience:** Retries transient `503`/`429` errors twice on `gemini-4-hydrogen` before falling back to `gemini-3.1-flash-lite`, reporting exact `modelUsed` and tool execution traces.
- **Clinical Safety Boundary:** System instructions strictly refuse patient diagnosis, prescriptions, or triage and direct medical emergencies to licensed clinicians/emergency services.
- **Security Posture:** `GEMINI_API_KEY` server-side only (0 matches in `dist/`), path-scoped JSON body limits (`1 MB` standard / `15 MB` `/api/data/stage`), CSV formula-injection escaping (`escapeCsvCell`), per-IP Advisor rate limiting (`20/min`), iframe-safe security headers, zero `dangerouslySetInnerHTML`, and `0` vulnerabilities across `320` packages (`bun audit`).
