# MEDPULSE AI — Local and Demo Deployment Guide

## Requirements

- Node.js 20.19+ or 22.12+ (Vite 8 requirement).
- npm with network access for a fresh dependency install.
- A Gemini API key only when enabling the Advisor provider. Keep it in the server environment; never put it in client-prefixed `VITE_*` variables.

## Reproducible local setup

```powershell
npm ci
npm test
npm run lint
npm run test:e2e
```

`npm run test:e2e` builds the production bundle, starts the development API/UI for desktop and mobile Chromium checks, and exercises the separately built production server's read-only dataset-write policy. Playwright uses the locally installed Chrome channel; install Google Chrome or switch the Playwright project to a managed Playwright Chromium install on CI.

## Production-like local run

```powershell
npm run build
$env:NODE_ENV = 'production'
$env:PORT = '3000'
$env:GEMINI_API_KEY = 'your-server-side-key'
npm start
```

The build creates `dist/index.html`, bundled browser assets, and `dist/server.js`. The server serves the SPA and `/api/*` from one origin. In production, data stage/commit/reset/clear endpoints return HTTP 403 until authenticated admin access is implemented. Use the bundled synthetic data for a read-only judge demo. Unset `GEMINI_API_KEY` to keep the Advisor explicitly unavailable.

## Hosting guidance and limitations

- Set `NODE_ENV=production` and provide `PORT` from the host. The platform must run the build step with development dependencies available, then retain runtime `dependencies`.
- Provide TLS at the host or reverse proxy. Configure HTTPS-only transport, HSTS, request logging, backups, monitoring, and a health check against `/api/health`.
- The current dataset store is in-memory and resets on server restart. Scenarios remain browser-local. Do not describe this as durable or multi-tenant.
- Public dataset mutation is intentionally disabled because authentication is not present. Do not re-enable it by adding a bypass flag.
- No cloud deployment was performed: no destination, credentials, persistence service, or production access controls were configured in this audit.

## Release blockers for real organizational use

Authentication and roles, tenant isolation, durable database/version history, audit logs, backups/recovery, privacy review, a production CORS/CSRF policy if cross-origin or cookie auth is introduced, CSP/frame policy aligned to embedding, load testing, and actual hosting configuration remain required before using real organizational or patient data.
