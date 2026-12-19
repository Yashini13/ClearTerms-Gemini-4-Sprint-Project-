# Automation & Deployment Scripts Specification (`scripts/spec.md`)

## 1. Purpose & Scope
`scripts/` contains developer and CI/CD CLI utilities for generating deterministic sample loan images + PWA icons, pre-flight verifying the `@google/genai` SDK surface, and deploying the hardened container to Google Cloud Run (`asia-south1`).

## 2. File-by-File Specifications

### 2.1 `generate-samples-and-icons.ts` (Phase 0.5)
- **Purpose:** Programmatically generates crisp, realistic synthetic loan offer visuals on a fixed `800×1000` coordinate canvas alongside all required PWA icon sizes so Demo Mode and `vite-plugin-pwa` work offline from Day 1.
- **Outputs Written:**
  - `public/samples/sample-1-en-flat.svg` (and `.png` if rasterizer available) — Fictional *QuickKhata Finance* ("1% per month / 12% p.a. flat").
  - `public/samples/sample-2-hi-fees.svg` — Fictional *प्रगति माइक्रोफाइनेंस* (Hindi offer with upfront processing fee, bundled insurance, and compounding monthly late fee).
  - `public/samples/sample-3-mr-prepay.svg` — Fictional *सह्याद्री पे-लेटर* (Marathi offer with 5% foreclosure penalty and missing APR).
  - `public/samples/sample-4-en-fair.svg` — Fictional *JanSeva Co-op Credit* (Transparent reducing-balance KFS offer).
  - `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (with 12% safe-zone padding), and `apple-touch-icon.png` (`180×180`).
- **Coordinate Invariant:** Because text blocks on the `800×1000` sample documents are positioned at known coordinates, their normalized `[ymin, xmin, ymax, xmax]` (`0–1000`) boxes in `src/shared/samplesData.ts` align pixel-perfectly.

### 2.2 `verify-sdk.ts` (Phase 0.5)
- **Purpose:** Pre-flight smoke check for `.env` configuration and `@google/genai` (`>= 3.2.0`) API readiness.
- **Checks Performed:**
  1. Verifies `@google/genai` package version (`>= 3.2.0`) and presence of standard generation, `v1beta` `decisions` (`ai.decisions.create`), `live` (`ai.live.connect`), and TTS surfaces.
  2. Validates `src/server/config.ts` loading without printing secret values to stdout.
  3. Optionally executes a single minimal connectivity check only when `--live` flag is passed and `GEMINI_API_KEY` is configured (0 tokens burned by default).

### 2.3 `deploy-cloudrun.sh` (Phase 6 — Priority #3 Completion)
- **Purpose:** One-command hardened deployment to Google Cloud Run (`asia-south1`).
- **Behavior:**
  1. Runs pre-deploy gates: `npm run typecheck`, `npm test`, `npm run build`, and a grep scan asserting `GEMINI_API_KEY` and `HMAC_SIGNING_SECRET` do not appear anywhere inside `dist/`.
  2. Deploys via `gcloud run deploy "${CLOUD_RUN_SERVICE:-clearterms}" --source . --region "${GCP_REGION:-asia-south1}" --timeout 3600 --allow-unauthenticated --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,HMAC_SIGNING_SECRET=HMAC_SIGNING_SECRET:latest"`.
  3. Documents least-privilege IAM setup (`roles/secretmanager.secretAccessor` only on required secrets) and outputs the HTTPS service URL.
