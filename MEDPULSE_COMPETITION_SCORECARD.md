# MEDPULSE AI — Competition Judging Scorecard (Before vs. After Upgrade)

> **Current re-audit (2026-11-29):** The 89.8 score in the historical before/after table is not independently substantiated and should not be used. Current independently evidenced score is **84.6/100**: relevance 88, innovation 86, technical 89, impact/scalability 74, UX 85, presentation 87. Playwright passed 17 desktop/mobile checks with 3 intentional mobile-only skips; 43 unit tests, type check, build, fresh-temp `npm ci`, and zero npm advisories also passed. Deductions remain for synthetic-only data, no nonlinear/unseen-region model validation, no live Gemini response, no PDF pagination QA, no authentication or durable persistence, and no deployment.

**Competition:** 10alytics Global Hackathon — Health Track (Track 1)  
**Scoring Standard:** Independent, conservative, evidence-based technical evaluation. Scores above `95` are reserved for multi-tenant, publicly deployed clinical/operational systems with external validation and automated browser E2E CI; no criterion is inflated to hide real constraints.

---

## Historical Scorecard (Earlier Project Claim — Not Current Evidence)

| Judging Criterion | Weight | Before Audit (/100) | Weighted Before | After Upgrade (/100) | Weighted After | Net Gain | Key Evidence Driving Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **1. Problem Relevance & Domain Rigor** | **20%** | 84 | 16.8 | **93** | **18.6** | +1.8 | Covers full 5-table dataset (32 countries, 212 systems, 2018–2024); now surfaces LOS, 30d readmission, crude mortality (w/ age caveat), doctors/nurses/int'l recruitment, and whole-period UK vs EU spend (`$4,758` vs `$5,544`); corrected `DATA_DICTIONARY.md`; preserves Q4 workforce cadence and physical-vs-staffed bed distinction. |
| **2. Innovation & Differentiated Insight** | **20%** | 74 | 14.8 | **89** | **17.8** | +3.0 | Added defensible 4-pillar **MEDPULSE Healthcare Resilience Score** with fixed 2018–2024 bounds, missing-data renormalization, and interactive weight-sensitivity rank-shift diagnostics (`maxAbsRankShift = 13`); sub-national FutureSim A/B comparison with 4-layer epistemic separation; 10-tool grounded Gemini Advisor with clinical safety refusal. *(Docked for omitting nonlinear tree ensembles.)* |
| **3. Technical Implementation & Quality** | **20%** | 78 | 15.6 | **89** | **17.8** | +2.2 | Fixed P0 Express `1mb` vs `15mb` JSON body-limit bug (PoC-verified `413` vs `15mb`), fixed hidden per-table CSV validation errors, added Gemini retry + free-tier fallback; **41/41** Vitest tests, **15/15** live E2E checks, `0` TS errors, `0` dependency vulnerabilities (320 pkgs), `0` secrets in `dist/`. *(Docked for linear-only ML, in-memory store, and no headless Playwright visual suite.)* |
| **4. Impact, Utility & Scalability** | **20%** | 78 | 15.6 | **86** | **17.2** | +1.6 | Connected end-to-end decision workflow: **Global Intelligence → FutureSim (Country or Individual Region + Budget Ceiling + Alt A vs Alt B) → AI Advisor → Executive Brief & 4 Exports**; added SupplyGuard `usableStockOverride` and GreenCare nullable water factor. *(Docked for single-tenant in-memory/localStorage persistence and unverified public Cloud Run deployment.)* |
| **5. User Experience & Product Design** | **10%** | 83 | 8.3 | **92** | **9.2** | +0.9 | Clean light institutional command center with zero duplicated top controls (removed duplicate Print button), clickable 5-table staging previews, 2 embedded printable ECharts with captions in Executive Reports, and `sessionStorage` Advisor persistence. *(Docked for lack of automated browser visual/PDF layout testing.)* |
| **6. Presentation, Pitch & Epistemic Honesty** | **10%** | 82 | 8.2 | **92** | **9.2** | +1.0 | Disciplined honesty: explicitly flags 2 annual Q4 workforce models as `baseline_preferred`, discloses synthetic dataset & user-entered SupplyGuard/GreenCare assumptions, labels Resilience Score as an internal analytical indicator (not WHO/international), and includes full live demo script & reconciled metrics. |
| **TOTAL WEIGHTED SCORE** | **100%** | — | **79.3 / 100** | — | **89.8 / 100** | **+10.5** | **Strong podium-contender engineering & scientific credibility; does not guarantee 1st place without live pitch execution and public deployment.** |

## Current Independently Evidenced Scorecard

| Judging Criterion | Weight | Score / 100 | Weighted points | Current evidence and deduction |
|---|---:|---:|---:|---|
| Problem relevance and understanding | 20% | 88 | 17.6 | System-level capacity, workforce, outcomes, pandemic analysis and decision planning; synthetic figures are not measured outcomes. |
| Innovation and creativity | 20% | 86 | 17.2 | Resilience sensitivity, forecast governance, FutureSim A/B, explicit SupplyGuard/GreenCare assumptions; no nonlinear model benchmark or real impact evidence. |
| Technical implementation | 20% | 89 | 17.8 | 43 unit tests, 17 browser checks, strict type check, production server bundle, fresh-lock install and zero advisories; no unseen-region model validation. |
| Impact and scalability | 20% | 74 | 14.8 | End-to-end demo workflow; in-memory dataset, local scenarios, no auth or tenant isolation. |
| User experience and product design | 10% | 85 | 8.5 | Desktop module navigation and mobile filter/upload/report paths pass; PDF pagination and comprehensive mobile visuals remain open. |
| Presentation and pitch | 10% | 87 | 8.7 | Reproducible demo with synthetic disclosure and quantified model caveats; no live Gemini response or deployed URL. |
| **Current weighted total** | **100%** |  | **84.6 / 100** | **Not 100: deployment, AI, model-generalization, persistence, authentication, and PDF gates remain incomplete.** |

---

## 2. Candid Assessment of Remaining Weaknesses

1. **No Publicly Deployed URL Verified Yet (`Impact & Scalability`):** Everything runs and passes cleanly on `http://127.0.0.1:3000` and `npm run build` succeeds, but judges evaluating remote links need a deployed Cloud Run URL smoke-tested with `GEMINI_API_KEY` set in production secrets.
2. **No Nonlinear ML Benchmark Comparison (`Innovation` / `Technical`):** While L2-regularized Ridge/Logistic models cleanly beat naive baselines on all 3 quarterly targets (`ICU`, `ED 4-hr`, `Elective Wait`) and honestly yield to persistence on annual Q4 workforce targets, adding a pure-TS gradient-boosted tree or random-forest benchmark (with identical chronological splits) would directly close the only `PARTIAL` item (`R-14`).
3. **Single-Tenant In-Memory Dataset & Browser-Local Scenarios (`Scalability`):** Uploaded datasets reset on server restart (`DatasetStore`) and saved scenarios live in `localStorage`. Multi-authority production adoption would require persistent PostgreSQL/Firestore backing with role-based access control.
4. **No Automated Browser/PDF Print Snapshot Test (`UX` / `QA`):** Adding a lightweight Playwright smoke suite covering live chart rendering, filter transitions, CSV drag-drop UI, and `@media print` PDF pagination would convert `R-22` from `UNVERIFIED` to `PASS`.

---

## 3. Highest-Leverage Remaining Actions Before Pitch Submission

1. **Deploy & Live-Smoke-Test Public URL:** Publish the built app to Cloud Run / AI Studio hosting, verify `GEMINI_API_KEY` is configured in environment secrets, and run Steps 1, 3, 11, and 13 against the public URL.
2. **Capture Live Print-to-PDF Sample Brief:** Open **Executive Reports**, select **Executive Mode**, click **Print / PDF**, inspect page breaks across the 2 embedded ECharts and 15 sections, and save a reference PDF artifact for judges.
3. **Rehearse the 3-Minute Live Demo Choreography (`MEDPULSE_DEMO_SCRIPT.md`):** Emphasize what separates MEDPULSE AI from typical hackathon dashboards—*scientific rigor* (explicit `baseline_preferred` governance, Q4 cadence integrity, non-fabricated GreenCare emissions, interactive Resilience Score weight-sensitivity transparency, and live tool-audited Gemini answers).
