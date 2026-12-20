# Live Multimodal WebSocket Bridge Specification (`src/server/ws/spec.md`)

## 1. Purpose & Scope
`src/server/ws/` implements **`liveBridge.ts`** (`WS /api/live`), bridging browser microphone audio (`16kHz` PCM) and `LiveVisionGovernor`-filtered camera frames (`<= 1 FPS` JPEG) to **`gemini-4-live`** (`v1beta`) while executing deterministic financial tool calls on the server so `GEMINI_API_KEY` never reaches the client (`FR-7`, `D-05`).

## 2. Security & Session Lifecycle (**[Priority #3]**)
1. **Upgrade Handshake Guard:**
   - Extracts `?ticket=<token>` from the upgrade URL and checks `Origin` header against the host origin.
   - Calls `consumeWsTicket(ticket, ipHash, origin)` (`src/server/security/sessionTicket.ts`). Missing, expired, wrong-origin, or replayed tickets immediately close with HTTP `401`/`403` before allocating a `ws` socket or Gemini Live session.
2. **Hard Duration & Idle Guardrails:**
   - Enforces max single-session wall-clock duration (`180s` with a `15s` warning event so the client can offer 1-tap session renewal) and `45s` idle timeout to prevent abandoned counter sockets from draining quota.
   - Enforces max inbound WS frame payload (`<= 512 KB`).

## 3. Context Seeding (**[Priority #2 Integration]**)
- On initial client `setup` message `{ locale, dailyEarnings, activeExtraction?, activeCalculation? }`:
  - Injects serialized `activeExtraction` + `activeCalculation` directly into the `gemini-4-live` `systemInstruction` when present, allowing the user to switch from the **Scan** tab to **Live** and immediately ask *"What if I miss one EMI on this loan?"* without re-scanning the paper.
  - System instruction enforces regional-language replies (`mr-IN`, `hi-IN`, or `en-IN`), concise counter-friendly voice pacing, strict reliance on tool outputs for every rupee/percentage figure, and informational wording (*"warning sign"*, *"mismatch"* — never *"illegal"*).

## 4. Deterministic Tool Declarations & Execution
Exposes four `functionDeclarations` to `gemini-4-live`, routed directly to `src/shared/calculator.ts`:
1. `calculate_true_apr(sanctioned, net_received, emi_amount, tenure_months, payment_frequency, stated_rate?, rate_type?)`
2. `simulate_late_payment(emi_amount, fixed_late_fee, monthly_penalty_percent, compounds, months_delayed)`
3. `simulate_prepayment(sanctioned, emi_amount, tenure_months, prepay_at_month, foreclosure_penalty_percent, flat_foreclosure_fee)`
4. `convert_to_shop_earnings(rupee_amount, daily_earnings)`

When `gemini-4-live` emits a `toolCall`:
1. `liveBridge.ts` executes the pure TypeScript function in `< 2ms`.
2. Sends `sendToolResponse({ functionResponses })` back to `gemini-4-live`.
3. Emits a `{ type: 'tool_card', toolName, result, workingStep }` message to the browser so the user sees an auditable visual rupee/APR callout card alongside the spoken answer.

## 5. Bidirectional Client <-> Server WS Protocol
- **Client -> Server JSON Messages:**
  - `{ type: 'setup', locale, dailyEarnings, activeExtraction?, activeCalculation? }`
  - `{ type: 'audio_chunk', pcm16Base64 }` (`audio/pcm;rate=16000`)
  - `{ type: 'video_frame', jpegBase64 }` (`image/jpeg`, pre-gated by `LiveVisionGovernor` at `<= 1 FPS`)
  - `{ type: 'client_turn_complete' }` / `{ type: 'ping' }`
- **Server -> Client JSON Messages:**
  - `{ type: 'session_ready', seededWithOffer: boolean, expiresAt: number }`
  - `{ type: 'audio_out', pcm24Base64 }` (`24kHz` native speech PCM chunk)
  - `{ type: 'transcript_in', text, final: boolean }`
  - `{ type: 'transcript_out', text, final: boolean, mathVerified: boolean }` (final output transcripts screened via `GeminiNumericGuard`)
  - `{ type: 'tool_card', toolName, headline, formattedValue, formula }`
  - `{ type: 'interrupted' }` (triggers instant client playback buffer flush on user barge-in)
  - `{ type: 'error', code, recoverable: boolean, suggestFallback: boolean }`
