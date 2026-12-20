# Live "Friend at the Counter" View Specification (`src/client/components/live/spec.md`)

## 1. Purpose & Scope
`src/client/components/live/LiveAdvisorView.tsx` delivers ClearTerms' headline real-time camera-and-voice counter advisor (`FR-7`, `FR-11`), enabling a borrower at a shop desk to point their phone at a loan sheet, speak naturally in **Marathi (`mr-IN`)**, **Hindi (`hi-IN`)**, or **English (`en-IN`)**, hear immediate spoken guidance, and see deterministic math cards whenever a calculator tool runs.

## 2. `LiveAdvisorView.tsx` Specifications
- **Camera Viewfinder & Context Banner:**
  - Rear-facing `<video playsInline muted autoPlay>` preview (`facingMode: 'environment'`) with optional camera mute toggle (voice-only mode) and **Snap Current Page** button (`forceSnap = true` override for `LiveVisionGovernor`).
  - **Context Seed Indicator ([Priority #2]):** When `activeScan` exists from the Scan tab, shows a subtle strip (*"Loaded: {lenderName} · True APR {apr}% — ask any follow-up question"*) confirming `liveSocket.ts` seeded the session context.
- **`LiveVisionGovernor` Telemetry Pill ([Priority #2]):**
  - Subtle, non-cluttered readout showing live vision optimization (`Frames optimized: {tokenSavingsPercent}% saved` / *"Hold steady"* hint when `sharpnessScore` detects motion blur).
- **Audio Waveform, Live Captions & Barge-In:**
  - Calm compositor-animated voice activity bar driven by `liveAudioEngine` RMS level.
  - Rolling 2-line bilingual/Indic caption box showing user speech (`transcript_in`) and `GeminiNumericGuard`-screened advisor speech (`transcript_out`).
  - Speaking over the advisor triggers instant playback buffer flush on server `interrupted` events.
- **Deterministic Tool Callout Cards:**
  - Whenever `gemini-4-live` calls `calculate_true_apr`, `simulate_late_payment`, `simulate_prepayment`, or `convert_to_shop_earnings`, renders a crisp daylight overlay card with `IBM Plex Mono tabular-nums` figures + formula proof.
- **Tap-to-Record HTTP Fallback (`FR-7`):**
  - Always accessible via a secondary *"Connection weak? Tap to Record Question"* mode (and auto-promoted if `WS /api/live` fails or disconnects on patchy shop cellular data), recording a short voice clip + current frame via `MediaRecorder` and sending to `POST /api/live-fallback`.
- **Clean Hardware Teardown:** Unmounting or switching tabs immediately closes `liveSocket` and stops all camera/microphone `MediaStreamTrack`s.
