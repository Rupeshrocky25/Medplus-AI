# MEDPULSE AI — Security Audit

Audit snapshot: 2026-11-29. This is a source/configuration review plus an npm advisory check, not a penetration test.

## Findings and actions

| Area | Finding | Action / status |
|---|---|---|
| Gemini secret | Server reads `GEMINI_API_KEY` from `process.env`; client code does not reference the value. `.env.example` contains a placeholder only. | No secret committed or found in the generated client bundle. Live key configuration remains unverified. |
| Unauthenticated dataset mutation | Stage, commit, reset, and staging-clear routes had no authentication. On a public single-tenant deployment, anonymous callers could alter shared in-memory data. | Production middleware now rejects these writes with 403 before parsing the request body; the data screen explains read-only production mode. Development retains upload workflows. Full authenticated admin access is still missing. |
| Input validation | CSV upload payload and row schemas use Zod; analytics filters are normalized against known dataset values; simulation endpoints catch domain validation errors. | Existing tests pass. Fuzzing and adversarial upload testing were not performed. |
| Request size | Standard JSON requests are limited to 1 MB; CSV staging is limited to 15 MB, with individual CSV text capped at 12 MB and up to 10 files. | Limits are implemented. Production-middleware rejects data writes before body parsing. |
| HTTP headers | `X-Powered-By` is disabled; `nosniff`, strict referrer policy, and a restrictive permissions policy are set. | No Content Security Policy, HSTS, or explicit frame policy was found. Hosting proxy should provide TLS/HSTS; frame policy must be compatible with the intended AI Studio embed. |
| CORS / CSRF | No permissive CORS middleware was found. API is same-origin; JSON writes require preflight cross-origin in normal browsers. | No auth/session system exists. Reassess CSRF if cookie authentication is added. |
| Rate limiting | AI Advisor has an in-memory limit of 20 requests per IP per minute. Other API routes are not rate-limited. | Suitable only for a demo. Map is process-local and not durable/distributed. |
| Error disclosure | Most advisor upstream failures are mapped to generic messages and logged server-side; some analytic handlers return exception messages. | Review before public deployment; ensure errors do not expose filesystem paths or internals. |
| CSV export | `escapeCsvCell` quotes CSV cells and prefixes spreadsheet formula characters. | Source inspected; no formula-injection regression test was added in this pass. |
| UI output | Advisor answer is rendered with React components; no `dangerouslySetInnerHTML` use found. | Source inspection only. |
| Persistence / access control | Dataset state is in-memory; scenario persistence is browser-local. No login, roles, tenant boundary, or audit log exists. | Production write API now fails closed. The platform remains a single-user demo, not an organizational deployment. |
| Dependencies | Lockfile generated; npm advisory audit reports zero known vulnerabilities. | Dependency set: 251 packages at the audit snapshot. OS-level `npm ci` clean reinstall was blocked by Windows refusing to unlink a locked Lightning CSS native binary. |

## Release security boundary

Do not deploy as a multi-user or real-health-data service until authentication, authorization, durable isolated storage, audit logging, operational rate limits, host TLS/security headers, backup, and privacy review are in place. The current synthetic dataset does not include patient-level records, but future uploaded datasets could contain sensitive information; keep public dataset writes disabled.
