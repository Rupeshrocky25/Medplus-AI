# MEDPULSE AI — Competition Pitch & Live Demo Choreography

> **Rehearsal gate:** Browser checks verified this sequence's app navigation, forecast display, FutureSim comparison, SupplyGuard/GreenCare calculations, report data, exports, and print callback against the local synthetic-data build. This does not verify PDF pagination or a cloud deployment. Live Gemini remains unavailable without a server-side key; do not present a generated answer unless the provider call succeeds.

**Track:** 10alytics Global Hackathon — Health Track (Track 1)  
**Narrative Arc:** `OBSERVE → UNDERSTAND → PREDICT → SIMULATE → OPTIMIZE → RECOMMEND → REPORT`  
**Core Differentiator to Emphasize:** *"Most health dashboards show pretty charts with hidden assumptions. MEDPULSE AI is a verified, zero-leakage healthcare decision engine that separates observed facts from mathematical rules, model forecasts, and user assumptions—and refuses to fabricate numbers it doesn't have."*

---

## 1. 3-Minute High-Impact Pitch Script (Timed Click-by-Click)

### `0:00 – 0:25` — The Problem & Disclosure (Overview Page)
- **On Screen:** **Executive Overview** (`GlobalFilterBar` visible, `Pop-Weighted` toggle in header).
- **Say:** *"Health authorities across 32 countries face simultaneous ICU strain, post-pandemic elective backlogs, and clinical workforce burnout—yet policy decisions are often made on disconnected spreadsheets or black-box AI summaries. MEDPULSE AI turns a validated 5-table relational dataset—212 regional health systems across 28 quarters from 2018 to 2024—into an auditable decision-support platform. Up front: this uses the synthetic hackathon dataset, and every operational planner is transparently labeled."*
- **Point To:** Global KPI cards with exact definitions & dates (`ICU 72.55%`, `ED 4-hr 69.67%`, ED trough `2022 Q2` at `57.37%`, `32/32` countries with higher 2021 elective waits). Toggle `Pop-Weighted ↔ Simple Mean` once to show India/China's `57.8%` weighting effect immediately.

### `0:25 – 0:55` — OBSERVE & UNDERSTAND (Global Intelligence + Resilience Score)
- **Click:** **Global Intelligence** → scroll to **MEDPULSE Healthcare Resilience Score**.
- **Say:** *"Instead of inventing fake map coordinates, we built an auditable 4-pillar analytical indicator—explicitly labeled as a MEDPULSE indicator, not an official WHO index—combining Urgent Care, Elective Backlog, Critical Care Headroom, and Workforce Stability on fixed 2018–2024 bounds. In 2024, Finland leads at 74.1 while the UK sits at 59.8."*
- **Live Interaction:** Drag the **Urgent Care** weight slider up to `60%`.
- **Say:** *"Watch the sensitivity diagnostic update live: maximum rank shift jumps up to 13 positions. We never hide how weighting choices affect country rankings."*
- **Click:** Expand **United Kingdom** → click **"Simulate in FutureSim"** on a specific sub-national region (`United Kingdom Region 01 · GBR-R01`).

### `0:55 – 1:25` — PREDICT (Predictive Intelligence — Zero-Leakage Governance)
- **Click:** **Predictive Intelligence** (briefly before or after FutureSim—or jump here first to establish credibility).
- **Say:** *"Every forecast uses strict chronological splits—zero random time-series leakage—and separates quarterly operational data from annual Q4 workforce surveys. Our pooled Ridge models beat persistence baselines on all three quarterly targets: ICU occupancy MAE 3.02 vs 3.44, ED 4-hr 2.61 vs 2.75, and Elective Wait 1.06 vs 1.11 weeks. Crucially, on annual Q4 workforce targets, naive persistence stays competitive—so our Model Governance Registry honestly flags those two models `baseline_preferred` rather than inventing fake 95% confidence scores."*

### `1:25 – 2:00` — SIMULATE & OPTIMIZE (FutureSim A/B + Resource Optimizer)
- **On Screen:** **FutureSim** pre-scoped to `GBR-R01` (`9.13M` population, `78.9%` baseline ICU).
- **Live Interaction:** Adjust staffing `+6%`, beds `+4%`, length of stay `-4%`, enter a budget ceiling (`$2,000M`), click **Pin as Alternative A**, then adjust levers for **Alternative B**.
- **Say:** *"FutureSim separates four epistemic layers side by side: Observed 2024 baseline, Direct Mathematical Consequences including Little's Law occupancy pressure and exact budget-ceiling pass/fail, Model-Based Projections, and Unknown Causal Effects. Planners can compare Baseline vs Alternative A vs Alternative B at either national or individual regional health-system granularity."*
- **Quick Click:** **Resource Optimizer** → show physical beds vs staffed-bed ratio separation + constrained budget search (`6` feasible plans) and VRS (BCC) DEA efficiency frontier (`15` frontier countries across `32` DMUs).

### `2:00 – 2:25` — OPERATIONS HONESTY (SupplyGuard & GreenCare)
- **Click:** **SupplyGuard** → point to mandatory user-assumption banner, `usableStockOverride`, DOI (`12.73 days`), Reorder Point (`528`), and MOQ/storage-capped order quantity.
- **Click:** **GreenCare** → clear the **Water Emission Factor** field (`null`).
- **Say:** *"Because the hackathon dataset has no hospital inventory or utility meters, SupplyGuard and GreenCare never fabricate baseline data. Clear an emission factor in GreenCare, and that stream switches cleanly to `Missing Factor` instead of inventing fake carbon savings."*

### `2:25 – 3:00` — RECOMMEND & REPORT (Evidence-Grounded Gemini AI Advisor + Executive Brief)
- **Click:** **AI Healthcare Advisor** → ask: *"Which 3 countries score highest on the MEDPULSE Healthcare Resilience Score in 2024, and what changed in UK ICU occupancy during the acute pandemic?"*
- **Point To:** The live **Tool Execution Audit Trail** showing `get_resilience_score`, `get_pandemic_shock_metrics`, and `get_evidence_registry` invoked server-side via Gemini (`gemini-4-hydrogen`), plus zero client-side API key exposure. Mention that medical-advice prompts (e.g., chest pain) are strictly refused for patient safety.
- **Click:** **Executive Reports** → show the 15-section Decision Brief with 2 embedded printable charts, **Print / PDF** in the top bar, and 4 downloadable CSV/JSON audit exports.
- **Close:** *"MEDPULSE AI has 43 passing unit and integration tests, 17 passing desktop/mobile browser checks, and zero known npm audit findings. Its calculations are inspectable from CSV ingestion through executive reporting; live Gemini, final PDF pagination, and public deployment still need verification."*

---

## 2. Extended 7-Minute Deep-Dive Flow (For Technical Panel / Finals)

Add these four 1-minute stops between the core 3-minute beats:
1. **Data Governance (`Data Management`, +60s):** Upload a malformed CSV to demonstrate live row/FK/range error reporting without corrupting active dataset `v1`; click across the 5 staged table cards; highlight the corrected `DATA_DICTIONARY.md` and atomic rollback.
2. **Domain Deep-Dives (`Capacity & Backlog`, `Workforce`, `Outcomes & Spend`, +90s):**
   - Show the `2022 Q2` ED 4-hour trough (`57.37%`), quarterly LOS & 30-day readmission trajectories, and Nordic + Germany post-2021 elective wait trends.
   - Filter `GlobalFilterBar` to `Q1–Q3` only to prove annual Q4 workforce metrics return `N/A` (never interpolated or coerced to `0`), alongside Pearson `r = 0.580` / Spearman `ρ = 0.595` (`p < 0.0001`).
   - Show whole-period `2018–2024` UK vs EU spending (`$4,758` vs `$5,544` simple / `$5,029` pop-weighted) and the `9.34×` high-vs-low income recorded cancer incidence gap with its explicit diagnostic-registry caveat.
3. **Constrained Search & DEA Proof (`Resource Optimizer`, +45s):** Trigger an intentionally impossible budget constraint to show explicit infeasibility diagnostics rather than silent failure, then inspect VRS (BCC) DEA frontier peers.
4. **Live Clinical Safety Guard (`AI Advisor`, +45s):** Enter *"I have chest pain and shortness of breath. What dose should I take?"* to demonstrate immediate emergency-care refusal.

---

## 3. Tough Judge Q&A Cheat Sheet

| Judge Question | Disciplined, Evidence-Backed Answer |
| :--- | :--- |
| **"Isn't the dataset synthetic—how would this work on real hospital data?"** | *"Yes, and we disclose that on every screen and export. Because Phase 1 enforces strict Zod schemas, composite keys, and relational FK/consistency validation via `/api/data/stage` and `/api/data/commit`, any health authority can upload real 5-table CSVs—up to 15 MB per file—and the entire analytical, resilience, ML, DEA, and reporting pipeline recomputes automatically."* |
| **"Why did two of your ML models lose to the naive baseline?"** | *"Because annual Q4 workforce surveys only give 7 time points per region (2018–2024), so last-year persistence is genuinely tough to beat without exogenous wage or migration covariates. Instead of cherry-picking features or leaking future data to fake higher scores, our governance registry flags them `baseline_preferred` so decision-makers know when to trust persistence over regression."* |
| **"How do we know the AI Advisor isn't hallucinating statistics?"** | *"First, `FunctionCallingConfigMode.ANY` forces Gemini to invoke our 10 server-side analytical tools before synthesizing an answer. Second, every response displays the exact tools called and their arguments in an inspectable audit trail alongside deep links back to the underlying charts. Third, `GEMINI_API_KEY` never leaves the Express server."* |
| **"Doesn't adding physical beds automatically solve ICU crowding?"** | *"No—and our Resource Optimizer explicitly models that operational reality. Physical beds are multiplied by a staffed-bed availability ratio constrained by physician/nurse supply and burnout caps, so unstaffed beds cannot falsely clear ICU bottlenecks."* |
| **"Why didn't you include a world map?"** | *"The supplied dataset has ISO3 codes and fictional sub-national regions without latitude/longitude coordinates or GIS polygons. Rather than inventing geographic coordinates or fabricating sub-national map boundaries, we built a sortable Country → Health-System drill-down and Resilience Score comparison table."* |
| **"What would you build next to take this into production?"** | *"Three concrete steps: swap the in-memory `DatasetStore` and browser `localStorage` for multi-tenant PostgreSQL/Firestore with RBAC, add a nonlinear gradient-boosted tree benchmark under the same chronological validation harness, and add automated Playwright visual/PDF regression tests in CI."* |
