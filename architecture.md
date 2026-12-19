# ClearTerms — System Architecture (`architecture.md`)

> **Product:** ClearTerms — *"Know the real cost of your loan."*  
> **Core Architectural Invariant:** **AI reads, deterministic code calculates.** Probabilistic LLMs only extract structured document fields and narrate verified outputs; every rupee, APR percentage, fee threshold, and what-if simulation is computed by deterministic TypeScript code with a full mathematical working trail.

---

## 1. Architectural Principles & Constraints

1. **Strict Separation of AI Reading and Financial Math:**
   - `src/shared/calculator.ts` and `src/shared/rulesEngine.ts` have **zero AI SDK imports** and run identically in both Node.js and the browser.
   - Gemini models never compute interest, APR, EMI totals, or disbursal shortfalls, and explanation prompts receive only pre-computed numbers with strict instructions never to invent or alter figures.
2. **Server-Only Secret & Session Boundary:**
   - `GEMINI_API_KEY` and `HMAC_SIGNING_SECRET` reside strictly in server memory (`.env` / Cloud Run env vars) and are never exposed via `VITE_*` variables or client bundles.
   - Live multimodal voice/video sessions traverse a server-bridged WebSocket (`WS /api/live`) guarded by short-lived HMAC session tickets.
3. **Resilience, Quota Defense & Zero-API Demo Mode:**
   - Content-addressable `SHA-256` LRU caching (`CACHE_MAX_ENTRIES`) prevents duplicate extraction and TTS calls.
   - Server Gemini wrappers enforce exponential backoff with random jitter on `429`/`503` responses (no tight retry loops).
   - **Demo Mode** (`?demo=1`, UI toggle, or `DEFAULT_DEMO_MODE=true`) serves 4 pre-verified synthetic sample offers (English, Hindi, Marathi) with cached bounding boxes, calculations, verdicts, and audio using **zero API calls**.
4. **Hybrid Persistence & Borrower Image Privacy:**
   - Works out-of-the-box signed out via `localStorage` / `IndexedDB` and syncs seamlessly to **Firebase Firestore** when authenticated via Google Sign-In.
   - Uploaded loan photos and SMS/passbook screenshots remain ephemeral in browser memory during analysis and are **never** persisted to Firestore.
5. **Informational Safety Guardrails:**
   - Outputs surface *"warning signs"* and *"APR mismatch"* — never legal conclusions (*"illegal"*, *"scam"*) — alongside a persistent disclaimer, RBI regulated-lender guidance, and the **1930 National Cybercrime Helpline** when predatory digital lending signals appear.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Browser — Mobile-First React + Vite PWA"]
        UI["4-Tab UI Shell (Scan · Live · Check · History)"]
        Overlay["Bounding-Box Evidence Overlay (0-1000 Scale)"]
        ClientCalc["Shared Deterministic Calculator & Rules (TypeScript)"]
        DemoStore["Bundled 4 Synthetic Demo Offers + Cached Audio"]
        LocalDB["Local Fallback Store (localStorage / IndexedDB)"]
        FBClient["Firebase Web SDK (Google Sign-In + Firestore Client)"]
    end

    subgraph Server["Google Cloud Run (asia-south1) — Node.js + Express + TypeScript"]
        Static["Static PWA Asset Server (dist/)"]
        REST["REST API Router (/api/analyze, /api/calculate, /api/speak, /api/verify-disbursal, /api/live-fallback)"]
        WSBridge["Live WebSocket Bridge (WS /api/live)"]
        HMAC["HMAC Ticket & Counter-Promise QR Signer"]
        Cache["SHA-256 LRU Cache + 429 Exponential Backoff"]
        ServerCalc["Shared Deterministic Calculator & Rules Engine"]
        Config["Centralized Env & Model Config (.env)"]
    end

    subgraph GoogleAI["Google Gen AI SDK (@google/genai >= 3.2.0)"]
        Neon["gemini-4-neon (Multimodal OCR, SMS Read, Grounded Verdict)"]
        Decision["gemini-decision-2 (v1beta Calibrated Zero-Token Policy Checks)"]
        LiveModel["gemini-4-live (v1beta Real-Time Audio + 1 FPS Vision + Tool Calls)"]
        TTS["gemini-3.8-flash-lite-tts (v1beta 24kHz WAV Narration)"]
    end

    subgraph FirebaseCloud["Firebase Cloud (Optional / Signed-In)"]
        Auth["Firebase Authentication (Google OAuth)"]
        Firestore["Cloud Firestore (Per-User Scans & Disbursal Checks — No Images)"]
    end

    UI --> Overlay
    UI --> ClientCalc
    UI --> DemoStore
    UI --> LocalDB
    UI --> FBClient
    FBClient --> Auth
    FBClient --> Firestore

    UI -- "HTTPS JSON / Multipart" --> REST
    UI -- "WSS (16kHz PCM + <=1 FPS JPEG + 24kHz Audio)" --> WSBridge
    Static -. "Serves PWA Bundle" .-> UI

    REST --> HMAC
    REST --> Cache
    REST --> ServerCalc
    REST --> Config
    WSBridge --> HMAC
    WSBridge --> ServerCalc
    WSBridge --> Config

    Cache --> Neon
    Cache --> Decision
    Cache --> TTS
    WSBridge --> LiveModel
```

---

## 3. Repository & Module Structure

```text
ClearTerms-Gemini-4-Sprint-Project-/
├── src/
│   ├── shared/                      # Zero-AI, isomorphic TypeScript modules (Browser + Node)
│   │   ├── types.ts                 # OfferExtraction, CalculationResult, RiskFlag, DecisionSummary
│   │   ├── schemas.ts               # Strict JSON Schemas for Gemini structured output & validation
│   │   ├── calculator.ts            # Bisection APR solver, amortization, late/prepay/disbursal math
│   │   ├── rulesConfig.json         # Editable thresholds (upfront %, APR delta, flat-rate trap)
│   │   ├── rulesEngine.ts           # Deterministic Layer A red/yellow/green flag evaluator
│   │   └── benchmarks.ts            # Clearly labeled seeded Indian credit APR reference ranges
│   │
│   ├── server/                      # Node.js + Express + WebSocket backend
│   │   ├── index.ts                 # HTTP + WS server bootstrap (0.0.0.0:$PORT) & static serving
│   │   ├── config.ts                # Single source of truth for .env model IDs, limits & secrets
│   │   ├── security/
│   │   │   └── hmac.ts              # Short-lived WS tickets & verifiable Counter Promise receipts
│   │   ├── cache/
│   │   │   └── lruCache.ts          # SHA-256 content cache (extractions & 24kHz WAV buffers)
│   │   ├── gemini/
│   │   │   ├── clients.ts           # Standard & v1beta @google/genai client initializers + backoff
│   │   │   ├── extractOffer.ts      # gemini-4-neon structured extraction + bounding boxes
│   │   │   ├── evaluatePolicy.ts    # gemini-decision-2 batched noul / choice / score checks
│   │   │   ├── explainVerdict.ts    # gemini-4-neon grounded explanation + 3 lender questions
│   │   │   ├── synthesizeSpeech.ts  # gemini-3.8-flash-lite-tts 24kHz WAV generator
│   │   │   └── verifyDisbursal.ts   # gemini-4-neon SMS / passbook credit reader
│   │   ├── routes/
│   │   │   ├── analyze.ts           # POST /api/analyze full scan pipeline
│   │   │   ├── calculate.ts         # POST /api/calculate stateless deterministic math endpoint
│   │   │   ├── speak.ts             # POST /api/speak cached TTS endpoint
│   │   │   ├── verifyDisbursal.ts   # POST /api/verify-disbursal post-disbursal check
│   │   │   └── liveFallback.ts      # POST /api/live-fallback tap-to-record voice Q&A fallback
│   │   └── ws/
│   │       └── liveAdvisor.ts       # WS /api/live bridge to gemini-4-live + calculator tool router
│   │
│   └── client/                      # Mobile-First Vite + React + Tailwind PWA
│       ├── components/
│       │   ├── layout/              # Top bar, 4-tab thumb-zone nav, persistent disclaimer, offline banner
│       │   ├── scan/                # Camera/file capture, 4 sample triggers, stage progress ring
│       │   ├── verdict/             # Traffic-light banner, Advertised-vs-Real card, audio player
│       │   ├── evidence/            # Responsive 0-1000 bounding-box overlay & formula working drawer
│       │   ├── simulators/          # Inline OCR editor, Shop-Owner ₹/day input, Late & Prepay controls
│       │   ├── live/                # 1 FPS camera view, 16kHz/24kHz WebAudio pipeline, tool cards
│       │   ├── disbursal/           # SMS/passbook uploader & undisclosed deduction comparison card
│       │   └── history/             # Hybrid local/Firestore scan list, filters & benchmark chart
│       ├── services/
│       │   ├── apiClient.ts         # Debounced REST wrapper + Demo Mode interceptor
│       │   ├── liveSocket.ts        # WebSocket manager, PCM audio queue & interruption handler
│       │   ├── speechPlayer.ts      # Server WAV playback -> Demo audio -> speechSynthesis fallback
│       │   └── storage/             # Unified persistence adapter (localStorage/IndexedDB + Firestore)
│       └── samples/                 # 4 synthetic offers (images, ground-truth JSON, boxes, audio)
│
├── tests/                           # Vitest unit & integration tests
│   ├── calculator.test.ts           # Hand/Excel-verified APR, flat-trap, late-fee & prepay cases
│   ├── rulesEngine.test.ts          # Threshold & severity rollup tests
│   └── firestoreRules.test.ts       # Security rules validation
├── public/                          # PWA manifest icons (192, 512, maskable, 180 apple-touch-icon)
├── firestore.rules                  # Strict owner-only, schema-validated, zero-blob security rules
├── firebase-blueprint.json          # Synchronized Firestore collection schema blueprint
├── Dockerfile                       # Multi-stage Cloud Run build (Vite client + Express TS server)
└── .env.example                     # Documented environment contract
```

> **Module Boundary Rule:** `src/shared/*` must never import from `src/server/*`, `src/client/*`, `firebase/*`, or `@google/genai`. Both the live backend tool handler and the browser's instant What-If / OCR-correction UI execute the exact same pure TypeScript functions.

---

## 4. AI Model & Deterministic Engine Matrix

All model identifiers are injected exclusively via `src/server/config.ts` from `.env`:

| Pipeline Stage | Engine / Default Model Env | SDK / API Surface | Inputs | Outputs | Fallback / Degradation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Offer & SMS Extraction** | `GEMINI_EXTRACTION_MODEL` (`gemini-4-neon`) | `@google/genai` (JSON Schema) | Compressed offer image or SMS/passbook image | Validated `OfferExtraction` JSON + `[ymin, xmin, ymax, xmax]` (`0–1000`) boxes | Inline user field editor + retake prompt on low `confidence` |
| **2. Financial Math Solver** | `src/shared/calculator.ts` (Pure TypeScript) | Deterministic local/server execution | `OfferExtraction` + `daily_earnings` + what-if params | True APR (`bisection`), total repayment, extra ₹, late/prepay cost, `working_trail[]` | 100% deterministic; zero network dependency |
| **3A. Code Risk Rules** | `src/shared/rulesEngine.ts` + `rulesConfig.json` | Deterministic local/server execution | `OfferExtraction` + `CalculationResult` | `RiskFlag[]` + worst-case `red \| yellow \| green` severity | Always available offline & online |
| **3B. Policy & Predatory Checks** | `GEMINI_DECISION_MODEL` (`gemini-decision-2`) | `@google/genai` (`v1beta` `ai.decisions.create`) | Offer image + serialized extraction JSON | Zero-output-token calibrated `noul`, `choice`, and `score` probabilities | Degrades cleanly to Layer 3A deterministic rules with status note |
| **4. Plain-Language Verdict** | `GEMINI_EXPLANATION_MODEL` (`gemini-4-neon`) | `@google/genai` (JSON Schema) | Computed numbers + active flags + locale (`en-IN \| hi-IN \| mr-IN`) | 3–5 sentence grounded verdict + 3 tailored *"Ask the Lender"* questions | Deterministic template summary constructed from active flags & figures |
| **5. Spoken Narration (TTS)** | `GEMINI_TTS_MODEL` (`gemini-3.8-flash-lite-tts`) | `@google/genai` (`v1beta`, `audio/wav`) | Verdict text + locale (`en-IN \| hi-IN \| mr-IN`) | `24kHz` WAV audio buffer cached by `SHA-256(text + locale)` | Pre-generated Demo audio (samples) or `window.speechSynthesis` |
| **6. Live Counter Advisor** | `GEMINI_LIVE_MODEL` (`gemini-4-live`) | `@google/genai` (`v1beta` `live.connect`) | `16kHz` PCM mic + `<= 1 FPS` JPEG + tool responses | `24kHz` native speech + transcripts + `toolCall` requests | `POST /api/live-fallback` (Tap-to-Record HTTPS voice + frame) |

---

## 5. Core Runtime Sequence Flows

### 5.1 Offer Scan, Audit & Inline Re-Calculation Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Borrower / Shop Owner
    participant PWA as React PWA (Client)
    participant API as Express Server (/api/analyze)
    participant Neon as gemini-4-neon
    participant Calc as Deterministic Calculator & Rules
    participant Dec as gemini-decision-2 (v1beta)
    participant TTS as gemini-3.8-flash-lite-tts

    User->>PWA: Capture photo / upload image (or pick Sample)
    alt Demo Mode or Sample Offer
        PWA->>PWA: Load pre-verified JSON, boxes, math & cached WAV (0 API calls)
    else Live Scan
        PWA->>PWA: Resize/compress image & compute SHA-256 hash
        PWA->>API: POST /api/analyze { imageBase64, sha256, locale, dailyEarnings }
        API->>API: Check SHA-256 LRU Cache
        alt Cache Miss
            API->>Neon: Extract structured terms + 0-1000 bounding boxes
            Neon-->>API: Validated OfferExtraction JSON
            API->>Calc: Compute bisection APR, extra cost, what-ifs & Layer A rules
            Calc-->>API: CalculationResult + working_trail[] + RiskFlag[]
            API->>Dec: Batched ai.decisions.create (noul + choice + score)
            Dec-->>API: Calibrated policy probabilities & confidence
            API->>Neon: Generate grounded verdict + 3 lender questions (computed numbers only)
            Neon-->>API: Localized verdict + questions
            API->>API: Store unified payload in SHA-256 cache
        end
        API-->>PWA: Unified Audit Payload
    end
    PWA-->>User: Render Verdict, Advertised-vs-Real APR & Bounding-Box Evidence

    opt User edits misread OCR figure or adjusts Shop Earnings / What-If slider
        User->>PWA: Modify EMI / fee / daily earnings / prepay month
        PWA->>Calc: Run shared calculator.ts & rulesEngine.ts in browser memory
        Calc-->>PWA: Updated APR, working_trail[] & flags (< 5ms, 0 API calls)
    end

    opt User taps "Listen Aloud"
        User->>PWA: Tap Listen Aloud
        PWA->>API: POST /api/speak { text, locale }
        API->>TTS: Synthesize 24kHz WAV (cached by hash)
        TTS-->>API: audio/wav buffer
        API-->>PWA: Stream WAV audio (falls back to speechSynthesis if offline)
    end
```

### 5.2 Live "Friend at the Counter" Multimodal Session (`WS /api/live`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Borrower at Counter
    participant PWA as React PWA (WebAudio + Canvas)
    participant WS as Express WS Bridge (/api/live)
    participant Calc as Server Deterministic Calculator
    participant Live as gemini-4-live (v1beta)

    PWA->>WS: Request short-lived HMAC WS ticket & open WSS connection
    WS->>Live: liveAi.live.connect (AUDIO modality, transcriptions, calculator tools)
    par Stream Input
        User->>PWA: Point camera at offer & ask in Marathi/Hindi/English
        PWA->>WS: 16kHz PCM audio chunks + <= 1 FPS JPEG frames
        WS->>Live: Forward realtimeInput media chunks
    and Receive Native Voice & Tool Calls
        Live-->>WS: toolCall (e.g., simulate_late_payment or calculate_true_apr)
        WS->>Calc: Execute pure TypeScript financial math
        Calc-->>WS: Exact rupee figures & APR working
        WS->>Live: sendToolResponse(functionResponses)
        WS-->>PWA: Push live numeric callout card (exact ₹ & APR)
        Live-->>WS: 24kHz PCM audio + input/output transcripts
        WS-->>PWA: Stream 24kHz audio + live captions
    end
    opt User speaks over advisor (Barge-In)
        Live-->>WS: serverContent.interrupted = true
        WS-->>PWA: Flush scheduled WebAudio playback buffers immediately
    end
    opt Mobile WebSocket drops
        PWA->>WS: POST /api/live-fallback (recorded audio clip + single frame)
        WS-->>PWA: Deterministic calculation + TTS voice response
    end
```

### 5.3 Post-Disbursal Mismatch Verification (`POST /api/verify-disbursal`)
1. Borrower selects a saved offer (or enters promised net disbursal) and uploads a bank credit SMS or passbook screenshot.
2. `gemini-4-neon` extracts `credited_amount`, `credit_date`, and visible deduction labels into strict JSON.
3. `src/shared/calculator.ts` computes `undisclosed_deduction = promised_net_disbursal - credited_amount` and variance percentage.
4. Any shortfall triggers a deterministic mismatch alert and can be saved as a child verification record under the scan.

---

## 6. Deterministic Financial Engine & Evidence Mapping

### 6.1 Financial Solver (`src/shared/calculator.ts`)
- **Cash-Flow Construction:**
  - $t_0$ (**Net Disbursed Cash**): Explicit `amount_received` if printed, otherwise $\text{Sanctioned} - \sum(\text{Upfront Deducted Fees + Mandatory Insurance})$.
  - $t_1 \dots t_n$ (**Repayment Outflows**): Explicit `installments[]` schedule or uniform periodic `emi_amount + recurring_fees` across payment frequency $m \in \{12, 26, 52\}$.
- **True APR Bisection Solver:**
  - Solves $f(r) = \sum_{k=1}^{n} \frac{\text{CF}_k}{(1 + r)^k} - \text{Net Disbursed} = 0$ over $r \in [0, 10]$ with tolerance $\epsilon = 10^{-9}$ (max 100 iterations).
  - Outputs **Nominal Annualized APR** ($r \times m$, aligned with RBI Key Fact Statement convention), **Effective Annual Rate** ($(1 + r)^m - 1$), iteration count, and full `working_trail[]` entries containing display formulas and substituted rupee values.
- **Scenario Modules:**
  - **Flat-vs-Reducing Trap:** Quantifies exact rupee overpayment caused by quoting flat interest on initial principal while principal declines monthly.
  - **Missed / Late EMI Simulator:** Models grace period, fixed penalty, and simple vs. **compounding** monthly penalty accrual.
  - **Foreclosure / Prepayment Simulator:** Builds reducing-balance amortization schedule up to month $N$, applies `prepayment_penalty_terms` (lock-in check + % of outstanding principal + flat fee), and compares foreclosure cost against remaining interest saved.
  - **Shop-Owner Units:** Converts EMI, upfront deductions, and total extra cost into `days_of_earnings` ($\text{Amount} / \text{Daily Earnings}$).

### 6.2 Two-Way Visual Evidence Overlay
- Gemini returns normalized `[ymin, xmin, ymax, xmax]` coordinates on a `0–1000` grid for extracted figures, fee lines, and penalty clauses.
- Client `EvidenceOverlay` observes rendered image dimensions via `ResizeObserver` and maps coordinates onto percentage CSS positioning (`top: ymin/10 %`, `left: xmin/10 %`, `height: (ymax-ymin)/10 %`, `width: (xmax-xmin)/10 %`), preserving alignment across mobile pinch-zoom and desktop split-pane resizing.
- Selecting any metric in the audit ledger highlights its corresponding box on the offer photo and expands its `working_trail` formula; tapping a highlighted box on the photo focuses the corresponding ledger row.

---

## 7. Data Model & Hybrid Persistence Architecture

### 7.1 Storage Routing & Privacy Boundary

| Data Artifact | Browser Memory (Session) | `localStorage` / `IndexedDB` (Signed-Out) | Cloud Firestore (Signed-In) |
| :--- | :--- | :--- | :--- |
| Raw Offer Photo / SMS Image (`Blob` / `base64`) | **Yes (ephemeral)** | No (optional thumbnail opt-in excluded by default) | **Never stored** |
| Extracted Structured Terms & `0–1000` Boxes | Yes | Yes | Yes (`<=` validated field caps) |
| Deterministic Math Output & `working_trail[]` | Yes | Yes | Yes |
| Layer A Flags & Layer B `gemini-decision-2` Summary | Yes | Yes | Yes |
| Localized Verdict & 3 Lender Questions | Yes | Yes | Yes |
| Post-Disbursal Verification Deltas | Yes | Yes | Yes (`checks` subcollection) |

### 7.2 Firestore Collection Hierarchy & Security Rules
```text
users/{userId}
  ├── preferredLanguage: "en-IN" | "hi-IN" | "mr-IN"
  ├── defaultDailyEarnings: number
  └── scans/{scanId}
        ├── createdAt, language, lenderName, offerCategory
        ├── statedRate, trueApr, amountSanctioned, netReceived, totalRepayment, extraCost
        ├── overallRisk: "red" | "yellow" | "green"
        ├── extractionSummary (bounded map — zero base64/image fields allowed)
        ├── flags[] & decisionSummary
        ├── verdictText & lenderQuestions[]
        └── checks/{checkId}
              └── createdAt, expectedNet, actualCredited, undisclosedDeduction, status
```
- **Security Enforcement (`firestore.rules`):**
  - Requires `request.auth != null && request.auth.uid == userId` on all reads and writes.
  - Explicitly whitelists allowed document keys (`hasOnly([...])`), enforces numeric ranges and string length caps (preventing accidental or malicious base64 image uploads), and bounds collection list queries (`request.query.limit <= 25`).

---

## 8. Frontend UX & PWA Architecture

- **Calm Daylight Editorial Aesthetic:** High-contrast `#F7F8FA` canvas, `#FFFFFF` single-elevation surfaces, `#0F172A` primary ink, `#1E3A5F` primary action accent, and traffic-light semantic tokens that always pair **color + distinct icon + explicit text label**.
- **Typography Stack:** `Plus Jakarta Sans` headings, `DM Sans` + `Noto Sans Devanagari` (`1.55–1.65` line height for clean Hindi/Marathi matra rendering), and `IBM Plex Mono` (`tabular-nums`) for aligned rupee and APR columns.
- **Responsive Viewport Layout:**
  - **Mobile (`375px–430px`):** `52px` top header + `64px` 4-tab bottom bar (`Scan · Live · Check · History`), keeping sticky chrome `< 15%` of viewport height with `>= 44px × 44px` touch targets.
  - **Desktop (`1440px`):** 3-zone top navigation bar + `max-w-7xl` 2-column split view (sticky interactive offer photo on the left, scrollable calculation & verdict ledger on the right).
- **Installable PWA (`vite-plugin-pwa`):** Web App Manifest (`standalone`, portrait-primary), `192×192`, `512×512`, maskable, and `180×180` Apple touch icons, Workbox precaching of app shell + Indic web fonts + 4 Demo sample bundles, offline status banner, and cross-platform install prompt.

---

## 9. Security, Configuration & Cloud Run Deployment

### 9.1 Security Controls
- **API Key Isolation:** `@google/genai` is imported exclusively inside `src/server/`. Build verification checks ensure `GEMINI_API_KEY` never appears in `dist/` client assets.
- **HMAC Signing (`HMAC_SIGNING_SECRET`):**
  - Issues short-lived signed WebSocket tickets so unauthorized cross-origin clients cannot abuse `WS /api/live`.
  - Signs optional **Counter Promise QR Receipts** encoding verified loan parameters so borrowers can later verify promised vs. disbursed amounts tamper-evidently.
- **Input Hardening:** Express payload size limits (`<= 8 MB` JSON/image upload), MIME whitelist (`image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/wav`), and schema validation on every endpoint.

### 9.2 Single-Service Cloud Run Topology (`asia-south1`)
- **Container Build (`Dockerfile`):**
  1. *Builder Stage (`node:22-alpine`):* Installs dependencies, compiles Vite React PWA into `dist/`, and bundles/typechecks `src/server/` + `src/shared/` into `dist-server/`.
  2. *Production Stage (`node:22-alpine`):* Runs non-root Express server on `0.0.0.0:${PORT:-8080}`, serving `dist/` static assets with SPA fallback alongside `/api/*` and HTTP `Upgrade` handling for `WS /api/live`.
- **Cloud Run Settings:**
  - Region: `asia-south1` (Mumbai — low-latency audio/WebSocket round-trip for Indian borrowers).
  - Automatic managed TLS/HTTPS (mandatory for mobile `navigator.mediaDevices.getUserMedia` camera & mic permissions).
  - Request timeout: `--timeout 3600` to sustain active `WS /api/live` advisor conversations without premature proxy disconnects.
