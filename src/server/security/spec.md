# Cloud Run Security & Quota Shield Specification (`src/server/security/spec.md`)

## 1. Purpose & Scope
`src/server/security/` implements **Priority #3 (`Cloud Run Security & Quota Shield`)** — protecting Gemini API quota, blocking unauthenticated WebSocket abuse, verifying binary uploads, isolating transient upstream errors, and scrubbing borrower PII before logs reach Cloud Logging.

## 2. File-by-File Specifications

### 2.1 `headers.ts` — HTTP Security Headers & Permissions Policy
- Configures `helmet` middleware:
  - **Content-Security-Policy (`CSP`):**
    - `default-src 'self'`
    - `script-src 'self'`
    - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`
    - `font-src 'self' https://fonts.gstatic.com data:`
    - `img-src 'self' data: blob: https://*.googleusercontent.com`
    - `media-src 'self' data: blob:`
    - `connect-src 'self' wss: ws: https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com`
    - `object-src 'none'`, `frame-ancestors 'none'`
  - **Permissions-Policy Header:** `camera=(self), microphone=(self), geolocation=(), payment=()` (explicitly allowing camera/mic on same origin while blocking third-party frames).

### 2.2 `rateLimiter.ts` — Per-IP / UID Token-Bucket Limiter
- In-memory sliding/token-bucket middleware keyed by client IP (`req.ip`) + optional authenticated UID header:
  - **Metered AI Bucket** (`/api/analyze`, `/api/speak`, `/api/verify-disbursal`, `/api/live-fallback`, `/api/session`): e.g., burst `10`, refill `15 req / min`, returning `429 Too Many Requests` with `Retry-After` header and user-friendly JSON error.
  - **Deterministic Bucket** (`/api/calculate`, `/api/receipt/*`): generous burst `60 req / min` since zero AI quota is consumed.
  - Periodic sweep evicts stale IP buckets to prevent memory growth.

### 2.3 `uploadValidator.ts` — Magic-Byte Binary & Size Guard
- `validateImagePayload(base64OrBuffer)` & `validateAudioPayload(base64OrBuffer)`:
  - Strips optional `data:<mime>;base64,` prefix, decodes to `Buffer`, and enforces decoded byte length `<= 4 * 1024 * 1024` (`4 MB`).
  - Verifies exact file magic bytes (never trusting client `Content-Type` string alone):
    - **JPEG:** `FF D8 FF`
    - **PNG:** `89 50 4E 47 0D 0A 1A 0A`
    - **WebP:** `52 49 46 46` (`RIFF`) at offset `0` and `57 45 42 50` (`WEBP`) at offset `8`
    - **Audio (for `/api/live-fallback`):** `RIFF....WAVE` (`audio/wav`), `1A 45 DF A3` (`audio/webm`), or `OggS` (`audio/ogg`).
  - Rejects invalid or oversized payloads with HTTP `400` / `413`.

### 2.4 `sessionTicket.ts` — HMAC WS Session Tickets & Counter Promise Signer
- Uses Node `crypto.createHmac('sha256', serverConfig.hmacSigningSecret)` and constant-time `crypto.timingSafeEqual`:
  1. **WebSocket Session Tickets (`issueWsTicket`, `consumeWsTicket`):**
     - Payload: `{ nonce, ipHash, origin, iat, exp: iat + 120_000 }` (`120s` TTL).
     - Tracks consumed `nonce` values in a bounded TTL set so each ticket is strictly **single-use** (replay-proof) and **origin-bound**.
  2. **Counter Promise QR Receipts (`signCounterReceipt`, `verifyCounterReceipt` — [Priority #4 / Phase 7]):**
     - Canonicalizes keys of `CounterPromiseReceiptPayload` (`v`, `offerHash`, `lenderName`, `sanctioned`, `promisedNetDisbursal`, `trueApr`, `emi`, `tenureMonths`, `riskLevel`, `ts`), signs with HMAC-SHA256, and encodes as compact URL-safe token `<base64url(payload)>.<base64url(sig)>` (storing zero raw images).

### 2.5 `piiScrubber.ts` — Zero-PII Structured Logger
- `scrubPii(input: string | unknown): string`:
  - Redacts 12-digit Indian Aadhaar patterns (`\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b` -> `[REDACTED_AADHAAR]`).
  - Redacts Indian PAN numbers (`\b[A-Z]{5}[0-9]{4}[A-Z]\b` -> `[REDACTED_PAN]`).
  - Redacts 10-digit Indian mobile numbers (`(?:\+91[\s-]?)?[6-9]\d{9}\b` -> `[REDACTED_PHONE]`).
  - Never logs `imageBase64` or `audioBase64` fields (replaces with `[BINARY_OMITTED:<bytes>B]`).
- Exports `safeLog.info / warn / error` emitting Cloud Run JSON log entries (`severity`, `message`, `meta`).

### 2.6 `circuitBreaker.ts` — Sub-Service Fault Isolation
- `CircuitBreaker` class wrapping non-blocking/auxiliary AI calls (`gemini-decision-2` policy checks and `gemini-3.8-flash-lite-tts`):
  - **Closed -> Open:** Trips open after `3` consecutive upstream `429`/`5xx`/timeout failures.
  - **Open Cooldown:** Fast-fails (`< 1ms`) for `45s`, immediately returning clean fallback signal (`degraded: true`) so `/api/analyze` still delivers extraction + deterministic APR + `GeminiNumericGuard` fallback verdict without hanging.
  - **Half-Open:** Allows 1 probe call after cooldown; resets to Closed on success.

## 3. Verification Gate
- Covered by `tests/securityShield.test.ts`.
