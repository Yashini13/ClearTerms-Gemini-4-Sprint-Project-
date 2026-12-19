# ClearTerms — Key Decisions Log (`decision.md`)

> **Policy:** Record **only important product, architectural, security, and scope decisions** in this file. Every entry henceforth must be logged strictly as a **Question** and its **Answer**.

---

### D-01: Product Brand & Core Scope
- **Question:** What is the product brand, target user, and supported language scope?
- **Answer:** **ClearTerms** (*"Know the real cost of your loan."*, renamed from Parakh) — a mobile-first installable PWA built for first-time borrowers and small shop owners in India to audit BNPL, micro-loan, EMI, and instant-loan offers in **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Marathi (`mr-IN`)**, including full scan audit, post-disbursal SMS check, and a live camera + voice counter advisor.

### D-02: Division of Responsibility Between AI and Financial Math
- **Question:** Should Gemini calculate true APR, EMI totals, or what-if penalties?
- **Answer:** **Never — AI reads, deterministic code calculates.** Gemini is strictly limited to multimodal extraction (structured JSON + `0–1000` bounding boxes) and plain-language explanation of pre-computed numbers. All financial math (bisection APR solver, flat-vs-reducing delta, compounding late fees, early prepayment, shop-owner daily earnings, and disbursal shortfall) runs in pure TypeScript with zero AI imports and unit tests, guaranteeing the same offer always yields the exact same auditable working.

### D-03: Gemini Model Stack & API Tier
- **Question:** Should we build around free-tier Flash Lite limits or use the paid Gemini 4 + Decisions stack, and how are model IDs managed?
- **Answer:** Use a billing/credit-enabled `GEMINI_API_KEY` with **zero hardcoded model names in business logic** (all configured via `.env` in one server config module):
  - **Extraction, Disbursal SMS Reading & Verdict Explanation:** `gemini-4-neon`
  - **Calibrated Zero-Output-Token Policy & Risk Checks:** `gemini-decision-2` (`v1beta` Decisions API)
  - **Live Camera + Voice Counter Advisor:** `gemini-4-live` (`v1beta` Live API)
  - **Spoken Verdict Narration (TTS):** `gemini-3.8-flash-lite-tts` (`v1beta`, `24kHz` WAV)

### D-04: Risk & Predatory Signal Evaluation Architecture
- **Question:** Should risk flags come from deterministic code rules or the Gemini Decisions API?
- **Answer:** **Use a dual-layer approach.** Layer A runs configurable deterministic code rules (`red` / `yellow` / `green` thresholds for upfront fees, flat-rate traps, APR mismatches, compounding late charges, and foreclosure penalties). Layer B runs one batched `gemini-decision-2` call (`noul`, `choice`, and `score` rubrics) for calibrated policy/predatory-app probabilities, degrading gracefully to deterministic rules if the Decisions call errors or hits quota.

### D-05: Live Counter Advisor Transport & Secret Protection
- **Question:** Should the browser connect directly to Gemini Live with an ephemeral token or connect via our backend?
- **Answer:** **Use a server-bridged WebSocket (`WS /api/live`) on the Express server.** `GEMINI_API_KEY` never leaves the backend, live model tool calls (`calculate_true_apr`, `simulate_late_payment`, `simulate_prepayment`, `convert_to_shop_earnings`) execute directly against the shared deterministic calculator on the server, and a **Tap-to-Record** HTTPS voice fallback handles weak or dropped mobile connections.

### D-06: Spoken Verdict Audio Strategy (`en-IN`, `hi-IN`, `mr-IN`)
- **Question:** How should spoken verdicts be generated across English, Hindi, and Marathi without requiring a separate Google Cloud TTS service account?
- **Answer:** Use `gemini-3.8-flash-lite-tts` via `GEMINI_API_KEY` on `POST /api/speak` (cached by `text + locale` SHA-256 hash) as primary audio, pre-generated audio assets in Demo Mode (zero API calls), and browser `window.speechSynthesis` strictly as an offline/error fallback.

### D-07: Scan Persistence, Auth & Borrower Image Privacy
- **Question:** Do users have to sign in to use ClearTerms, and should uploaded loan photos be saved in Firestore?
- **Answer:** **Use hybrid persistence and never store raw images in the cloud.** The app works immediately signed-out via `localStorage`/`IndexedDB` and syncs scan history + post-disbursal checks to **Firebase Firestore** when signed in via Google Sign-In (`signInWithPopup`). Raw offer photos and SMS screenshots (base64/blobs) are **never** written to Firestore (kept ephemeral in browser memory only), and testing/demos use fictional sample documents exclusively.

### D-08: Demo Reliability & Quota Protection
- **Question:** How do we ensure zero-failure live demos and avoid burning API quota on duplicate scans or rate limits?
- **Answer:** Provide a **Zero-API Demo Mode** (UI toggle, `?demo=1`, or `DEFAULT_DEMO_MODE=true`) preloaded with 4 synthetic sample offers (English flat-rate trap, Hindi hidden deductions + compounding penalty, Marathi prepayment penalty, and English fair offer control), backed by SHA-256 extraction/TTS caching and exponential backoff with jitter on `429`/`503` responses.

### D-09: Legal, Ethical & Language Guardrails
- **Question:** Can ClearTerms judge whether a loan offer is "illegal" or "a scam", or offer financial/legal advice?
- **Answer:** **No — strictly informational only.** Always use *"warning signs"* and *"APR mismatch"*, never *"illegal"*, *"unlawful"*, or *"scam"*. Display a persistent quiet disclaimer, surface RBI regulated-lender verification guidance + the **1930 National Cybercrime Helpline** when predatory digital lending signals appear, and explicitly label fair-rate comparison benchmarks as seeded illustrative sample data.

### D-10: Hosting & Deployment Architecture
- **Question:** Should frontend and backend be deployed separately or as a unified service?
- **Answer:** **Deploy a single Node.js + Express + TypeScript container to Google Cloud Run (`asia-south1`)** via a multi-stage `Dockerfile`. One service hosts the compiled Vite React PWA, `/api/*` endpoints, and `WS /api/live` over automatic HTTPS (required for mobile camera and microphone) with an extended request timeout for WebSockets.
