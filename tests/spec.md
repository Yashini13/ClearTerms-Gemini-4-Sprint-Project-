# Automated Test Suite Specification (`tests/spec.md`)

## 1. Purpose & Scope
`tests/` contains the **Vitest** automated verification suites covering financial mathematics, deterministic risk flagging, numeric hallucination prevention, client vision frame gating, backend security controls, and Firestore security schema invariants.

## 2. Test Execution Rules
- **Zero Live AI Quota Burn:** Unit and integration tests in `tests/` must run 100% deterministically offline with **zero** live `@google/genai` network calls.
- **Spreadsheet/Hand-Verified Oracles:** Financial assertions in `calculator.test.ts` must compare against independently verified Excel/IRR reference figures.

## 3. File-by-File Specifications

### 3.1 `calculator.test.ts` (Phase 1)
- Flat-rate trap verification: e.g., ₹1,00,000 sanctioned, 12% p.a. flat (1% p.m.) over 12 months (`EMI = ₹9,333.33`) -> verifies bisection nominal APR (`~21.46%`) and extra rupee cost.
- Upfront fee + bundled insurance deduction impact on $t_0$ net disbursed (`₹50,000` sanctioned minus `₹2,500` processing minus `₹1,500` insurance = `₹46,000` received) -> verifies sharp true APR jump.
- Weekly (`m = 52`) and biweekly (`m = 26`) micro-loan installment schedule solving.
- Missed payment simulation: simple fixed fee vs. monthly **compounding** penalty (`d = 1, 3, 6` months).
- Early prepayment / foreclosure at month $N$: reducing-balance remaining principal, lock-in restriction, foreclosure fee vs. interest saved.
- Shop-owner daily earnings conversion (`₹800/day`) & post-disbursal shortfall math (`expectedNet - actualCredited`).
- Asserts `working_trail[]` completeness (non-empty `formula_display` and `substituted_equation` for every output).

### 3.2 `rulesEngine.test.ts` (Phase 1)
- Boundary tests around `rulesConfig.json` thresholds (`<=3%` Green, `3.01–6%` Yellow, `>6%` Red upfront fees).
- Flat-rate trap (`>= 4.0%` spread -> Red), APR mismatch (`> 0.5%` delta -> Red, asserting output text contains `"mismatch"` and never `"illegal"` or `"scam"`).
- Predatory digital lending signals triggering Red + `show_helpline_1930: true`.
- Low confidence / `unreadable_fields` triggering Yellow retake-photo warning.
- Overall risk rollup (`red > yellow > green`).

### 3.3 `numericGuard.test.ts` (Phase 1 — **[Priority #1]**)
- Latin (`0-9`) + Devanagari (`०-९`) digit normalization (`₹१,२०,०००` -> `120000`, `२५.४%` -> `25.4`).
- Valid prose containing exact and rounded allowlist figures passes (`verified: true`, `math_verified_badge: true`).
- Hallucinated rupee amount or altered APR triggers deterministic fallback (`used_deterministic_fallback: true`) in `en-IN`, `hi-IN`, and `mr-IN`, guaranteeing zero unverified figures in `sanitized_verdict`.
- Helpline `1930` and bullet indices (`1`, `2`, `3`) are not falsely flagged as hallucinated loan amounts.

### 3.4 `liveVisionGovernor.test.ts` (Phase 4 — **[Priority #2]**)
- Synthetic `32×32` grayscale buffers:
  - Identical consecutive frames -> blocked (`shouldSend = false`), incrementing skipped-frame token savings counter.
  - Uniform/motion-blurred frame (low 3×3 Laplacian variance) -> blocked (`reason: 'blurry'`).
  - Sharp new page with high pixel delta -> approved (`shouldSend = true`).
  - Manual `"Snap Current Page"` override -> forces send when sharp or warns user if severely blurred.

### 3.5 `securityShield.test.ts` (Phases 2 & 7 — **[Priorities #3 & #4]**)
- Magic-byte validator accepts valid `JPEG` (`FF D8 FF`), `PNG` (`89 50 4E 47`), and `WebP` (`RIFF....WEBP`) headers under `4MB`; rejects renamed `.exe`/`.html`/text files and `>4MB` buffers.
- HMAC WebSocket session tickets (`sessionTicket.ts`): valid within TTL, rejected when expired, tampered, wrong origin, or replayed a second time.
- PII scrubber (`piiScrubber.ts`): redacts 12-digit Aadhaar numbers, PAN (`ABCDE1234F`), and 10-digit Indian mobile numbers while preserving loan rupee figures.
- Circuit breaker (`circuitBreaker.ts`): opens after consecutive upstream failures and auto-recovers after cooldown.
- **[Phase 7]** Counter Promise receipt signing & `timingSafeEqual` verification rejects 1-rupee or 1-character tampering.

### 3.6 `firestoreRules.test.ts` (Phase 5)
- Validates `firestore.rules` syntax and structural invariants against `firebase-blueprint.json` (owner-only `request.auth.uid == userId`, `hasOnly` field whitelist, max string lengths blocking base64 image blobs, `request.query.limit <= 25`).
