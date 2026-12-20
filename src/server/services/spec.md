# Backend Caching & Gemini Services Specification (`src/server/services/spec.md`)

## 1. Purpose & Scope
`src/server/services/` encapsulates content-addressable SHA-256 LRU caching and all `@google/genai` (`>= 3.2.0`) model invocations (`gemini-4-neon`, `gemini-decision-2`, `gemini-3.8-flash-lite-tts`), keeping routes thin and isolating SDK specifics in one layer.

## 2. File-by-File Specifications

### 2.1 `cache.ts` — Content-Addressable SHA-256 LRU Cache
- Generic bounded in-memory `LruCache<V>` (`maxEntries = serverConfig.cacheMaxEntries`, default `200`) with `sha256Hex(bufferOrString)` helper:
  - `analysisCache`: keyed by `sha256(imageBytes) + ':' + locale` -> stores unified `{ extraction, decisionSummary, verdictPayload }`.
  - `ttsCache`: keyed by `sha256(normalizedText + ':' + locale)` -> stores `Buffer` (`24kHz` WAV audio).
- Guarantees duplicate scans or repeated *"Listen Aloud"* taps consume **zero Gemini quota**.

### 2.2 `geminiClient.ts` — SDK Clients & Jittered Backoff
- Initializes two singleton `@google/genai` (`GoogleGenAI`) instances from `serverConfig`:
  1. `genaiStandard`: default API version for `gemini-4-neon` structured JSON generation.
  2. `genaiBeta`: configured with `httpOptions: { apiVersion: serverConfig.models.betaApiVersion }` (`v1beta`) for `gemini-decision-2` (`ai.decisions.create`), `gemini-4-live` (`ai.live.connect`), and `gemini-3.8-flash-lite-tts`.
- Exports `withExponentialBackoff<T>(fn, opts = { maxRetries: 2, baseDelayMs: 800, maxDelayMs: 5000 })`:
  - Retries **only** transient `429` / `503` / network timeout errors using `delay = min(maxDelay, baseDelay * 2^attempt) + randomJitter(0..400ms)`.
  - Never retries `400` / `401` / `403` errors or tight-loops.

### 2.3 `extractor.ts` — Multimodal Offer & SMS Extraction (`gemini-4-neon`)
- `extractLoanOffer(imageBuffer, mimeType)`:
  - Calls `serverConfig.models.extraction` (`gemini-4-neon`) with `responseMimeType: 'application/json'` and `responseSchema: OFFER_EXTRACTION_SCHEMA` (`src/shared/schemas.ts`).
  - System instruction enforces: read printed/handwritten English, Hindi, or Marathi figures literally; **never** compute APR or missing totals; populate `[ymin, xmin, ymax, xmax]` (`0–1000`) normalized bounding boxes for `amount_sanctioned`, `amount_received`, `emi_amount`, `tenure_months`, `stated_rate`, `stated_apr`, `fees[]`, and `penalty_clauses[]`; list uncertain fields in `unreadable_fields[]`.
- `extractDisbursalProof({ imageBuffer?, mimeType?, smsText? })`:
  - Calls `gemini-4-neon` with `DISBURSAL_EXTRACTION_SCHEMA` to read `credited_amount`, `credit_date`, `sender_or_bank`, and visible deduction labels from a bank SMS or passbook photo.

### 2.4 `decisions.ts` — Zero-Output-Token Policy Evaluation (`gemini-decision-2`)
- `evaluateOfferDecisions(imageBuffer, mimeType, extraction)`:
  - Wrapped in `decisionCircuitBreaker` (`src/server/security/circuitBreaker.ts`).
  - Invokes `genaiBeta.decisions.create` (`model: serverConfig.models.decision`, `v1beta`) in a **single batched call** passing the offer image + serialized `OfferExtraction` JSON:
    - **`noul` boolean gates:** `requests_sensitive_permissions`, `demands_upfront_fee`, `repayment_to_personal_account`, `missing_kfs_or_apr`, `flat_rate_language_present`.
    - **`choice` classification:** `offer_category` (`bnpl | micro_loan | emi | instant_app | other`).
    - **`score` rubric:** `overall_risk_clarity` (4-level ordered transparency rubric).
  - On quota/circuit-open/upstream failure: catches cleanly and returns `{ degraded: true, status_note: 'Policy rubric unavailable; showing verified code rules.' }` without failing the scan.

### 2.5 `explainer.ts` — Grounded Verdict + `GeminiNumericGuard` (`gemini-4-neon`)
- `generateGroundedVerdict(extraction, calculation, flags, decisionSummary, locale)`:
  - Feeds **only** pre-computed `CalculationResult`, `RuleFlag[]`, and `locale` (`en-IN | hi-IN | mr-IN`) to `serverConfig.models.explanation` (`gemini-4-neon`) with `VERDICT_EXPLANATION_SCHEMA`.
  - System prompt strictly forbids inventing numbers, doing arithmetic, or using legal verdicts (*"illegal"*, *"scam"*).
  - **Mandatory Firewall Step ([Priority #1]):** Passes raw model output directly into `enforceNumericGuard(...)` (`src/shared/numericGuard.ts`). If any Latin or Devanagari number deviates from the calculator allowlist—or if the LLM call itself fails—`enforceNumericGuard` returns the deterministic localized fallback verdict + 3 tailored *"Ask the Lender"* questions with `math_verified_badge: true`.

### 2.6 `tts.ts` — Spoken Verdict Synthesis & WAV Framing (`gemini-3.8-flash-lite-tts`)
- `synthesizeVerdictSpeech(text, locale)`:
  - Checks `ttsCache` first; on miss, invokes `serverConfig.models.tts` (`v1beta`) through `ttsCircuitBreaker`.
  - Exports `pcmToWavBuffer(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16)`: prepends a standard 44-byte RIFF/WAVE header whenever Gemini returns raw linear PCM (`audio/L16` / `pcm`) so standard browser `<audio>` elements play cleanly across Android Chrome, iOS Safari, and Desktop.
  - Stores resulting `audio/wav` buffer in `ttsCache`.
