# ClearTerms — Step-by-Step Zero-Friction Implementation Plan (`plans.md`)

> **Goal:** Execute **ClearTerms** end-to-end with zero rework, zero circular dependencies, and working test/verification gates after every phase.  
> **Runtime Baseline Detected:** `Node.js v20.20.2` · `npm 10.8.2` · Linux (`asia-south1` Cloud Run target)  
> **Priority Execution Rule:**  
> - **TOP PRIORITY (Core Build — Phases 1 to 6):**  
>   1. **`GeminiNumericGuard`** (Latin + Devanagari Numeric Hallucination Firewall + `"Math-Verified"` badge)  
>   2. **`LiveVisionGovernor`** (`32×32` Frame-Diff + Blur Gate + Scanned Offer Context Seed for `gemini-4-live`)  
>   3. **`Cloud Run Security & Quota Shield`** (HMAC WS Session Ticket, Magic-Byte Check, Rate Limiter, `helmet` CSP, PII Scrubber, Circuit Breaker, Non-Root `Dockerfile`, GCP Secret Manager Deploy Script)  
> - **SECONDARY PRIORITY (Phase 7 — Stretch):**  
>   4. **`Signed "Counter Promise" QR Receipt`** — Implement **only after** Phases 0–6 and Priorities #1–#3 are verified green.

---

## 1. Phase Dependency Graph (Why This Exact Order Eliminates Friction)

```
[Phase 0: Scaffold, Shared TS Config, Dev Proxy & Env Loader]
       │
       ▼
[Phase 0.5: SDK Smoke Check, Audio WAV Framer & 4 Synthetic Sample Assets]
       │  (Unblocks 100% offline Demo Mode + verifies @google/genai >= 3.2.0 early)
       ▼
[Phase 1: Pure TS Calculator + Rules Engine + Priority #1 GeminiNumericGuard + Vitest]
       │  (Zero AI calls; locks shared schemas & math before any API or UI touches them)
       ▼
[Phase 2: Priority #3 Security/Quota Shield + Express REST APIs + Caching/Circuit Breaker]
       │  (Every endpoint inherits rate limits, magic-byte validation, SHA-256 cache & Demo fallback)
       ▼
[Phase 3: Design System, i18n (en/hi/mr), Scan/Audit UI, Bounding Boxes & What-Ifs]
       │  (Consumes stable typed APIs + Phase 0.5 sample offers immediately)
       ▼
[Phase 4: WS /api/live Bridge + Priority #2 LiveVisionGovernor + Tap-to-Record Fallback]
       │  (Reuses Phase 1 calculator tools + Phase 2 HMAC WS ticket + Phase 3 active scan state)
       ▼
[Phase 5: Hybrid Storage (Local + Optional Firebase Auth/Firestore), Disbursal Check & Benchmarks]
       │  (Never blocks on Firebase keys; works locally first, syncs when .env keys exist)
       ▼
[Phase 6: PWA Manifest/Icons, Priority #3 Non-Root Dockerfile, Cloud Run Scripts & E2E Audit]
       │  (Production-ready deliverable complete here)
       ▼
[Phase 7 (Stretch — Post #1–#3): Priority #4 Signed "Counter Promise" QR Receipt]
```

---

## 2. Target Repository Structure (Locked Upfront in Phase 0)

Locking paths before writing code prevents import refactors later:

```text
ClearTerms-Gemini-4-Sprint-Project-/
├── .env.example
├── .gitignore
├── Dockerfile                       # Multi-stage Node 20 Alpine non-root container (Phase 6)
├── .dockerignore                    # Excludes .env, node_modules, tests from image (Phase 6)
├── firestore.rules                  # Owner-only schema-validated security rules (Phase 5)
├── firebase-blueprint.json          # Collection & field size contract (Phase 5)
├── index.html                       # Google Fonts (Plus Jakarta, DM Sans, Noto Devanagari, IBM Plex Mono)
├── package.json
├── tsconfig.json                    # Shared base + strict mode
├── vite.config.ts                   # React + Tailwind + vite-plugin-pwa + /api HTTP/WS proxy
├── vitest.config.ts
├── public/
│   ├── icons/                       # 192, 512, maskable-512, apple-touch-icon-180 PNGs
│   └── samples/                     # 4 synthetic loan offer images + cached demo WAVs
├── scripts/
│   ├── generate-samples-and-icons.ts # Deterministically generates 4 offer PNGs/SVGs + PWA icons
│   ├── verify-sdk.ts                # Smoke-checks .env & @google/genai >= 3.2.0 signatures
│   └── deploy-cloudrun.sh           # Secret Manager + asia-south1 Cloud Run deployment script
├── src/
│   ├── shared/                      # PURE TS ONLY (zero Node/DOM imports — shared by client & server)
│   │   ├── types.ts                 # OfferExtraction, CalculationResult, RuleFlag, DecisionSummary, etc.
│   │   ├── constants.ts             # Risk thresholds, seeded fair-rate benchmarks, locales
│   │   ├── calculator.ts            # Bisection APR, flat-vs-reducing, late/prepay what-ifs, disbursal delta
│   │   ├── rulesEngine.ts           # Deterministic red/yellow/green policy evaluator
│   │   ├── numericGuard.ts          # [PRIORITY #1] Latin + Devanagari numeric hallucination firewall
│   │   └── samplesData.ts           # Ground-truth JSON, bounding boxes & verdicts for 4 demo offers
│   ├── server/
│   │   ├── index.ts                 # Express + HTTP server + WS upgrade router (PORT || 3000)
│   │   ├── config.ts                # Centralized .env loader & validation (model IDs, secrets, limits)
│   │   ├── security/                # [PRIORITY #3] Cloud Run Security & Quota Shield
│   │   │   ├── headers.ts           # helmet CSP + Permissions-Policy
│   │   │   ├── rateLimiter.ts       # Per-IP / UID token-bucket middleware
│   │   │   ├── uploadValidator.ts   # Magic-byte JPEG/PNG/WebP check + 4MB cap
│   │   │   ├── sessionTicket.ts     # Short-lived HMAC-SHA256 tickets for WS /api/live & receipts
│   │   │   ├── piiScrubber.ts       # Regex redaction for Aadhaar/PAN/phone in server logs
│   │   │   └── circuitBreaker.ts    # Isolates Decisions API & TTS from core analyze pipeline
│   │   ├── services/
│   │   │   ├── cache.ts             # Content-addressable SHA-256 LRU cache (extractions & TTS WAVs)
│   │   │   ├── geminiClient.ts      # @google/genai clients (standard + v1beta) + jittered 429 backoff
│   │   │   ├── extractor.ts         # gemini-4-neon structured JSON extraction + SMS disbursal extraction
│   │   │   ├── decisions.ts         # gemini-decision-2 batched noul/choice/score evaluator
│   │   │   ├── explainer.ts         # gemini-4-neon grounded verdict + 3 questions + NumericGuard pass
│   │   │   ├── tts.ts               # gemini-3.8-flash-lite-tts + raw PCM-to-24kHz-WAV header wrapper
│   │   │   └── liveBridge.ts        # WS /api/live <-> gemini-4-live + deterministic tool execution
│   │   └── routes/
│   │       ├── session.ts           # POST /api/session (issues short-lived WS HMAC ticket)
│   │       ├── analyze.ts           # POST /api/analyze & POST /api/calculate
│   │       ├── speak.ts             # POST /api/speak
│   │       ├── verifyDisbursal.ts   # POST /api/verify-disbursal
│   │       ├── liveFallback.ts      # POST /api/live-fallback (Tap-to-Record HTTP voice fallback)
│   │       └── receipt.ts           # [PHASE 7 / PRIORITY #4] POST /api/receipt/sign & /verify
│   └── client/
│       ├── main.tsx
│       ├── App.tsx                  # Responsive shell (Mobile 4-tab thumb bar / Desktop 2-col layout)
│       ├── styles/index.css         # Calm Daylight Editorial tokens (#F7F8FA, #1E3A5F, tabular-nums)
│       ├── i18n/                    # UI copy & disclaimers in en-IN, hi-IN, mr-IN
│       ├── lib/
│       │   ├── apiClient.ts         # Typed fetch wrappers, SHA-256 file hasher, client image resizer
│       │   ├── liveVisionGovernor.ts# [PRIORITY #2] 32x32 frame-diff + Laplacian blur gate
│       │   ├── liveAudioEngine.ts   # 16kHz PCM mic capture + 24kHz gapless playback + interrupt flush
│       │   ├── speechPlayer.ts      # Server WAV player + Demo cached audio + browser TTS fallback
│       │   └── storageAdapter.ts    # Seamless LocalStorage <-> Firebase Auth/Firestore sync
│       └── components/
│           ├── HeaderBar.tsx        # Language switcher, Demo Mode indicator, optional Google Sign-In
│           ├── BottomNav.tsx        # Scan · Live · Check · History (>= 44px touch targets)
│           ├── ScanCaptureView.tsx  # Camera/upload trigger + 4 instant sample cards
│           ├── AuditResultView.tsx  # Verdict banner, "Math-Verified" badge, Advertised vs Real card
│           ├── EvidencePhotoBox.tsx # Scaled 0–1000 [ymin, xmin, ymax, xmax] interactive overlay
│           ├── WorkingTrailDrawer.tsx# Exact formula, substituted inputs & inline field correction
│           ├── ShopEarningsBar.tsx  # Daily income converter ("EMI = X days of shop earnings")
│           ├── WhatIfSimulator.tsx  # Instant client-side 1-late-payment & month-N prepay controls
│           ├── AskLenderCard.tsx    # 3 tailored questions (copyable & listenable) + 1930 safety note
│           ├── LiveAdvisorView.tsx  # Camera feed, VisionGovernor stats, waveform, tool cards, fallback
│           ├── DisbursalCheckView.tsx# SMS/passbook upload vs promised net disbursal comparator
│           ├── HistoryBenchmarksView.tsx # Saved scans filter + seeded Fair-Rate Benchmark chart
│           ├── ReceiptQrModal.tsx   # [PHASE 7 / PRIORITY #4] Downloadable Counter Promise QR Card
│           └── FooterDisclaimer.tsx # Persistent informational-only notice + offline/install banners
└── tests/
    ├── calculator.test.ts           # Hand/Excel-verified APR, flat-trap, compounding, prepay tests
    ├── rulesEngine.test.ts          # Threshold & worst-severity aggregation tests
    ├── numericGuard.test.ts         # [PRIORITY #1] Latin + Devanagari + Indian comma firewall tests
    ├── securityShield.test.ts       # [PRIORITY #3] Magic-byte, HMAC ticket TTL, PII scrubber tests
    └── liveVisionGovernor.test.ts   # [PRIORITY #2] Frame-diff & blur-gate matrix math tests
```

---

## 3. Pre-Required Steps Checklist (Before Writing Feature Code)

1. **User `.env` Setup (Non-Blocking for Phases 0, 1 & Demo Mode):**
   - Copy `.env.example` to `.env` (`cp .env.example .env`).
   - Add `GEMINI_API_KEY` before testing live Gemini calls in Phase 2/4. *(Even if `.env` is empty initially, Phases 0, 1, 3 UI, and full Demo Mode work 100% offline.)*
   - Leave `VITE_FIREBASE_*` blank until/unless Firebase project keys are ready — `storageAdapter.ts` automatically uses `localStorage` when blank.
2. **All Dependencies Installed Once in Phase 0:**
   - Avoid mid-sprint `npm install` churn that restarts dev servers or causes peer-dependency conflicts.

---

## 4. Detailed Phase-by-Phase Execution Plan

---

### Phase 0: Project Scaffold, Tooling, Fonts & Dev Proxy (Pre-Requisite Foundation)
**Why First:** Prevents TypeScript module-resolution conflicts (`ESM` vs `CJS`), Tailwind configuration drift, and CORS/WebSocket proxy headaches between Vite (`5173`) and Express (`3000`).

**Tasks:**
1. Initialize `package.json` (`"type": "module"`, Node `>=20`) and install all runtime & dev dependencies upfront:
   - **Runtime:** `react`, `react-dom`, `@google/genai` (`>=3.2.0`), `express`, `ws`, `helmet`, `dotenv`, `firebase`, `lucide-react`, `qrcode`
   - **Dev / Build / Test:** `typescript`, `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` (or `tailwindcss` + `postcss` + `autoprefixer`), `vite-plugin-pwa`, `vitest`, `tsx`, `concurrently`, `@types/node`, `@types/express`, `@types/ws`, `@types/react`, `@types/react-dom`, `@types/qrcode`
2. Create `tsconfig.json` with strict typing and clean `@shared/*` path mapping recognized by Vite, `tsx`, and `vitest`.
3. Configure `vite.config.ts`:
   - Proxy `/api` (`http://localhost:3000`) and `/api/live` (`ws://localhost:3000`, `ws: true`) so local dev mirrors single-origin Cloud Run exactly.
4. Set up `index.html` with Google Fonts (`Plus Jakarta Sans`, `DM Sans`, `Noto Sans Devanagari`, `IBM Plex Mono`) and Calm Daylight CSS variables in `src/client/styles/index.css`.
5. Create `src/server/config.ts` loading `.env` cleanly with safe defaults (`DEFAULT_DEMO_MODE`, model IDs, ephemeral dev `HMAC_SIGNING_SECRET` if unset locally, hard fail in `NODE_ENV=production` if `HMAC_SIGNING_SECRET` is missing).

**Phase 0 Exit Gate:**
- `npm run typecheck` passes with zero errors.
- Minimal Express `/api/healthz` + Vite skeleton boot together cleanly via `npm run dev`.

---

### Phase 0.5: Pre-Flight SDK Verification & Synthetic Sample Asset Generation
**Why Before Phase 1 & 2:** Eliminates two classic hackathon blockers early:
1. Catching exact `@google/genai` SDK method shapes (`v1beta` Decisions, TTS audio PCM/WAV framing, Live connect) before building services around them.
2. Generating crisp, realistic **4 fictional sample offer images** (`English Flat Trap`, `Hindi Hidden Fee + Insurance + Compounding`, `Marathi Prepayment Trap`, `English Fair Offer`) + PWA icons right away so bounding boxes and Demo Mode work from the very start.

**Tasks:**
1. Write and run `scripts/generate-samples-and-icons.ts` to deterministically render:
   - `public/samples/sample-1-en-flat.svg` (and `.png` raster) — Fictional *" QuickKhata Finance "* 1% p.m. flat offer.
   - `public/samples/sample-2-hi-fees.svg` — Fictional *" प्रगति माइक्रोफाइनेंस "* Hindi offer with upfront processing + insurance + compounding late fee.
   - `public/samples/sample-3-mr-prepay.svg` — Fictional *" सह्याद्री पे-लेटर "* Marathi offer with 5% foreclosure penalty.
   - `public/samples/sample-4-en-fair.svg` — Fictional *" JanSeva Co-op Credit "* transparent KFS reducing-balance offer.
   - `public/icons/` (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`) so PWA build never fails on missing assets.
   - Because we render the sample documents programmatically on fixed `800×1000` layouts, their `[ymin, xmin, ymax, xmax]` (`0–1000`) coordinates are **pixel-exact**!
2. Build `scripts/verify-sdk.ts` to inspect `@google/genai` exports and (if `GEMINI_API_KEY` is already in `.env`) optionally run a 1-request connectivity check; also build a reusable `pcmToWavBuffer(pcmBytes, sampleRate = 24000)` helper so raw Gemini TTS PCM bytes always play cleanly in standard `<audio>` tags across Chrome, Safari, and Android WebView.

**Phase 0.5 Exit Gate:**
- All 4 sample offer visuals and PWA icons exist in `public/`.
- `scripts/verify-sdk.ts` confirms `@google/genai >= 3.2.0` method readiness.

---

### Phase 1: Shared Schemas, Deterministic Calculator, Rules Engine & Priority #1 (`GeminiNumericGuard`)
**Why Before Backend & UI:** Locks `src/shared/` data contracts and guarantees 100% mathematical accuracy with unit tests before a single AI prompt or React component consumes them.

**Tasks:**
1. **`src/shared/types.ts` & `src/shared/constants.ts`:**
   - Define `OfferExtraction`, `BoundingBox`, `CalculationResult`, `WorkingStep`, `RuleFlag`, `DecisionEvaluation`, `VerdictPayload`, `NumericGuardReport`, `DisbursalCheckResult`, and seeded benchmark constants.
2. **`src/shared/calculator.ts` (Pure TypeScript, Zero AI):**
   - Net received cash at $t_0$ (`sanctioned - upfront_deducted_fees_and_insurance`).
   - Bisection IRR solver (`1e-9` precision) computing periodic rate, nominal annualized APR (RBI KFS standard), and effective EAR.
   - Flat-vs-reducing comparison & extra rupee cost.
   - What-if simulators: `simulateLatePayment` (flat vs compounding monthly penalty) and `simulatePrepayment` (reducing-balance outstanding principal at month $N$ + foreclosure fee vs remaining interest saved).
   - `calculateShopOwnerUnits(dailyEarnings)` and `verifyDisbursalDelta(expectedNet, actualReceived)`.
   - Full `working_trail[]` emitting human-readable formula + substituted equation + `source_box` link per metric.
3. **`src/shared/rulesEngine.ts`:**
   - Configurable JSON/TS thresholds for upfront fee %, prepayment penalty, compounding late fee, flat-rate trap, stated-APR mismatch (`"APR mismatch"`, never `"illegal"`), missing KFS, predatory app clues, and unreadable fields.
4. **`src/shared/numericGuard.ts` — [PRIORITY #1: `GeminiNumericGuard`]:**
   - Normalizes Latin (`0-9`) and Devanagari (`०-९`) digits, strips Indian/Western thousands separators (`1,20,000` / `120,000`), extracts every numeric token from generated prose or Live transcripts, and checks each against the `CalculationResult` + `OfferExtraction` allowlist (with configurable rounding tolerance, e.g., integer rupee rounding & `±0.1%` APR).
   - Provides `enforceNumericGuard(verdict, allowlist, locale)`: returns `{ verified: true, sanitizedText, flaggedTokens: [] }` or deterministically repairs/falls back to an auditable localized summary template (`en-IN`, `hi-IN`, `mr-IN`) so an unverified number **never** reaches the user.
5. **`src/shared/samplesData.ts`:**
   - Ground-truth `OfferExtraction` JSON for the 4 Phase 0.5 samples, dynamically run through `calculator.ts`, `rulesEngine.ts`, and `numericGuard.ts` so Demo Mode always reflects live code logic.
6. **Unit Tests (`tests/calculator.test.ts`, `tests/rulesEngine.test.ts`, `tests/numericGuard.test.ts`):**
   - Hand/Excel-verified test cases (including 12% flat -> ~21.46% reducing APR, upfront fee APR jump, compounding late penalty, Marathi/Hindi Devanagari digit firewall checks, and hallucinated-number rejection).

**Phase 1 Exit Gate:**
- `npm test` (`vitest run`) passes 100% of math, rules, and `GeminiNumericGuard` tests.

---

### Phase 2: Priority #3 (`Cloud Run Security & Quota Shield`) + Core Backend REST APIs
**Why Security Middleware First Inside Phase 2:** Building `src/server/security/` before `src/server/routes/` ensures every Gemini endpoint automatically gets payload validation, rate limiting, circuit breaking, PII scrubbing, and SHA-256 caching without retrofitting.

**Tasks:**
1. **`src/server/security/` — [PRIORITY #3: Security & Quota Shield Core]:**
   - `headers.ts`: `helmet` CSP allowing self, Google Fonts, data/blob URLs for local image previews, `wss:` WebSocket, and optional Firebase domains + `Permissions-Policy: camera=(self), microphone=(self)`.
   - `uploadValidator.ts`: Decodes base64/buffer prefix to verify genuine `JPEG` (`FF D8 FF`), `PNG` (`89 50 4E 47`), or `WebP` (`RIFF....WEBP`) magic bytes and rejects payloads `> 4MB`.
   - `rateLimiter.ts`: Per-IP / UID in-memory token bucket (strict bucket for metered `/api/analyze`, `/api/speak`, `/api/live-fallback`; generous bucket for deterministic `/api/calculate`).
   - `sessionTicket.ts`: Issues and verifies short-lived (`120s` TTL), origin-bound, single-use HMAC-SHA256 tickets via `POST /api/session` for `WS /api/live` upgrades.
   - `piiScrubber.ts`: Scrubs 12-digit Aadhaar patterns, PAN (`[A-Z]{5}[0-9]{4}[A-Z]`), and 10-digit Indian mobile numbers from structured JSON logs.
   - `circuitBreaker.ts`: Wraps `gemini-decision-2` and `gemini-3.8-flash-lite-tts` so 3 consecutive upstream errors/429s trip a short cooldown and return graceful fallback metadata without failing `/api/analyze`.
   - Add `tests/securityShield.test.ts` verifying magic-byte rejection, HMAC ticket expiry/replay prevention, and PII scrubbing.
2. **`src/server/services/` (Gemini Integration + Caching + Backoff):**
   - `cache.ts`: Bounded SHA-256 LRU cache for `/api/analyze` (`imageHash + locale`) and `/api/speak` (`textHash + locale`).
   - `geminiClient.ts`: Initializes standard and `v1beta` `@google/genai` clients from `config.ts`, wrapped with exponential backoff + jitter on `429`/`503`.
   - `extractor.ts`: `gemini-4-neon` multimodal JSON Schema extraction (offer scan + SMS disbursal scan).
   - `decisions.ts`: `gemini-decision-2` (`v1beta`) batched `noul`, `choice`, and `score` policy gates.
   - `explainer.ts`: `gemini-4-neon` plain-language verdict + 3 "Ask the Lender" questions strictly passed through **`GeminiNumericGuard` (Priority #1)**.
   - `tts.ts`: `gemini-3.8-flash-lite-tts` (`v1beta`) returning standard `audio/wav` (`24kHz`).
3. **`src/server/routes/`:**
   - `GET /api/healthz` (config readiness + Demo Mode status, zero token cost)
   - `POST /api/session` (issues WS HMAC ticket)
   - `POST /api/analyze` (supports instant zero-API sample/Demo Mode + live cached pipeline)
   - `POST /api/calculate` (re-runs pure math + rules when user edits an extracted field)
   - `POST /api/speak` (returns WAV audio or triggers client fallback hint if unavailable)
   - `POST /api/verify-disbursal` (extracts SMS/passbook amount + deterministic shortfall check)

**Phase 2 Exit Gate:**
- `npm test` passes (including `securityShield.test.ts`).
- `curl` tests against local server verify `/api/healthz`, `/api/analyze` (with Demo sample & magic-byte guard), `/api/calculate`, and `/api/session`.

---

### Phase 3: Mobile-First Daylight UI, Multilingual Copy, "Show Your Working" & What-Ifs
**Why Before Live WebSocket & Firebase:** Delivers the complete primary user journey (`Home -> Capture/Sample -> Audit Verdict -> Bounding-Box Evidence -> Shop-Owner Units -> What-Ifs -> Spoken Playback`) early and visually verifiable.

**Tasks:**
1. **`src/client/i18n/`:** Complete UI labels, traffic-light status text, error messages, 1930 helpline banner, and persistent legal disclaimer in `en-IN`, `hi-IN`, and `mr-IN`.
2. **`src/client/lib/apiClient.ts` & `speechPlayer.ts`:**
   - Client-side canvas image downscaler (`max 1600px` dimension, JPEG `0.85` quality) so phone camera `12MP` photos stay fast and well under the `4MB` security cap, plus SHA-256 hashing.
   - Audio controller playing `/api/speak` WAVs with seamless fallback to `window.speechSynthesis` (`mr-IN` / `hi-IN` / `en-IN`).
3. **Core Responsive Shell & Audit Components (`Calm Daylight Editorial Fintech`):**
   - `HeaderBar.tsx` + `BottomNav.tsx` (`< 15%` viewport sticky chrome, `>= 44px` tap targets) + `FooterDisclaimer.tsx`.
   - `ScanCaptureView.tsx`: Camera button (`capture="environment"`), file upload, Demo Mode toggle, and 4 one-tap sample cards.
   - `AuditResultView.tsx`:
     - Traffic-light banner (color + icon + explicit label) + **"Math-Verified by NumericGuard" badge** + Listen Aloud player.
     - **Advertised vs. Real APR** tabular comparison (`IBM Plex Mono tabular-nums`).
     - `EvidencePhotoBox.tsx` + `WorkingTrailDrawer.tsx`: Bidirectional `0–1000` `[ymin, xmin, ymax, xmax]` highlight overlay scaled via `ResizeObserver` + formula trail + inline field edit/recalculate.
     - `ShopEarningsBar.tsx`: Editable daily earnings (`₹800/day` default) converting EMI & extra cost into days of work.
     - `WhatIfSimulator.tsx`: Instant client-side `calculator.ts` sliders for *"Late once"* and *"Prepay at month N"*.
     - `AskLenderCard.tsx`: Warning checklist (unboxed clean rows), Decisions API confidence indicators, 1930 helpline guidance when predatory clues trigger, and 3 copyable/playable lender questions.

**Phase 3 Exit Gate:**
- Production Vite build (`npm run build`) compiles cleanly.
- All 4 sample offers load in English, Hindi, and Marathi with accurate bounding-box highlights, working trails, live What-If updates, and spoken playback.

---

### Phase 4: Live "Friend at the Counter" Bridge (`WS /api/live`) + Priority #2 (`LiveVisionGovernor`)
**Why After Phases 1–3:** Can directly reuse Phase 1's deterministic calculator tools, Phase 2's `POST /api/session` HMAC ticket, and Phase 3's active `OfferExtraction` context!

**Tasks:**
1. **`src/client/lib/liveVisionGovernor.ts` — [PRIORITY #2: `LiveVisionGovernor`]:**
   - Renders video frame onto an offscreen `32×32` grayscale canvas.
   - Computes normalized mean absolute frame delta (`motionDelta`) against the last transmitted frame AND a 3×3 Laplacian variance (`sharpnessScore`).
   - Only approves JPEG transmission (`<= 1 FPS`) when `(isFirstFrame || motionDelta > threshold) && sharpnessScore > blurFloor`, or when user taps *"Snap Current Page"*.
   - Tracks `framesEvaluated`, `framesSent`, and `tokenSavingsPercent` for a subtle live telemetry indicator; covered by `tests/liveVisionGovernor.test.ts`.
2. **`src/client/lib/liveAudioEngine.ts`:**
   - `useRef`-managed `16kHz` PCM microphone capture + `24kHz` gapless scheduled (`nextStartTime`) playback queue + instant buffer flush on `interrupted` server events + guaranteed `MediaStreamTrack.stop()` cleanup on tab switch/unmount.
3. **`src/server/services/liveBridge.ts` (`WS /api/live`):**
   - Verifies single-use HMAC ticket from `POST /api/session` + `Origin` header before accepting WebSocket upgrade; enforces max session timer (e.g., 3 mins with 1-tap reconnect).
   - Connects to `gemini-4-live` (`v1beta`, `Modality.AUDIO`, input/output transcription) seeded with any active `OfferExtraction` + `CalculationResult` JSON passed from the Scan tab (**Context Seed**).
   - Handles `toolCall` (`calculate_true_apr`, `simulate_late_payment`, `simulate_prepayment`, `convert_to_shop_earnings`) using `src/shared/calculator.ts`, returning `functionResponses` to Gemini and pushing live numeric callout cards (screened by `GeminiNumericGuard`) to the browser UI.
4. **`POST /api/live-fallback` & `LiveAdvisorView.tsx`:**
   - Full-height counter camera UI with waveform, bilingual/Indic live captions, numeric tool callout cards, `LiveVisionGovernor` efficiency readout, and **Tap-to-Record HTTP Fallback** if WebSocket drops on weak shop-counter mobile networks.

**Phase 4 Exit Gate:**
- `tests/liveVisionGovernor.test.ts` passes.
- WebSocket rejects unsigned/expired connections (`401/403`) and bridges valid ticketed sessions cleanly (plus Tap-to-Record fallback works over standard HTTP).

---

### Phase 5: Post-Disbursal Mismatch Checker, Hybrid Persistence (Local + Firebase) & Benchmarks
**Why Here:** Wraps around completed scan/audit objects without ever blocking core usage if Firebase `.env` keys aren't configured yet.

**Tasks:**
1. **`src/client/lib/storageAdapter.ts` (Zero-Friction Hybrid Persistence):**
   - Implements a unified `ScanRepository` (`listScans`, `saveScan`, `deleteScan`, `saveDisbursalCheck`, `getPreferences`).
   - **Always works out-of-the-box** via `localStorage` when signed out or when `VITE_FIREBASE_API_KEY` is blank.
   - When `VITE_FIREBASE_*` keys exist in `.env`, enables Google Sign-In (`signInWithPopup`) in `HeaderBar.tsx` and syncs compact, image-free records to Firestore (`users/{uid}/scans/{scanId}` and `checks/{checkId}`).
2. **Firebase Security Contract (`firebase-blueprint.json` & `firestore.rules`):**
   - Enforces `request.auth != null && request.auth.uid == userId`, strict allowed field lists, string length bounds, zero base64 image fields, and `request.query.limit <= 25`.
3. **`DisbursalCheckView.tsx` ("Did They Keep Their Word?"):**
   - Select any saved scan (or enter promised net disbursal manually) -> upload bank SMS screenshot, passbook photo, or paste SMS text -> calls `/api/verify-disbursal` -> displays exact rupee shortfall & warning card if hidden deductions occurred.
4. **`HistoryBenchmarksView.tsx`:**
   - Filter saved scans by risk (`All · Red · Yellow · Green`) and language (`en · hi · mr`), reopen full working trails, or delete scans.
   - Render **Fair-Rate Benchmark Comparison** chart comparing the active/selected scan's True APR against typical Indian loan categories, **prominently labeled as seeded illustrative sample data**.

**Phase 5 Exit Gate:**
- Saving, filtering, reopening, disbursal-checking, and deleting scans work seamlessly in signed-out `localStorage` mode and cleanly activate Firebase mode when `VITE_FIREBASE_*` keys are present.

---

### Phase 6: PWA Packaging, Priority #3 Container/Cloud Run Hardening & Full Verification
**Why Before Stretch Phase 7:** Guarantees a complete, installable, Cloud-Run-deployable hackathon submission before spending a single minute on stretch scope!

**Tasks:**
1. **Installable PWA (`vite-plugin-pwa`):**
   - Finalize manifest (`ClearTerms`, `#1E3A5F` theme, `#F7F8FA` background, standalone display, Phase 0.5 icons), Workbox font/static asset caching, non-blocking offline status pill, and Android/iOS install prompt helper.
2. **Hardened Container & Cloud Run Scripts ([PRIORITY #3 Completion]):**
   - Multi-stage `Dockerfile` (`node:20-alpine` builder -> slim `node:20-alpine` runner, `USER node`, `EXPOSE 8080`, `PORT=8080` compatible).
   - `.dockerignore` strictly excluding `.env*`, `.git`, `node_modules`, `tests`.
   - `scripts/deploy-cloudrun.sh`: Automates `gcloud run deploy clearterms --source . --region asia-south1 --timeout 3600 --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,HMAC_SIGNING_SECRET=HMAC_SIGNING_SECRET:latest"` with least-privilege service account instructions and pre-deploy checklist.
3. **End-to-End Verification Sweep:**
   - Run full `vitest` suite, `tsc --noEmit`, production `vite build` + server build, bundle secret scan (`grep` ensuring zero `GEMINI_API_KEY` leakage in `dist/`), and Express production static + API smoke test.

**Phase 6 Exit Gate (Submission-Ready Milestone):**
- Priorities **#1 (`GeminiNumericGuard`)**, **#2 (`LiveVisionGovernor`)**, and **#3 (`Cloud Run Security & Quota Shield`)** + all core tabs (`Scan`, `Live`, `Check`, `History`) pass automated tests and production build checks.

---

### Phase 7 (Post-Priority Stretch): Priority #4 — Signed "Counter Promise" QR Receipt
> **Execution Rule:** Start Phase 7 **ONLY AFTER** Phase 6 Exit Gate is 100% green.

**Tasks:**
1. **`src/server/routes/receipt.ts`:**
   - `POST /api/receipt/sign`: Canonicalizes `{ v: 1, offerHash, lenderName, sanctioned, promisedNetDisbursal, trueApr, emi, tenureMonths, riskLevel, ts }`, signs with `HMAC-SHA256` (`HMAC_SIGNING_SECRET`), and returns compact base64url token.
   - `POST /api/receipt/verify`: Constant-time `crypto.timingSafeEqual` verification returning `{ valid: boolean, payload }`.
2. **`ReceiptQrModal.tsx` & Post-Disbursal Integration:**
   - Adds *"Save Signed Counter Receipt (QR)"* on `AuditResultView.tsx` rendering a crisp printable/shareable Audit Receipt Card with QR code (via `qrcode`, zero raw loan photo stored).
   - Adds *"Verify Counter Receipt QR / Token"* inside `DisbursalCheckView.tsx` to cryptographically confirm the exact promised net disbursal before comparing with the bank credit SMS.
3. Add unit tests for canonical HMAC signing & tamper rejection in `tests/securityShield.test.ts`.

**Phase 7 Exit Gate:**
- Tampering with even 1 rupee in a signed receipt token fails `timingSafeEqual` verification; valid receipts verify and auto-populate Post-Disbursal Check cleanly.

---

## 5. Summary Time Budget (48-Hour Hackathon Pacing)

| Phase | Scope | Est. Effort | Cumulative |
| :--- | :--- | :--- | :--- |
| **Phase 0 & 0.5** | Scaffold, TS/Proxy config, SDK check, 4 synthetic sample offers + PWA icons | ~2.0 hrs | 2.0 hrs |
| **Phase 1** | Shared types, Bisection Calculator, Rules Engine, **Priority #1 `GeminiNumericGuard`**, Vitest | ~3.0 hrs | 5.0 hrs |
| **Phase 2** | **Priority #3 Security/Quota Shield** + `/analyze`, `/calculate`, `/speak`, `/verify-disbursal` | ~4.0 hrs | 9.0 hrs |
| **Phase 3** | Calm Daylight UI, `en/hi/mr` i18n, Bounding-Box Evidence, Shop Units, What-Ifs, Audio | ~5.5 hrs | 14.5 hrs |
| **Phase 4** | `WS /api/live` + **Priority #2 `LiveVisionGovernor`** + Tool Calling + Tap-to-Record Fallback | ~4.5 hrs | 19.0 hrs |
| **Phase 5** | Hybrid `localStorage`/Firestore History, `firestore.rules`, Disbursal Check, Benchmarks | ~3.5 hrs | 22.5 hrs |
| **Phase 6** | PWA Polish, **Priority #3 Non-Root `Dockerfile` & Cloud Run Secret Manager Script**, E2E QA | ~2.5 hrs | **25.0 hrs (Core + #1–#3 Complete)** |
| **Phase 7** | **Priority #4 Signed "Counter Promise" QR Receipt** *(Stretch after #1–#3)* | ~2.0 hrs | **27.0 hrs (Buffer left for live testing & demo video)** |
