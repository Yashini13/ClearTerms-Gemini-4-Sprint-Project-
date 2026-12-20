# Client Services, Vision Governor & Storage Specification (`src/client/lib/spec.md`)

## 1. Purpose & Scope
`src/client/lib/` houses non-UI client infrastructure: image compression/hashing, REST API calls, **`LiveVisionGovernor` (Priority #2)**, real-time `16kHz`/`24kHz` WebAudio streaming, ticketed `WS /api/live` management, multi-tier speech playback, and hybrid `localStorage`/Firestore persistence.

## 2. File-by-File Specifications

### 2.1 `apiClient.ts` — Image Preprocessor, SHA-256 Hasher & REST Client
- `preprocessOfferImage(file: File)`:
  - Downscales oversized phone camera photos (`12MP+`) on an HTML5 `<canvas>` to max dimension `1600px` (`image/jpeg`, quality `0.85`), keeping uploads crisp for OCR yet well below the server's `4 MB` magic-byte cap.
  - Computes `sha256Hex` via Web Crypto (`crypto.subtle.digest('SHA-256', buffer)`).
- In-flight request lock prevents accidental double-tap duplicate `/api/analyze` submissions.
- Typed wrappers for `analyzeOffer`, `recalculateOffer`, `verifyDisbursal`, `fetchWsTicket`, `sendLiveFallback`, `signReceipt`, and `verifyReceipt` (intercepting Demo sample requests locally with `0` network calls when `demoMode` or `sampleId` is active).

### 2.2 `liveVisionGovernor.ts` — Adaptive Frame-Diff + Blur Gate **[Priority #2]**
- Pure-logic + offscreen `32×32` grayscale evaluator tested by `tests/liveVisionGovernor.test.ts`:
  - `computeFrameMetrics(gray32Curr, gray32Prev)`:
    1. **Motion / Page-Change Delta (`motionDelta`):** Normalized mean absolute pixel difference (`0.0–1.0`) between current `32×32` luminance grid and last transmitted frame.
    2. **Sharpness Score (`sharpnessScore`):** Variance of a 3×3 discrete Laplacian kernel (`[0, 1, 0; 1, -4, 1; 0, 1, 0]`) detecting hand/camera motion blur.
  - `shouldTransmitFrame({ isFirstFrame, forceSnap, motionDelta, sharpnessScore, elapsedMs })`:
    - Enforces `elapsedMs >= 1000` (`<= 1 FPS` ceiling).
    - Transmits **only** when `((isFirstFrame || forceSnap || motionDelta >= 0.06) && sharpnessScore >= blurThreshold)`.
  - Exposes live telemetry `{ framesEvaluated, framesSent, framesSkippedStatic, framesSkippedBlurry, tokenSavingsPercent }` (~80% Live vision token reduction on steady counter holds).

### 2.3 `liveAudioEngine.ts` — 16kHz Mic Capture & 24kHz Gapless Playback
- Manages browser `AudioContext` instances via lifecycle-safe `stopAll()` teardown:
  - **Input (`16kHz` Mono PCM16):** Captures `navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })`, resamples/converts float32 samples to signed 16-bit little-endian PCM chunks, and emits base64 chunks + live RMS amplitude (`0..1`) for the UI waveform.
  - **Output (`24kHz` Mono PCM16):** Decodes inbound `24kHz` PCM chunks into `AudioBuffer` slices scheduled gaplessly via monotonically advancing `nextStartTime`.
  - **Barge-In Interrupt (`flushPlayback()`):** On server `{ type: 'interrupted' }`, immediately stops all active `AudioBufferSourceNode`s and resets `nextStartTime = audioCtx.currentTime`.
  - **Guaranteed Track Cleanup:** Calls `track.stop()` on every `MediaStreamTrack` when leaving the Live tab or unmounting so the browser camera/mic indicator turns off immediately.

### 2.4 `liveSocket.ts` — Ticketed `WS /api/live` Session Controller
- Orchestrates:
  1. `POST /api/session` -> obtains short-lived single-use HMAC `ticket`.
  2. Opens `wss://<host>/api/live?ticket=<ticket>`.
  3. Sends initial `{ type: 'setup', locale, dailyEarnings, activeExtraction, activeCalculation }` (**Context Seed — [Priority #2]**).
  4. Streams `liveAudioEngine` mic chunks + `liveVisionGovernor`-approved JPEG frames.
  5. Dispatches incoming `audio_out`, `transcript_in`, `transcript_out`, `tool_card`, `interrupted`, and `error` events; automatically exposes `suggestFallback = true` if WebSocket disconnects so the user can switch seamlessly to Tap-to-Record (`POST /api/live-fallback`).

### 2.5 `speechPlayer.ts` — Resilient Multi-Tier Verdict Audio Player
- Implements exact playback fallback chain (`D-06`, `FR-5`):
  1. **Demo Mode / Sample Cached Audio:** Plays bundled sample WAV if available (`0` API calls).
  2. **Primary Server TTS:** Fetches `audio/wav` (`24kHz`) from `POST /api/speak` (cached in client `Map<hash, BlobUrl>` for instant replay).
  3. **Offline / Error Fallback:** Falls back cleanly to `window.speechSynthesis` selecting best matching `mr-IN`, `hi-IN`, or `en-IN` voice.
- Exposes `{ state: 'idle' | 'loading' | 'playing' | 'error', play(text, locale), stop() }`.

### 2.6 `firebaseClient.ts` — Conditional Firebase Auth & Firestore Setup
- Reads `import.meta.env.VITE_FIREBASE_*`.
- **Zero-Config Safe:** If `VITE_FIREBASE_API_KEY` or `VITE_FIREBASE_PROJECT_ID` is empty, exports `isFirebaseConfigured = false` and performs zero SDK initialization (preventing console errors or startup crashes).
- When configured, initializes Firebase App, Google `AuthProvider` (`signInWithPopup`), and `getFirestore(app, databaseId)`.

### 2.7 `storageAdapter.ts` — Unified Hybrid Persistence Repository (`D-07`)
- Implements `ScanRepository` (`listScans`, `saveScan`, `getScan`, `deleteScan`, `saveDisbursalCheck`, `getPreferences`, `savePreferences`):
  - **Signed-Out / Unconfigured Mode:** Reads/writes structured JSON in `localStorage` (`clearterms_scans_v1`, `clearterms_prefs_v1`, capped at 25 recent scans).
  - **Signed-In Firestore Mode:** Syncs to `users/{uid}`, `users/{uid}/scans/{scanId}`, and `users/{uid}/scans/{scanId}/checks/{checkId}` matching `firestore.rules` field caps (`limit(25)`).
  - **Strict Privacy Strip:** Explicitly strips any accidental `imagePreviewUrl`, `imageBase64`, or blob property before writing to either `localStorage` or Firestore.
