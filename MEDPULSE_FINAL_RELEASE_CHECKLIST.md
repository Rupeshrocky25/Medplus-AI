# MEDPULSE AI — Final Release Checklist

Audit snapshot: 2026-11-29. This checklist is for the hackathon synthetic-data demo; production use with real health-system data is not approved by this engineering audit.

| Gate | Status | Evidence / remaining action |
|---|---|---|
| 1. Data | **PASS** | Expected row counts match. Nine baseline FK, country-consistency, and Q4 year-alignment checks pass. Synthetic disclosure remains in app and reports. |
| 2. Analytics | **PARTIAL** | Browser API/headline journeys and unit suites pass. Independently reconcile every required analytical question and aggregation before quoting all values. |
| 3. Models | **PARTIAL** | Chronological baseline comparisons and model governance pass; workforce persistence wins. No nonlinear benchmark, leave-country/region-out validation, or external validation. |
| 4. Simulation | **PASS for synthetic assumptions** | Unit tests and browser FutureSim A/B, SupplyGuard, and GreenCare calculations pass. Effects are modeled or user-entered assumptions, not observed policy results. |
| 5. AI | **BLOCKED** | Missing-key path returns 503 without fabricating an answer. Configure a server-side key and test tool grounding, timeout, quota, and clinical-boundary behavior before a live AI demo. |
| 6. Frontend | **PARTIAL** | 17 Playwright checks pass across desktop/mobile Chrome with 3 intentional mobile skips. No full mobile-page visual audit; some responsive flows are desktop-only. |
| 7. Export | **PARTIAL** | Report JSON and CSV endpoints/links pass; browser print callback fires. Actual PDF page breaks, chart pagination, and downloaded-file contents need a visual/manual pass. |
| 8. Security | **PARTIAL** | Fresh install audit reports zero known vulnerabilities; secret remains server-side; production dataset writes fail closed. Authentication, role access, durable audit logs, CSP, and privacy review remain. |
| 9. Deployment | **NOT DONE** | Production bundle and server start tested locally through Playwright. No public host, credentials, durable storage, TLS configuration, or public URL were provided/used. |
| 10. Presentation | **PASS for script** | Repeatable seven-step synthetic-data demo is documented. Rehearse once on the actual demo machine and check print preview; do not promise live Gemini without a credential. |

## Run before presenting

```powershell
npm ci
npm test
npm run lint
npm run test:e2e
```

Confirm `/api/health` reports 32 countries, 212 regions, 5,936 performance rows, and 1,484 workforce rows. Keep the application in the synthetic bundled dataset. If the AI key is absent, present the unavailable state accurately. Do not expose production dataset mutation or upload real health-system data to the single-tenant, in-memory demo.

## Release blockers for real deployment

Implement authentication/authorization, tenant-isolated durable persistence, backups, audit logs, hosting TLS/security headers and monitoring, external AI verification, model generalization work, visual PDF QA, and a deployment smoke test before calling this production-ready.
