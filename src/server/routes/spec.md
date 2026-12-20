# Backend REST API Routes Specification (`src/server/routes/spec.md`)

## 1. Purpose & Scope
`src/server/routes/` defines all Express HTTP endpoints under `/api/*`. Every route validates inputs, enforces rate limits, never leaks stack traces or secrets, and supports **Zero-API Demo Mode**.

## 2. Endpoint Specifications

### 2.1 `health.ts` — `GET /api/healthz`
- **Auth / Rate Limit:** Public, lightweight check (zero AI tokens).
- **Response (`200 OK`):** `{ ok: true, demoModeDefault: boolean, hasGeminiKey: boolean, region: string, timestamp: number }` (never exposes key strings or model secrets).

### 2.2 `session.ts` — `POST /api/session` **[Priority #3]**
- **Purpose:** Issues a short-lived (`120s` TTL), single-use, origin-bound HMAC-SHA256 ticket required to open `WS /api/live`.
- **Rate Limit:** Metered bucket (`rateLimiter.ts`).
- **Response (`200 OK`):** `{ ticket: string, expiresAt: number, maxSessionSeconds: 180 }`.

### 2.3 `analyze.ts` — `POST /api/analyze`
- **Purpose:** Full end-to-end loan offer audit pipeline.
- **Request Body:** `{ sampleId?: string, imageBase64?: string, locale: 'en-IN' | 'hi-IN' | 'mr-IN', dailyEarnings?: number, demoMode?: boolean }`.
- **Execution Flow:**
  1. If `sampleId` matches one of the 4 synthetic samples (or `demoMode === true` with sample match): returns pre-verified `samplesData.ts` extraction + live `calculator.ts` + `rulesEngine.ts` + `numericGuard.ts` payload (`0` API calls).
  2. Validates `imageBase64` via `uploadValidator.validateImagePayload` (magic-byte JPEG/PNG/WebP `<= 4MB`).
  3. Computes `offerHash = sha256(imageBytes)` and checks `analysisCache` (`offerHash + locale`).
  4. On cache miss:
     - Runs `extractor.extractLoanOffer` (`gemini-4-neon`).
     - Runs `calculator.calculateLoanAudit` & `rulesEngine.evaluateOfferRules` (`src/shared/`).
     - Runs `decisions.evaluateOfferDecisions` (`gemini-decision-2`, circuit-protected) and `explainer.generateGroundedVerdict` (`gemini-4-neon` + `GeminiNumericGuard`).
     - Stores result in `analysisCache`.
  5. Re-applies `dailyEarnings` (`calculateShopOwnerUnits`) dynamically so user-specific income is never cross-cached.
- **Response (`200 OK`):** `{ offerHash, extraction, calculation, flags, overallRisk, decisionSummary, verdict, numericGuard, cached: boolean }`.

### 2.4 `calculate.ts` — `POST /api/calculate`
- **Purpose:** Stateless deterministic recalculation when user edits an OCR field, changes `dailyEarnings`, or adjusts What-If parameters (also executable directly client-side via `src/shared/calculator.ts`).
- **Rate Limit:** Deterministic generous bucket (`0` AI calls).
- **Request Body:** `{ extraction: OfferExtraction, dailyEarnings?: number, lateCount?: number, lateMonths?: number, prepayMonth?: number }`.
- **Response (`200 OK`):** `{ calculation: CalculationResult, flags: RuleFlag[], overallRisk: RiskSeverity }`.

### 2.5 `speak.ts` — `POST /api/speak`
- **Purpose:** Synthesizes `24kHz` WAV spoken narration in `en-IN`, `hi-IN`, or `mr-IN`.
- **Request Body:** `{ text: string, locale: 'en-IN' | 'hi-IN' | 'mr-IN' }` (enforces `text.length <= 1200`).
- **Behavior:** Returns `Content-Type: audio/wav` binary stream from `tts.synthesizeVerdictSpeech` (cached by SHA-256). If `ttsCircuitBreaker` is open or Gemini key is absent, returns `503 { fallback: 'speechSynthesis', reason }` so `speechPlayer.ts` seamlessly speaks via browser TTS.

### 2.6 `verifyDisbursal.ts` — `POST /api/verify-disbursal`
- **Purpose:** Post-disbursal *"Did They Keep Their Word?"* mismatch checker (`FR-8`).
- **Request Body:** `{ expectedNetDisbursal: number, imageBase64?: string, smsText?: string, receiptToken?: string }`.
- **Behavior:**
  1. Optionally verifies `receiptToken` if provided (`verifyCounterReceipt`).
  2. Validates `imageBase64` magic bytes if screenshot uploaded; calls `extractor.extractDisbursalProof`.
  3. Calls `calculator.verifyDisbursalDelta(expectedNetDisbursal, actualCredited)` to compute exact rupee shortfall and variance %.
- **Response (`200 OK`):** `{ disbursalProof, checkResult: DisbursalCheckResult }`.

### 2.7 `liveFallback.ts` — `POST /api/live-fallback`
- **Purpose:** Tap-to-Record HTTPS voice + camera-frame Q&A fallback when `WS /api/live` drops on weak counter networks (`FR-7`).
- **Request Body:** `{ audioBase64: string, audioMimeType: string, frameBase64?: string, activeExtraction?: OfferExtraction, locale: SupportedLocale, dailyEarnings?: number }`.
- **Behavior:** Validates audio/image headers, uses `gemini-4-neon` with deterministic calculator context + `GeminiNumericGuard` to answer the spoken question, optionally attaches WAV audio, and returns `{ transcript, answerText, toolCard?, audioBase64?, numericGuard }`.

### 2.8 `receipt.ts` — `POST /api/receipt/sign` & `POST /api/receipt/verify` **[Phase 7 / Priority #4]**
- **Execution Note:** Implemented in Phase 7 *after* Priorities #1–#3 and core flows are verified green.
- `POST /api/receipt/sign`: Canonicalizes and HMAC-SHA256 signs `CounterPromiseReceiptPayload`, returning `{ token, signedAt, payload }`.
- `POST /api/receipt/verify`: Constant-time `timingSafeEqual` check returning `{ valid: boolean, payload?: CounterPromiseReceiptPayload, error?: string }`.
