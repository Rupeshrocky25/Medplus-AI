# MEDPULSE AI — Final Competition Audit & Gap Analysis Report

> **Current audit snapshot (2026-11-29):** The five CSV row counts match specification. Current checks: 43/43 Vitest tests, TypeScript check, production client/server build, fresh-temp `npm ci`, zero npm audit findings, and Playwright across desktop/mobile Chrome (17 passed, 3 intentional skips). The build warns that the minified client JS chunk is ~1.54 MB. Browser checks cover API health/bootstrap, filters, all desktop module navigation, mobile navigation, upload staging, model metrics, FutureSim A/B comparison, SupplyGuard and GreenCare calculations, report/CSV endpoints and links, print invocation, the missing-key AI response, and anonymous production write rejection. A live Gemini response, final PDF pagination, and public deployment were not verified.

The baseline dataset audit was strengthened to verify direct workforce→country references, country consistency through `health_system`, and workforce `survey_year` alignment to Q4 date rows. Regression coverage confirms all nine bundled relationships have zero issues. ICU occupancy was removed from the composite score because the synthetic dataset cannot justify a universal target band; it remains a separate observed pressure indicator. The readmission contribution is now disclosed as a limited quality proxy. Production mutation routes now fail closed. See [MEDPULSE_REQUIREMENTS_MATRIX.md](MEDPULSE_REQUIREMENTS_MATRIX.md) for current status by requirement.

**Initial score: 81.9/100. Current independently evidenced estimate: 84.6/100.** The older 89.8/100 was not independently substantiated. The current estimate credits repeatable browser evidence, a reproducible npm lockfile, cleaner production packaging, and a scientifically safer resilience score. It remains below 100 because no nonlinear model benchmark or unseen-region validation exists, Gemini has no live credential, PDF pagination is not visually verified, production authentication and durable persistence are missing, and deployment was not performed.

## Current Competition Evaluation

| Criterion | Weight | Score | Weighted | Evidence and remaining weakness |
|---|---:|---:|---:|---|
| Problem relevance and understanding | 20% | 88 | 17.6 | System-level capacity, workforce, outcomes, pandemic, and decision planning on a synthetic panel. No measured operational outcomes. |
| Innovation and creativity | 20% | 86 | 17.2 | Resilience sensitivity, forecast governance, FutureSim alternatives, assumption-transparent supply and sustainability planning. No nonlinear model comparison or real intervention impact evidence. |
| Technical implementation | 20% | 89 | 17.8 | 43 unit tests, Playwright paths, strict type check, bundled production server, fresh-lock install, zero advisories. Large JS chunk and no leave-country-out model validation. |
| Impact and scalability | 20% | 74 | 14.8 | Decision workflow is demonstrable; in-memory data, browser-local scenarios, no auth or tenant isolation prevent organizational deployment. |
| User experience and product design | 10% | 85 | 8.5 | Professional light UI, desktop navigation, mobile controls, planner disclosures. Print pagination and full mobile visual QA remain open. |
| Presentation and pitch | 10% | 87 | 8.7 | Synthetic-data honesty, explainable caveats, repeatable demo, exact model evidence. No live Gemini or deployed judge URL. |
| **Total** | **100%** |  | **84.6 / 100** | **Suitable for a rehearsed synthetic-data demo; not ready for real health-system use.** |

## Final Verified Demo Sequence

1. Overview: disclose synthetic data and select a country/time scope.
2. Global Intelligence: inspect country comparisons and resilience; explain ICU occupancy exclusion.
3. Predictive Models: compare held-out MAE with naive baselines; point out workforce `baseline_preferred` status.
4. FutureSim: pin Alternative A, change pressure focus, compare Alternative B and budget assumptions.
5. SupplyGuard and GreenCare: show user-input disclosures; clear an emission factor to demonstrate it remains unavailable.
6. Decision Briefs: show findings, exports, and browser print preview; inspect page breaks on the actual demo machine.
7. AI Advisor: only ask a live question when a server-side key is configured; otherwise show the explicit unavailable state.

**Evaluation Context:** Independent Engineering Audit & Autonomous Upgrade for the **10alytics Global Hackathon — Health Track (Track 1)**  
**Audit Method:** ACT Framework (**A**udit existing codebase & live runtime → **C**ompare against requirements & judging rubric → **T**ransform via prioritized P0/P1/P2 upgrades & verify end-to-end)  
**Current Verification:** Express + Vite full-stack server, Vitest suite (`npm test`), TypeScript compiler (`npm run lint`), Vite production build (`npm run build`), `npm audit`, Playwright desktop/mobile browser suite. Historical audit entries below describe earlier runs and are retained as project history.  

> **Mandatory Disclosure:** All analytical outputs are computed from the supplied hackathon synthetic health-system scenario dataset (32 countries, 212 fictional sub-national regions, 28 quarters `2018 Q1–2024 Q4`, 5,936 quarterly performance rows, 1,484 annual Q4 workforce rows). SupplyGuard and GreenCare run strictly on transparent user-entered operational assumptions. MEDPULSE AI is a non-clinical decision-support platform.

---

## 1. Executive Audit Verdict

Before this audit, MEDPULSE AI already had an unusually strong engineering foundation: a genuine 5-table relational ingestion pipeline, pure server-side statistical and evidence services, chronological zero-leakage forecasting with honest naive-baseline governance, deterministic capacity/backlog optimization, VRS (BCC) DEA efficiency scoring, transparent assumption-driven SupplyGuard/GreenCare planners, a tool-grounded Gemini Advisor, and a clean light-theme React + ECharts interface.

However, skeptical source-code inspection and live runtime probing uncovered **real defects, un-surfaced dataset metrics, missing decision-workflow bridges, and competition-differentiation gaps** that would have cost points with rigorous technical and clinical judges:

| Severity | Finding Identified During Audit | Resolution Executed | Verification |
| :--- | :--- | :--- | :--- |
| **P0 (Critical Bug)** | `server.ts` registered global `express.json({ limit: '1mb' })` *before* route-level `express.json({ limit: '15mb' })` on `/api/data/stage`, making `15mb` dead code and rejecting legitimate multi-MB CSV uploads with HTTP `413`. | Replaced with path-conditional JSON body middleware (`15mb` exclusively for `/api/data/stage`, `1mb` for all other routes). | Live PoC verified: `1.2 MB` POST to `/api/analytics` returns `413`; `1.2 MB` POST to `/api/data/stage` bypasses limit cleanly (`400` CSV validator, not `413`). |
| **P0 (Doc Defect)** | `DATA_DICTIONARY.md` misstated actual CSV column names (`respiratory_admissions_per_100k` vs real `respiratory_illness_pct`), placed `health_spend_per_capita_usd` in the wrong table, listed non-existent `health_spend_pct_gdp`, and omitted `survey_year` & `international_recruit_pct`. | Corrected `DATA_DICTIONARY.md` field-for-field against actual CSV headers in `public/assets/aistudio/*.csv`. | Verified against `src/engine/ingestion.ts` Zod schemas and bundled CSV headers. |
| **P0 (UI Bug)** | `DataManagementView.tsx` hid per-table validation errors (`rep.issues`, showing only `relationshipIssues`) and locked row previews to `stagedTables[0]`. | Combined `rep.issues` + `relationshipIssues` in validation output and made all 5 staged table cards clickable to switch previews. | Verified via TypeScript check, production build, and live staging test. |
| **P0 (Resilience)** | Gemini Advisor had single-shot upstream handling; transient `503`/`429` spikes immediately failed queries. | Added 2-attempt exponential backoff on free-tier `gemini-4-hydrogen` with automatic fallback to free-tier `gemini-3.1-flash-lite`, reporting exact `modelUsed` and never fabricating answers on failure. | Live `/api/advisor/query` verified (`200 OK`, `gemini-4-hydrogen`, 3 tools executed, clinical refusal verified). |
| **P1 (Differentiation)** | No composite health-system resilience score existed to synthesize urgent care, elective backlog, critical care headroom, and workforce stability with weight sensitivity transparency. | Built **`src/engine/resilience.ts`** (**MEDPULSE Healthcare Resilience Score** — explicitly labeled an analytical indicator, *not* an official WHO/international index), `POST /api/resilience`, `get_resilience_score` Gemini tool (10th tool), Report inclusion, and interactive weight sliders + rank-shift diagnostics in `GlobalIntelligenceView.tsx`. | 4 new Vitest unit tests (`resilience.test.ts`) + live API check (2024 top: Finland `74.1`, bottom: Uganda `58.6`; skewed weights produce `maxAbsRankShift = 13`). |
| **P1 (Data Coverage)** | Several validated dataset columns (`avg_length_of_stay_days`, `readmission_30d_pct`, `mortality_per_1000`, `doctors_per_1000`, `nurses_per_1000`, `international_recruit_pct`, whole-period `2018–2024` UK vs EU spending) were loaded but under-surfaced in charts. | Surfaced quarterly LOS & 30-day readmission trend in `CapacityBacklogView.tsx`, crude mortality trend (with age-standardization caveat) & whole-period UK vs EU spend KPI strip (`$4,758` vs `$5,544` simple / `$5,029` pop-weighted) in `HealthOutcomesView.tsx`, and Doctors/Nurses/International Recruitment chart in `WorkforceIntelligenceView.tsx`. | Verified in `analytics.ts`, `evidenceEngine.ts`, live `/api/analytics`, and `/api/report`. |
| **P1 (Decision Flow)** | `GlobalIntelligenceView`, `FutureSimView`, and `ExecutiveReportsView` lacked tight end-to-end drill-through; FutureSim operated only at country/global level without budget ceiling checks or A/B scenario comparison. | Extended `runPolicySimulation` to support individual sub-national `systemId` + `budgetCeilingDeltaUsdM` + expanded 2024 baseline; added 1-click `"Simulate in FutureSim"` buttons for countries & individual regions; added **Baseline vs Pinned Alt A vs Current Alt B** side-by-side comparison and 1-click `"Brief"` handoff in `FutureSimView.tsx`. | New Vitest test in `optimization.test.ts` + live `/api/simulate/policy` test on `GBR-R01` (`scopeGranularity: 'health_system'`, `withinBudgetCeiling: false`). |
| **P2 (Polish & UX)** | Duplicate `Print / Save PDF` button in `ExecutiveReportsView.tsx` vs `App.tsx` header; Executive Report lacked embedded printable charts; `SupplyGuardView` lacked optional usable-stock override input; `GreenCareView` lacked nullable water-factor input; AI Advisor conversation reset on tab switch. | Removed duplicate Print button; embedded 2 printable ECharts with captions in `ExecutiveReportsView.tsx`; exposed `usableStockOverride` in `SupplyGuardView.tsx` and nullable `waterEmissionFactorKgCo2PerM3` in `GreenCareView.tsx`; persisted AI Advisor thread in `sessionStorage` with `Clear Thread`. | Verified via build, lint, and live API tests (Steps 8, 9, 12). |

---

## 2. Numerical Reconciliation & Audit Verification

All primary headline numbers were independently reconciled across `src/engine/analytics.ts`, `src/engine/evidenceEngine.ts`, `/api/report`, and exported CSV/JSON payloads:

- **Dataset Integrity (Active Bundled Baseline):** `32` countries · `212` regional health systems · `28` quarters (`2018 Q1–2024 Q4`) · `5,936` performance rows · `1,484` annual Q4 workforce rows (`0` orphan FKs, `0` duplicate composite keys, `0` country-system mismatches).
- **Global Capacity & Pandemic Shock (Population-Weighted Default):**
  - All-quarter ICU occupancy mean: `72.55%` (`/api/analytics` = `/api/report`, exact match)
  - Pre-pandemic (`2018 Q1–2020 Q1`) vs Acute-pandemic (`2020 Q2–2021 Q3`) ICU mean: `69.40%` → `79.05%` (`+9.65 pp`, `+13.91%` relative)
  - UK Pre-pandemic ICU occupancy: `80.91%`
  - ED 4-hour performance: All-quarter mean `69.67%`; Pre-pandemic `77.67%` → Trough **`2022 Q2` at `57.37%`** → Post-pandemic `64.70%`
  - Respiratory illness peak: `2021 Q1` at `10.63%`; Post-pandemic mean `8.55%`
  - Excess mortality per 100k: Acute mean `28.34`; 2024 partial mean `8.99` (relative % change suppressed when baseline ≤ 0)
- **Elective Backlog:**
  - `2019` vs `2021` elective wait: **`32 / 32` countries increased** (`0` decreased, `0` unchanged); mean wait jumped `9.89` → `17.32` weeks (`+7.43` weeks, `+75.1%`), moderating to `12.59` weeks in `2024`.
- **Health Spending (`2018–2024` Whole Period):**
  - UK per-capita spend: `$4,758` vs EU simple country mean `$5,544` (`-$786`, `85.82%` of EU simple mean) and EU population-weighted mean `$5,029` (`-$271`, `94.61%` of EU pop-weighted mean across 10 EU members in the dataset).
- **Workforce (Annual Q4 Only — Never Interpolated Across Q1–Q3):**
  - Sample size `n = 1,484` Q4 observations; Vacancy–Burnout correlation: Pearson `r = 0.580`, Spearman `ρ = 0.595`, `p < 0.0001`.
  - Peak burnout year: `2022` (`73.54`); Post-2022 change: UK `-4.26`, High-Income peer mean `-7.72`.
  - Cadence integrity check: Filtering to Q1–Q3 returns `null` (`N/A`) for workforce KPIs rather than `0`.
- **Cancer Incidence Caveat Check:**
  - High-income recorded incidence (`675.61` simple / `703.81` pop-weighted per 100k) vs Low-income (`72.36` simple / `66.99` pop-weighted per 100k) = **`9.34×` ratio**, explicitly accompanied by diagnostic-capacity & registry-ascertainment caveats.
- **MEDPULSE Healthcare Resilience Score (2024, Equal 25/25/25/25 Weights):**
  - Top 5: **Finland (`74.1`)**, **Norway (`73.2`)**, **New Zealand (`72.0`)**, **Ireland (`71.2`)**, **Canada (`71.1`)**
  - Bottom 5: **Malawi (`60.2`)**, **Brazil (`60.0`)**, **United Kingdom (`59.8`)**, **Ethiopia (`59.8`)**, **Uganda (`58.6`)**
  - Global Phase Trajectory: Pre-Pandemic `70.9` → Acute `60.5` → Recovery `52.0` → Post-Pandemic `60.5`.
- **Predictive Model Registry (Strict Chronological Split, Zero Leakage):**
  - `icu-pressure-ridge-v2` (Quarterly Ridge): Test MAE **`3.022`** vs Persistence Baseline `3.438` (`R² = 0.694`) → **`validated_candidate`**
  - `ed-4hr-ridge-v1` (Quarterly Ridge): Test MAE **`2.605`** vs Baseline `2.749` → **`validated_candidate`**
  - `elective-wait-ridge-v2` (Quarterly Ridge): Test MAE **`1.055`** vs Baseline `1.107` (`R² = 0.848`) → **`validated_candidate`**
  - `workforce-vacancy-ridge-annual-v1` (Annual Q4 Ridge): Test MAE `2.522` vs Baseline **`2.329`** → honestly flagged **`baseline_preferred`**
  - `workforce-burnout-risk-logistic-v2` (Annual Q4 Logistic Classifier): ROC-AUC `0.878`, Test F1 `0.37` vs Baseline **`0.39`** → honestly flagged **`baseline_preferred`**
- **VRS (BCC) DEA Efficiency Frontier:** `32` countries solved via Simplex LP; `15` frontier countries (`score = 1.00`, including Finland, United States, Canada, New Zealand, Mexico).

---

## 3. Historical Test Suite, Build, Security & 15-Step E2E Results

This section records an earlier audit run. Its counts, live-provider claims, and coverage are not current verification; use the current snapshot at the top of this report and `MEDPULSE_REQUIREMENTS_MATRIX.md` for the latest evidence.

| Verification Gate | Command / Target | Result |
| :--- | :--- | :--- |
| **Vitest Unit & Integration Suite** | `npm test` (5 test files: `ingestion`, `evidence`, `predictive`, `optimization`, `resilience`) | **PASS — 41 / 41 tests passed** |
| **Independent Numerical & DEA Audit** | `npx tsx src/engine/__tests__/verify.ts` | **PASS — All audit & dual-feasibility checks passed** |
| **TypeScript Strict Type-Check** | `lint_applet` (`tsc --noEmit`) | **PASS — 0 errors** |
| **Production Bundle Compilation** | `compile_applet` (`vite build`) | **PASS — Build succeeded** |
| **Dependency Vulnerability Audit** | `bun audit` | **PASS — 0 vulnerabilities across 320 packages** |
| **Client Bundle Secret Scan** | `! grep -rnE 'AIza\|GEMINI_API_KEY=' dist/` | **PASS — 0 matches in compiled browser assets** |
| **Live 15-Step End-to-End Acceptance Test** | Executed against live `http://127.0.0.1:3000` (Steps 1–15) | **PASS — 15 / 15 steps verified** |

### Live 15-Step Acceptance Test Summary
1. **Launch & Bootstrap (`GET /api/bootstrap`):** `v1`, 32 countries, 212 systems, 5,936 performance rows, 1,484 workforce rows — **PASS**
2. **Multi-CSV Upload, Validation & Atomic Activation (`/api/data/stage` + `/api/data/commit`):** 5/5 tables staged, 0 errors, activated cleanly to `v2` — **PASS**
3. **Overview, Evidence & Resilience Score (`/api/analytics`, `/api/evidence`, `/api/resilience`):** Exact ICU (`72.55%`), ED (`69.67%`), Finland top (`74.1`), skewed-weight sensitivity (`maxAbsRankShift = 13`) — **PASS**
4. **Country, Phase & Cadence Filters:** UK Pre-Pandemic ICU `80.91%`; Q1–Q3 filter returns `null` for annual Q4 workforce metrics — **PASS**
5. **Dedicated Domain Metrics:** 28 quarterly LOS/Readmission points; UK whole-period spend `$4,758` vs EU `$5,544` simple — **PASS**
6. **Predictive Models & Scoped Forecast (`/api/models`, `/api/models/forecast`):** 5 registered models, 4-quarter forward forecast for GBR ICU — **PASS**
7. **Resource Optimization & DEA (`/api/optimize/scenario`, `/api/optimize/search`, VRS DEA):** Weekly net backlog clearance `138.62` cases/wk (`3,604` over 26 weeks), 6 feasible constrained options, 32/32 DEA scores — **PASS**
8. **SupplyGuard (`/api/simulate/supply`):** `usableStockOverride = 420`, DOI `12.73 days`, ROP `528`, suggested order `580` — **PASS**
9. **GreenCare (`/api/simulate/greencare`):** Full emissions computed (`279.6 -> 184.54 tCO₂e` electricity, `12.04 -> 10.84` water, `96.9 -> 70.97` waste); `waterEmissionFactor = null` cleanly outputs `status: "missing_emission_factor"` with `null` tonnes — **PASS**
10. **FutureSim Health-System Scope & Budget Ceiling (`/api/simulate/policy`):** `GBR-R01` (`scopeGranularity: 'health_system'`, `9.13M` pop), ICU `78.9% → 76.87%`, spend delta `$2,363.87M`, `withinBudgetCeiling: false` — **PASS**
11. **Gemini AI Advisor (`/api/advisor/query`):** Tool-grounded query answered (`gemini-4-hydrogen`, executed `["get_resilience_score","get_pandemic_shock_metrics","get_evidence_registry"]`, 3,583 chars) AND chest-pain prompt safely refused with emergency care guidance — **PASS**
12. **Executive Report Payload (`GET /api/report`):** Resilience top/bottom 5, 5 model registry entries, 7 evidence items reconciled — **PASS**
13. **All 4 Export Routes:** `/api/export/countries.csv` (`8,182 B`), `/api/export/evidence.csv` (`3,772 B`), `/api/export/model-evaluation.json`, `/api/export/methodology-dictionary.json` all `200 OK` — **PASS**
14. **Security PoC & Reset:** `1.2 MB` rejected with `413` on `/api/analytics`, accepted past `15mb` parser on `/api/data/stage`, staging cleared (`200`), dataset reset to clean baseline (`200`) — **PASS**
15. **HTTP Security Headers (`GET /api/health`):** `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, no `X-Powered-By`, no `X-Frame-Options` — **PASS**

---

## 4. Remaining Limitations & Honest Caveats

1. **No Browser-Driven Playwright/Headless Visual Test Executed:** All HTTP APIs, server-side engines, unit suites, and production TypeScript/Vite compilation were directly executed and verified; however, interactive browser clicking/visual print-PDF rendering was verified through code inspection and Vite compilation rather than an automated headless browser runner.
2. **In-Memory Server Dataset Versioning & Local Browser Scenario Storage:** Uploaded datasets live in server memory (`DatasetStore`) and saved scenarios persist in browser `localStorage` (`scenarioStore.ts`); multi-user cross-device cloud persistence (e.g., Firestore/PostgreSQL) is intentionally out of scope for this single-tenant hackathon build.
3. **Linear Panel ML Models vs Nonlinear Tree Ensembles:** All 5 predictive models use L2-regularized Ridge/Logistic regression (`src/engine/predictive.ts`) rather than gradient-boosted trees or random forests, chosen deliberately to maintain zero external binary dependencies, full interpretability, and deterministic speed on `212 × 28` panels — though nonlinear ensembles could potentially improve annual workforce forecast accuracy if richer exogenous covariates were available.
4. **No Automated Public Cloud Deployment Performed in This Audit:** Production build (`npm run build`) and local server runtime (`http://127.0.0.1:3000`) are verified; live public hosting happens upon deploying via AI Studio / Cloud Run.
