# ClearTerms — Product & Technical Requirements (`requirements.md`)

> **Brand:** ClearTerms — *"Know the real cost of your loan."* (formerly Parakh)  
> **Hackathon Track:** Gemini 4 Sprints — Finance Theme (Submission deadline: 20 Dec 2026, 11:59 PM IST)  
> **Core Principle:** **AI reads, deterministic code calculates.** Gemini never performs financial arithmetic, and every computed number shows its exact formula and source line on the offer image.

---

## 1. Confirmed Architectural Decisions

The following choices resolve all differences between `info.txt` and `plan.txt`:

1. **AI Model Stack (Paid / Credited Key via `.env`):**
   - Multimodal Extraction, Disbursal SMS Reading & Plain-Language Verdict: `gemini-4-neon`
   - Calibrated Zero-Output-Token Policy & Risk Checks: `gemini-decision-2` (`v1beta` Decisions API)
   - Live Camera + Voice Counter Advisor: `gemini-4-live` (`v1beta` Live API)
   - Spoken Verdict Narration (TTS): `gemini-3.8-flash-lite-tts` (`v1beta`, `24kHz` WAV)
   - *Configurability:* Zero hardcoded model strings in business logic; every model ID is loaded from `.env` via a single server config module.
2. **Authentication & Persistence (Hybrid Firestore + Local Fallback):**
   - **Signed-In Mode:** Firebase Authentication (`signInWithPopup` Google Sign-In) + Cloud Firestore for scan history and post-disbursal checks when `VITE_FIREBASE_*` keys are configured in `.env`.
   - **Signed-Out / Zero-Config Mode:** Automatic `localStorage` / `IndexedDB` fallback so the app works immediately even without signing in or before Firebase credentials are provided.
   - **Privacy Rule:** Raw loan images and SMS screenshots (base64/blobs) are **never** stored in Firestore.
3. **Live Counter Advisor Transport:**
   - **Server-Bridged WebSocket (`WS /api/live`)** on the Node.js + Express server. `GEMINI_API_KEY` never leaves the server; function calls execute directly against the shared deterministic calculator. Includes a **Tap-to-Record** HTTP voice fallback if live WebSocket streaming disconnects.
4. **Spoken Verdict Audio Chain (`en-IN`, `hi-IN`, `mr-IN`):**
   - **Primary:** `gemini-3.8-flash-lite-tts` via `GEMINI_API_KEY` (no separate Google Cloud TTS service account needed), cached by `(text + locale)` SHA-256 hash.
   - **Demo Mode:** Pre-generated/cached audio assets for the 4 sample offers (zero API calls).
   - **Offline / Error Fallback:** Browser `window.speechSynthesis` (`en-IN`, `hi-IN`, `mr-IN`).
5. **Deployment & Environment Target:**
   - Single **Google Cloud Run** service (`asia-south1`, HTTPS out-of-the-box for mobile camera & mic, high request timeout for WebSockets) built from a multi-stage `Dockerfile`, serving both the compiled Vite React PWA and `/api/*` + `WS /api/live`.

---

## 2. Target Audience, Positioning & Safety Guardrails

### 2.1 Target Persona
- First-time borrowers and small shop owners in India evaluating BNPL, micro-loan, consumer EMI, or instant-loan app offers in **English (`en-IN`)**, **Hindi (`hi-IN`)**, or **Marathi (`mr-IN`)** at a shop counter with minutes to decide.

### 2.2 Product Differentiation
- **Zero Prompting Skill Required:** Automatically checks flat-vs-reducing interest traps, upfront processing fees, bundled insurance, compounding late fees, foreclosure penalties, KFS/APR omissions, and predatory app signals.
- **Same Offer, Same Answer:** Pure TypeScript financial solver guarantees repeatable, auditable numbers across runs.
- **Evidence on the Paper:** Tapping any metric highlights the exact normalized bounding box on the photographed offer alongside the mathematical formula used.
- **Regional Voice at the Counter:** Live spoken Q&A and plain-language audio verdicts in Marathi, Hindi, and English, plus shop-owner "days of earnings" framing.
- *Positioning Rule:* Never claim other AI tools "cannot" read loan documents; emphasize repeatability, deterministic math, visual evidence, and regional-language counter usability.

### 2.3 Legal, Ethical & Privacy Constraints
- **Informational Only:** Flag **"warning signs"** and **"mismatch"** — **never** use legal conclusions such as *"illegal"*, *"unlawful"*, or *"scam"*, and never provide financial or legal advice.
- **Persistent Disclaimer:** Quiet, always-visible footer disclaimer in the active UI language stating ClearTerms is an informational math and reading aid, not financial or legal advice.
- **Borrower Safety Guidance:** Display RBI regulated lender verification guidance and the **1930 National Cybercrime Helpline** whenever predatory digital lending signals (contact/photo/SMS access demands, upfront pre-disbursal fee transfers, or repayment to personal UPI IDs) are detected.
- **Sample Data Policy:** Only fictional lender names and synthetic loan offers may be bundled or tested. Benchmark comparisons must be explicitly labeled as **seeded illustrative sample data**.

---

## 3. Functional Requirements

### FR-1: Home Entry, Capture & Zero-API Demo Mode
- **Supported Languages:** Switchable UI and explanation output across `English (en-IN)`, `हिंदी (hi-IN)`, and `मराठी (mr-IN)`.
- **Image Capture & Upload:**
  - Mobile rear-camera capture (`<input type="file" accept="image/*" capture="environment">`) and standard file picker (`JPEG`, `PNG`, `WebP`, client-side resize/compression if oversized).
  - SHA-256 file hash computed to reuse cached server extraction results on duplicate scans.
- **Zero-API Demo Mode:**
  - Activated via UI toggle, `?demo=1` URL parameter, or `DEFAULT_DEMO_MODE=true` env flag.
  - Preloaded with **4 fictional sample offers** (synthetic images + ground-truth extraction JSON + bounding boxes + localized verdicts + cached audio) requiring **zero Gemini API calls**:
    1. **English — Flat-Rate Trap:** Advertised "1% per month / 12% p.a. flat" hiding ~25%+ true reducing APR.
    2. **Hindi — Hidden Deductions & Compounding Penalty:** Upfront processing fee + mandatory insurance deducted from disbursal + compounding monthly late fee.
    3. **Marathi — Prepayment Lock-In Trap:** Steep early foreclosure/prepayment penalty and missing APR disclosure.
    4. **English — Transparent Fair Offer (Green Control):** Clean reducing-balance KFS offer with low fees, no prepayment penalty, and matching stated APR.

### FR-2: Multimodal Structured Extraction (`gemini-4-neon`)
- `POST /api/analyze` uses `@google/genai` (`>= 3.2.0`) with strict JSON Schema output to extract:
  - `language` (`en-IN | hi-IN | mr-IN | other`), `lender_name` (nullable), `offer_category` (`bnpl | micro_loan | emi | instant_app | other`).
  - `amount_sanctioned`, `amount_received` (nullable if unstated), `tenure_months`, `payment_frequency` (`monthly | weekly | biweekly`), `emi_amount`.
  - `stated_rate` (annualized % or periodic % with period noted), `rate_type` (`flat | reducing | unknown`), `stated_apr` (nullable), `has_kfs` (boolean).
  - `installments[]`: `{ index, due_date, amount }` (when explicit schedule is printed).
  - `fees[]`: `{ id, label, amount, percent_of_principal, type: "upfront" | "recurring" | "insurance" | "penalty", deducted_upfront: boolean, box: [ymin, xmin, ymax, xmax] }`.
  - `late_fee_terms`: `{ raw_text, fixed_amount, percent_per_month, compounds: boolean, grace_days, box }`.
  - `prepayment_penalty_terms`: `{ raw_text, percent_of_outstanding, flat_fee, lock_in_months, allowed: boolean, box }`.
  - `penalty_clauses[]`: `{ text, box }` and `predatory_clues[]`: `{ signal_type, text, box }`.
  - Field-level normalized `[ymin, xmin, ymax, xmax]` (`0–1000` scale) bounding boxes for `amount_sanctioned`, `amount_received`, `emi_amount`, `tenure_months`, `stated_rate`, and `stated_apr`.
  - `confidence` (`0.0–1.0`) and `unreadable_fields[]`.
- **User Verification & Inline Correction:**
  - Display extracted core terms so the user can edit any misread figure (e.g., blurry handwritten EMI or fee) and instantly recompute all math and flags client-side.

### FR-3: Deterministic Financial Calculator (Pure TypeScript, Zero AI)
- Implemented in a standalone shared module (`src/shared/calculator.ts`) with **zero AI SDK imports** and full **Vitest** unit test coverage against hand/spreadsheet-verified cases.
- **Core Computations & Outputs:**
  1. **Net Cash Received ($t_0$):** `amount_received` if explicitly stated, else `amount_sanctioned - sum(upfront_deducted_fees_and_insurance)`.
  2. **Cash-Flow Schedule ($t_1 \dots t_n$):** Explicit `installments[]` or uniform `emi_amount + recurring_fees` (deriving flat-rate or reducing EMI from principal/rate/tenure when EMI is omitted on paper).
  3. **True APR Solver:**
     - Deterministic **bisection solver** (high precision, e.g., $10^{-9}$ tolerance over $[0, 10]$ periodic rate) solving $\sum_{k=1}^{n} \frac{\text{CF}_k}{(1 + r)^k} = \text{Net Received}$.
     - Reports nominal annualized APR ($r \times m$, matching RBI KFS annualized percentage rate convention), effective annual rate ($(1+r)^m - 1$), periodic rate, iteration count, and solver method (`"bisection"`).
  4. **Totals & Advertised-vs-Real Delta:**
     - `total_repayment`, `total_interest`, `total_fees`, `total_extra_cost = total_repayment - net_disbursed`.
     - `flat_vs_reducing`: compares advertised rate against recomputed reducing APR, quantifying extra ₹ cost caused by flat-rate quoting and upfront fee deductions.
     - `stated_apr_mismatch`: absolute percentage-point difference if `stated_apr` is printed on the offer.
  5. **What-If: Missed / Late Payment Simulation:**
     - Computes penalty cost for $k$ late installment(s) over $d$ months, explicitly modeling flat vs. **compounding** late charges.
  6. **What-If: Early Prepayment / Foreclosure at Month $N$:**
     - Builds reducing-balance amortization table to month $N$, computes remaining principal, applies `prepayment_penalty_terms`, and shows net fee vs. remaining interest saved.
  7. **Shop-Owner Earnings Translator:**
     - Given `daily_earnings` (e.g., `₹800/day`), computes `emi_in_days`, `upfront_fees_in_days`, and `total_extra_cost_in_days`.
  8. **Post-Disbursal Net Credit Verification:**
     - Compares `promised_net_disbursal` vs `actual_sms_credited_amount`, outputting exact rupee shortfall (`undisclosed_deduction`) and percentage variance.
  9. **Auditable Working Trail (`working_trail[]`):**
     - Every output metric includes `{ id, label, value, formatted_value, formula_display, substituted_equation, inputs_used[], source_box }`.

### FR-4: Dual Risk & Policy Evaluation
- **Layer A — Configurable Deterministic Rules Engine (`rulesConfig.json` / `.ts`):**
  - Evaluates calibrated thresholds in plain code:
    - `UPFRONT_FEE_HIGH`: Upfront fees + bundled insurance $> 3\%$ (Yellow) or $> 6\%$ (Red) of sanctioned amount.
    - `PREPAYMENT_PENALTY`: Foreclosure penalty $> 0$ or lock-in restriction present (Red).
    - `COMPOUNDING_LATE_FEE`: Late fee compounds monthly/daily (Red) vs high fixed late fee (Yellow).
    - `FLAT_RATE_TRAP`: `rate_type === "flat"` and `true_apr - stated_rate >= 4.0%` (Red).
    - `APR_MISMATCH`: `|computed_apr - stated_apr| > 0.5%` (Red — labeled *"APR mismatch"*, never *"illegal"*).
    - `MISSING_KFS_APR`: No APR / KFS disclosed on offer (Yellow).
    - `PREDATORY_APP_SIGNALS`: Contact/SMS/photo permission request, upfront fee transfer before disbursal, or personal UPI repayment handle (Red + 1930 helpline banner).
    - `UNREADABLE_KEY_FIELDS`: Missing/blurry critical fields or low confidence (Yellow + *"Retake clearer photo"* prompt).
  - Overall risk verdict = worst triggered severity (`red` | `yellow` | `green`), always displayed with **color + distinct icon + text label**.
- **Layer B — Gemini Decisions API (`gemini-decision-2`, `v1beta`):**
  - Single batched zero-output-token `ai.decisions.create` call over image + extracted JSON returning calibrated probabilities & confidence for:
    - `noul` (boolean gates): `requests_sensitive_permissions`, `demands_upfront_fee`, `repayment_to_personal_account`, `missing_kfs_or_apr`, `flat_rate_language_present`.
    - `choice`: `offer_category` (`bnpl | micro_loan | emi | instant_app | other`).
    - `score`: `overall_risk_clarity` (4-level ordered transparency rubric).
  - Graceful degradation: If Decisions API returns an error or quota limit, deterministic rules still render a complete verdict with a transparent status note.

### FR-5: Grounded Plain-Language Verdict, "Ask the Lender" & TTS
- **Explanation Generation (`gemini-4-neon`):**
  - Receives **only** the verified calculation results, active flags, and user locale (`en-IN`, `hi-IN`, `mr-IN`).
  - System prompt strictly forbids inventing, rounding away, or recalculating numbers.
  - Produces:
    1. A clear 3–5 sentence spoken-friendly plain-language verdict.
    2. **3 specific "Ask the Lender" questions** targeting hidden fees, missing KFS terms, or penalties found in that offer (copyable & playable).
- **Spoken Playback (`POST /api/speak`):**
  - Calls `gemini-3.8-flash-lite-tts` (`v1beta`, `audio/wav`, `24kHz`), caches audio in memory/disk by hash, and falls back to `window.speechSynthesis` if offline or rate-limited.

### FR-6: Audit Screen & Interactive Evidence ("Show Your Working")
- **Single-Scroll Mobile Audit + 2-Column Desktop Split:**
  - Verdict banner (`Red: Warning Signs Found` / `Yellow: Check Before Signing` / `Green: Looks Clear`) + prominent **Listen Aloud** player.
  - **Advertised vs. Real Card:** Side-by-side tabular comparison (`Stated Rate` vs `True APR`, `Sanctioned` vs `In-Hand Cash`, `Total Extra Cost ₹`).
  - **Interactive Bounding-Box Overlay:**
    - Scales `[ymin, xmin, ymax, xmax]` (`0–1000`) accurately onto the rendered image container across resize/zoom.
    - Tapping a number/flag highlights its bounding box on the photo and opens the exact mathematical formula + substituted numbers; tapping a box on the photo highlights the corresponding ledger item.
  - **Shop-Owner Units Widget:** Inline editable daily income field (default `₹800/day`) updating days-of-earnings metrics live.
  - **Interactive What-If Sliders/Steppers:** Instant client-side simulation for *"Late on 1 EMI"* and *"Prepay at Month N"*.

### FR-7: Live "Friend at the Counter" Advisor (`WS /api/live`)
- **Real-Time Multimodal Session:**
  - Browser streams microphone PCM (`16kHz`) and camera JPEG frames (`<= 1 FPS` or on-tap snapshot) over `WS /api/live` to the Express server.
  - Server bridges session to `gemini-4-live` (`v1beta`), streaming `24kHz` native speech audio + live input/output transcriptions back to the client in `mr-IN`, `hi-IN`, or `en-IN`.
  - Handles interruption (`interrupted` event flushes queued client audio buffers immediately) and session resumption / compression.
- **Deterministic Tool Calling:**
  - Exposes `calculate_true_apr`, `simulate_late_payment`, `simulate_prepayment`, and `convert_to_shop_earnings` function declarations to `gemini-4-live`.
  - When the user asks *"What if I'm late once?"* or *"How much extra am I really paying?"*, the server executes the deterministic calculator, returns structured `functionResponses` to the model, and emits a live numeric callout card to the browser UI.
- **Tap-to-Record Fallback:**
  - If live WebSocket connection fails or drops on weak counter mobile data, user can hold/tap to record a voice question + current camera frame over standard HTTPS (`POST /api/live-fallback`), returning deterministic math + spoken TTS answer.

### FR-8: Post-Disbursal Check ("Did They Keep Their Word?")
- `POST /api/verify-disbursal` accepts a bank credit SMS text/screenshot or passbook photo alongside a selected saved scan (or manually entered promised net disbursal).
- `gemini-4-neon` extracts actual credited rupee amount, date, and reference text; deterministic calculator computes undisclosed deductions (`expected_net - actual_received`) and flags any discrepancy.

### FR-9: History, Hybrid Persistence & Fair-Rate Benchmarks
- **History Tab:**
  - Filter past scans by risk level (`red | yellow | green`) or language, reopen full calculation audit trails, attach post-disbursal checks, or delete records.
  - Works locally via `localStorage`/`IndexedDB` when signed out; syncs automatically to Firestore (`users/{uid}/scans/{scanId}` and `users/{uid}/scans/{scanId}/checks/{checkId}`) when signed in via Google Auth.
- **Firestore Security (`firestore.rules`):**
  - Strictly enforces `request.auth != null && request.auth.uid == userId`, allowed schema keys, field length limits, zero image blobs, and bounded list queries (`limit(25)`).
- **Seeded Fair-Rate Benchmark View:**
  - Visualizes where the offer's True APR sits relative to typical Indian credit ranges (Bank Gold Loan, Prime Personal Loan, Microfinance Loan, Credit Card / BNPL EMI), **prominently labeled as illustrative seeded reference data**.

### FR-10 to FR-13: Gemini-Ecosystem Add-On USPs & Production Security Pack
> **[PRIORITY NOTE: Implement items 1 (`GeminiNumericGuard`), 2 (`LiveVisionGovernor`), and 3 (`Cloud Run Security & Quota Shield`) at TOP PRIORITY as part of the core build; implement item 4 (`Signed Counter Promise QR Receipt`) ONLY AFTER items 1–3 and all core flows are complete and verified.]**

- **FR-10 (Priority 1 — Must Build): `GeminiNumericGuard` (Numeric Hallucination Firewall)**
  - Pure TypeScript verification middleware (`src/shared/numericGuard.ts`, zero AI calls, Vitest-covered) that inspects generated plain-language verdicts and Live advisor output transcripts in English, Hindi, and Marathi.
  - Extracts both Latin (`0–9`) and Devanagari (`०–९`) numeric literals (handling Indian comma grouping `1,20,000`, decimals, and percentages) and validates every figure against the **Calculator Allowlist** (computed APR, sanctioned/net amounts, EMI, fees, tenure, what-if outputs, and rule counts) within rounding tolerance.
  - If an unverified number ever appears, deterministically repairs or substitutes a localized template summary grounded solely in computed outputs, and surfaces a **"Math-Verified"** status indicator on the Audit UI.

- **FR-11 (Priority 2 — Must Build): `LiveVisionGovernor` (Frame-Diff + Blur Gate + Context Seed)**
  - Client-side `32×32` offscreen canvas comparator computes frame-to-frame pixel delta and Laplacian sharpness score before sending JPEG frames over `WS /api/live` to `gemini-4-live`—skipping redundant static frames and motion-blurred frames (saving ~80% Live vision tokens and exposing a live *"Frames optimized"* telemetry counter).
  - Automatically seeds the `WS /api/live` session system prompt with any active `OfferExtraction` + `CalculationResult` JSON when transitioning from the Scan tab so the user can immediately ask spoken follow-ups without re-scanning.

- **FR-12 (Priority 3 — Must Build): Cloud Run Security & Quota Shield**
  - **WebSocket Session Ticket (`POST /api/session`):** Issues short-lived (e.g., 2-minute TTL), single-use/origin-bound HMAC-SHA256 tickets required to upgrade `WS /api/live`, blocking cross-origin hijacking and unauthenticated bot socket draining.
  - **Upload & Rate Guardrails:** Strict magic-byte binary header verification (`JPEG` `FF D8 FF`, `PNG` `89 50 4E 47`, `WebP` `RIFF....WEBP`, max `4MB`), per-IP/UID token-bucket rate limiting on metered routes, and hard Live session duration caps with clean renewal.
  - **Runtime & Deployment Hardening:** `helmet` HTTP security headers (strict CSP + `Permissions-Policy: camera=(self), microphone=(self)`), regex PII scrubber stripping Aadhaar/PAN/phone patterns from logs, circuit-breaker wrapper around `gemini-decision-2` and `gemini-3.8-flash-lite-tts` so partial sub-API failures never block core APR calculation, non-root `Dockerfile` (`USER node`), and GCP Secret Manager (`--set-secrets`) deployment script.

- **FR-13 (Priority 4 — Build After Priorities 1–3): Signed "Counter Promise" Tamper-Evident QR Receipt**
  - Server signs a compact canonical payload `(offer_sha256 + lender_name + promised_net_disbursal + true_apr + emi_amount + tenure_months + timestamp)` using HMAC-SHA256 (`HMAC_SIGNING_SECRET`).
  - Client renders a downloadable/shareable **Counter Promise Audit Card** with an embedded QR code; scanning or uploading this receipt in the **Post-Disbursal Check** tab (`POST /api/receipt/verify`) cryptographically verifies integrity and pre-fills promised net disbursal without storing any raw loan image.

---

## 4. Visual Design, UX & PWA Requirements

- **Design Direction:** *Calm Daylight Editorial Fintech* — optimized for outdoor/shop-counter glare.
  - **60% Neutral Canvas:** `#F7F8FA` background, `#0F172A` primary slate ink, `#475569` secondary copy.
  - **30% Structural Surfaces:** `#FFFFFF` flat single-elevation cards with `#E2E8F0` hairline dividers (no nested cards-in-cards, no `border-l-4` slop, unboxed metadata separated by `·`).
  - **10% Accent & Semantic Tokens:** `#1E3A5F` primary CTA/active state; semantic traffic-light tokens (`#0F766E` on `#F0FDFA` Clear, `#B45309` on `#FFFBEB` Caution, `#B91C1C` on `#FEF2F2` Warning) always paired with explicit icon + text label.
- **Typography:**
  - Headings: `Plus Jakarta Sans` (`600–700`)
  - Body & Indic Scripts: `DM Sans` + `Noto Sans Devanagari` (`1.55–1.65` line height for clean Hindi/Marathi matras)
  - Numbers & Formulas: `IBM Plex Mono` with `font-variant-numeric: tabular-nums`
- **Responsive Ergonomics:**
  - Mobile (`375px–430px`): Compact `52px` header + `64px` 4-tab bottom navigation (`Scan · Live · Check · History`), total sticky chrome `< 15%` viewport height, all interactive targets `>= 44px × 44px`.
  - Desktop (`1440px`): Clean 3-zone top bar + `max-w-7xl` two-column split layout.
- **Installable PWA:**
  - `vite-plugin-pwa` manifest, `192x192`, `512x512`, maskable, and `180x180` Apple touch icons, Workbox font/static caching, non-blocking offline indicator banner, and in-app install trigger.

---

## 5. Non-Functional Requirements: Quota, Security & Deployment

- **Quota, Caching & Circuit Breakers:**
  - SHA-256 content caching on `/api/analyze` and `/api/speak`.
  - Exponential backoff with random jitter on `429` / `503` responses (never retry in tight loops).
  - Circuit-breaker isolation around `gemini-decision-2` and `gemini-3.8-flash-lite-tts` so transient sub-service limits degrade gracefully without blocking deterministic loan math.
  - Client-side request debounce/lock while scan is in flight + per-IP/UID server token-bucket rate limiter.
- **Secret Protection & Zero-Trust Hardening:**
  - `GEMINI_API_KEY` and `HMAC_SIGNING_SECRET` are read exclusively on the Node.js backend (via `.env` locally and **GCP Secret Manager** `--set-secrets` in Cloud Run) and must **never** carry a `VITE_` prefix or appear in client bundles or git history.
  - HMAC-signed short-lived tickets (`POST /api/session`) gate `WS /api/live`, magic-byte checks validate uploaded images (`<= 4MB`), `helmet` enforces strict CSP & `Permissions-Policy`, and structured Cloud Logging scrubs any Aadhaar/PAN/phone patterns.
- **Cloud Run Deployment (`asia-south1`):**
  - Single Express TypeScript server listening on `process.env.PORT || 3000` (`0.0.0.0`), serving static `dist/` assets + REST APIs + WebSocket upgrade (`/api/live`).
  - Non-root multi-stage `Dockerfile` (`USER node`) + deploy script configuring `--region asia-south1 --timeout 3600 --set-secrets` under a least-privilege service account.

---

## 6. Environment Variables Specification (`.env`)

Populate `.env` from `.env.example`:

| Variable | Scope | Required? | Default / Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server only | **Yes** (except Demo Mode) | Paid/credited Google AI Studio API key |
| `HMAC_SIGNING_SECRET` | Server only | Optional locally / **Yes** in prod | 32+ byte secret for `WS /api/live` tickets & Counter Promise QR receipts (auto-generates ephemeral dev secret if blank locally) |
| `GEMINI_EXTRACTION_MODEL` | Server only | Optional | `gemini-4-neon` |
| `GEMINI_EXPLANATION_MODEL` | Server only | Optional | `gemini-4-neon` |
| `GEMINI_DECISION_MODEL` | Server only | Optional | `gemini-decision-2` |
| `GEMINI_LIVE_MODEL` | Server only | Optional | `gemini-4-live` |
| `GEMINI_TTS_MODEL` | Server only | Optional | `gemini-3.8-flash-lite-tts` |
| `GEMINI_BETA_API_VERSION` | Server only | Optional | `v1beta` |
| `PORT` | Server only | Optional | `3000` (Cloud Run sets `8080` automatically) |
| `DEFAULT_DEMO_MODE` | Server & Client | Optional | `false` (`true` forces zero-API cached mode) |
| `VITE_FIREBASE_API_KEY` | Client (Vite) | Optional* | Firebase Web API key (*falls back to local storage if empty) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Vite) | Optional* | `<project-id>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Client (Vite) | Optional* | Firebase GCP Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Vite) | Optional* | `<project-id>.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Vite) | Optional* | Firebase Sender ID |
| `VITE_FIREBASE_APP_ID` | Client (Vite) | Optional* | Firebase Web App ID |
| `VITE_FIREBASE_DATABASE_ID` | Client (Vite) | Optional* | `(default)` or named Firestore DB ID |
| `GCP_PROJECT_ID` | Deploy CLI | Optional | Target GCP project for `gcloud run deploy` |
| `GCP_REGION` | Deploy CLI | Optional | `asia-south1` |
| `CLOUD_RUN_SERVICE` | Deploy CLI | Optional | `clearterms` |

---

## 7. Phased Implementation Order (Cut-Safe Build Sequence)

> **Priority Execution Rule:** Build Add-On Priorities **#1 (`GeminiNumericGuard`)**, **#2 (`LiveVisionGovernor`)**, and **#3 (`Cloud Run Security & Quota Shield`)** directly inside Phases 1–6 at **top priority**. Implement **#4 (`Signed Counter Promise QR Receipt`)** in Phase 7 **only after** #1–#3 and core flows are complete.

1. **Phase 1 — Project Scaffold, Calculator, `GeminiNumericGuard` (#1) & Vitest Suite:**
   - Initialize Vite + React + TypeScript + Tailwind + Express + `ws` + `helmet` + `@google/genai` (`>= 3.2.0`).
   - Build centralized config, shared types, pure TypeScript APR/fee/what-if/disbursal calculator, **`GeminiNumericGuard` (Priority #1 — Latin + Devanagari numeric firewall)**, configurable rules engine, 4 synthetic sample offers (images + JSON), and unit tests.
2. **Phase 2 — Core Backend APIs & Security/Quota Shield (#3):**
   - Implement **Cloud Run Security & Quota Shield (Priority #3 — `helmet` CSP, magic-byte upload check, IP/UID token-bucket rate limiter, `POST /api/session` HMAC WS ticket, PII regex scrubber, circuit breaker)** alongside `/api/analyze` (`gemini-4-neon` + `gemini-decision-2` + `GeminiNumericGuard`), `/api/calculate`, `/api/speak` (`gemini-3.8-flash-lite-tts`), `/api/verify-disbursal`, SHA-256 caching, 429 backoff, and Demo Mode.
3. **Phase 3 — Mobile-First Audit UI, "Show Your Working", "Math-Verified" Badge & What-Ifs:**
   - Implement Calm Daylight theme, camera/upload + 4 sample triggers, Advertised-vs-Real APR card, `"Math-Verified"` status badge, interactive bounding-box overlay + formula working drawer, Shop-Owner daily earnings converter, What-If simulators, and spoken verdict player.
4. **Phase 4 — Live "Friend at the Counter" Bridge + `LiveVisionGovernor` (#2):**
   - Implement HMAC-ticketed server-bridged `gemini-4-live` WebSocket (`16kHz` PCM mic in, `24kHz` audio out, transcripts, deterministic calculator tool calling) paired with **`LiveVisionGovernor` (Priority #2 — `32×32` frame-diff + blur gate + scanned offer JSON context seed)** + Tap-to-Record HTTP fallback.
5. **Phase 5 — Post-Disbursal Checker, Hybrid Persistence (Firebase + Local) & Benchmarks:**
   - Implement SMS/passbook mismatch checker, `localStorage` + optional Google Sign-In / Firestore sync, `firestore.rules`, and seeded Fair-Rate Benchmark chart.
6. **Phase 6 — PWA Packaging & Hardened Cloud Run Deployment (#3 Completion):**
   - Add `vite-plugin-pwa` icons/manifest, offline state, non-root `Dockerfile`, GCP Secret Manager deploy script (`asia-south1`), full typecheck, unit tests, and production build verification.
7. **Phase 7 — Post-Priority Stretch: Signed "Counter Promise" QR Receipt (#4):**
   - *Executed once Priorities #1–#3 and Phases 1–6 are green:* Add HMAC-signed Counter Promise receipt endpoints (`/api/receipt/sign`, `/api/receipt/verify`), downloadable QR Audit Card on the Scan Audit screen, and instant QR verification inside the Post-Disbursal Check tab.
