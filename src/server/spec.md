# Backend Server Root Specification (`src/server/spec.md`)

## 1. Purpose & Scope
`src/server/` is the unified **Node.js + Express + WebSocket (`ws`)** backend deployed as a single Google Cloud Run container (`asia-south1`). It serves the compiled React PWA (`dist/`), exposes `/api/*` REST endpoints, bridges `WS /api/live` to `gemini-4-live`, isolates all server secrets (`GEMINI_API_KEY`, `HMAC_SIGNING_SECRET`), and enforces the **Cloud Run Security & Quota Shield (Priority #3)**.

## 2. Submodules
- `src/server/security/` — HTTP security headers, magic-byte validation, IP/UID token-bucket rate limiting, HMAC session/receipt signing, PII log scrubbing, and upstream circuit breaking.
- `src/server/services/` — SHA-256 LRU cache and `@google/genai` (`>= 3.2.0`) model wrappers (`gemini-4-neon`, `gemini-decision-2`, `gemini-3.8-flash-lite-tts`).
- `src/server/routes/` — Express REST route handlers (`/api/healthz`, `/api/session`, `/api/analyze`, `/api/calculate`, `/api/speak`, `/api/verify-disbursal`, `/api/live-fallback`, `/api/receipt/*`).
- `src/server/ws/` — Server-bridged multimodal WebSocket session manager (`WS /api/live`).

## 3. Root File Specifications

### 3.1 `config.ts` — Centralized Environment & Model Configuration
- **Single Source of Truth:** Business logic in `services/`, `routes/`, and `ws/` must **never** read `process.env` directly or hardcode Gemini model strings; everything imports typed `serverConfig` from `config.ts`.
- **Variables Loaded & Validated:**
  - `port`: `Number(process.env.PORT) || 3000` (Cloud Run injects `PORT=8080`).
  - `nodeEnv`: `'development' | 'production' | 'test'`.
  - `geminiApiKey`: `process.env.GEMINI_API_KEY || ''` (never logged; exposes boolean `hasGeminiKey`).
  - `hmacSigningSecret`: `process.env.HMAC_SIGNING_SECRET` — **Hard fails startup** if missing or `< 32` chars when `NODE_ENV === 'production'`; auto-generates an ephemeral `crypto.randomBytes(32).toString('hex')` key in local dev/test when blank.
  - `models`:
    - `extraction`: `process.env.GEMINI_EXTRACTION_MODEL || 'gemini-4-neon'`
    - `explanation`: `process.env.GEMINI_EXPLANATION_MODEL || 'gemini-4-neon'`
    - `decision`: `process.env.GEMINI_DECISION_MODEL || 'gemini-decision-2'`
    - `live`: `process.env.GEMINI_LIVE_MODEL || 'gemini-4-live'`
    - `tts`: `process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts'`
    - `betaApiVersion`: `process.env.GEMINI_BETA_API_VERSION || 'v1beta'`
  - `defaultDemoMode`: `process.env.DEFAULT_DEMO_MODE === 'true'`
  - `cacheMaxEntries`: `Number(process.env.CACHE_MAX_ENTRIES) || 200`
  - `maxUploadBytes`: `4 * 1024 * 1024` (`4 MB` decoded binary cap; Express JSON body limit `8mb` to accommodate base64 overhead).

### 3.2 `index.ts` — HTTP + WebSocket Server Bootstrap
1. Creates Express app (`app.set('trust proxy', 1)` for accurate Cloud Run client IP extraction).
2. Attaches `security/headers.ts` (`helmet` CSP + `Permissions-Policy`), JSON body parser (`limit: '8mb'`), and PII-scrubbed structured request logger.
3. Mounts `/api/*` routers from `src/server/routes/`.
4. In production (or when `dist/` exists), serves `dist/` static assets with immutable hashed asset headers and SPA `index.html` fallback for non-`/api` GET routes.
5. Wraps Express in Node `http.createServer(app)` and binds `server.on('upgrade', ...)` exclusively for `/api/live`, delegating ticket verification and `ws` connection handling to `src/server/ws/liveBridge.ts` (destroying unknown upgrade paths immediately).
6. Listens on `0.0.0.0:${serverConfig.port}` with graceful `SIGTERM`/`SIGINT` shutdown closing active WebSocket sessions cleanly.
