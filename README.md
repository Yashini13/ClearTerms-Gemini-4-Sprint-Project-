# ClearTerms

> *Know the real cost of your loan.*

ClearTerms is a mobile-first PWA that reads a loan offer (BNPL, micro-loan, EMI or instant-loan app) and shows what it really costs, in **English, Hindi and Marathi**. It is built for first-time borrowers and small shop owners in India.

**AI reads, deterministic code calculates.** Gemini extracts the terms from a photo and explains the results in plain language. All financial math runs in pure TypeScript and comes with a visible working trail.

## Features

- **Scan an offer:** photograph or upload it to get the true APR, total extra cost and red/yellow/green warning signs.
- **Show your working:** each figure links to its formula and, where available, its place on the offer image.
- **What-if simulators:** late payment, early prepayment, and cost expressed as days of shop earnings.
- **Spoken verdict** and three questions to ask the lender.
- **Live counter advisor:** camera and voice Q&A, with a tap-to-record fallback.
- **Post-disbursal check:** compare the amount promised with the amount actually credited.
- **History and benchmarks:** saved locally, or synced to Firestore with Google Sign-In.
- **Demo mode:** four fictional sample offers that need no Gemini API calls.

## Tech stack

React 18, Vite, Tailwind CSS, Express, WebSockets, TypeScript, Gemini (`@google/genai`), Firebase (optional), Vitest, Google Cloud Run.

## Getting started

Requires Node.js 20 or later. The Docker image uses Node 22.

```bash
npm install
cp .env.example .env    # then add your GEMINI_API_KEY
npm run dev
```

Open <http://localhost:5180>. The API server runs on port 3000, and Vite proxies `/api` to it.

To try the app without an API key, open <http://localhost:5180/?demo=1>.

## Configuration

See [`.env.example`](.env.example) for every variable.

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Required for everything that calls Gemini. Server only. |
| `HMAC_SIGNING_SECRET` | Signs Live session tickets and QR receipts. Must be 32+ characters in production. |
| `GEMINI_*_MODEL` | Override the model IDs. |
| `DEFAULT_DEMO_MODE` | Set to `true` to start in demo mode. |
| `VITE_FIREBASE_*` | Optional. Without them, data stays in the browser. |

Never give a secret the `VITE_` prefix, because those values are exposed to the browser.

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run the server and client with reload |
| `npm run build` | Generate assets and build client and server |
| `npm start` | Run the production build |
| `npm run typecheck` | Type-check the project |
| `npm test` | Run the Vitest suite |
| `npm run verify:sdk` | Check the Gemini SDK setup |
| `npm run deploy:cloudrun` | Deploy to Cloud Run |

## Project structure

```text
src/shared/   Calculator, rules engine, numeric guard, schemas (no AI imports)
src/server/   Express API, Gemini services, security middleware, Live WebSocket bridge
src/client/   React PWA
tests/        Vitest tests
scripts/      Asset generation, SDK check, deployment
```

## API

| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/healthz` | Health check |
| `GET /api/firebase-config` | Public Firebase web config |
| `POST /api/session` | Issue a ticket for the Live WebSocket |
| `WS /api/live` | Live advisor |
| `POST /api/live-fallback` | Tap-to-record fallback |
| `POST /api/analyze` | Scan and audit an offer |
| `POST /api/calculate` | Deterministic math only |
| `POST /api/speak` | Text to speech |
| `POST /api/verify-disbursal` | Check the credited amount |
| `POST /api/receipt/sign`, `/api/receipt/verify` | Signed QR receipts |

## Deployment

Set `GCP_PROJECT_ID` in `.env`, sign in with `gcloud auth login`, then run:

```bash
npm run deploy:cloudrun
```

The script type-checks, tests and builds, stores secrets in GCP Secret Manager, and deploys to `asia-south1`. The service it creates is **publicly accessible** (`--allow-unauthenticated`).

## Documentation

- [Requirements](requirements.md)
- [Architecture](architecture.md)
- [Decision log](decision.md)
- [Plans](plans.md)

## Disclaimer

ClearTerms is an informational math and reading aid, not financial or legal advice. All bundled lenders and offers are fictional, and benchmark rates are illustrative sample data. To report cyber fraud in India, call **1930**.
