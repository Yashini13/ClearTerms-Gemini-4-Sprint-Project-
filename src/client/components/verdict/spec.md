# Verdict, Lender Script & Counter Receipt Specification (`src/client/components/verdict/spec.md`)

## 1. Purpose & Scope
`src/client/components/verdict/` renders the core audit outcome (`FR-4`, `FR-5`, `FR-6`, `FR-10`, `FR-13`): the traffic-light risk headline, `"Math-Verified"` firewall badge, spoken narration player, Advertised-vs-Real APR comparison, warning checklist, 3 tailored lender questions, 1930 cybercrime helpline guidance, and the stretch Counter Promise QR Receipt modal.

## 2. File-by-File Specifications

### 2.1 `AuditResultView.tsx`
- **Desktop vs. Mobile Orchestration:**
  - On Desktop (`>= 1024px`), arranges a 2-column split: sticky `EvidencePhotoBox` on the left (`5/12` width) and scrollable audit ledger (`AuditResultView` sections + `ShopEarningsBar` + `WhatIfSimulator` + `AskLenderCard`) on the right (`7/12` width).
  - On Mobile, renders a clean single-scroll hierarchy with collapsible/interactive `EvidencePhotoBox` + `WorkingTrailDrawer`.
- **Verdict Headline Banner:**
  - Semantic pair (`red` / `yellow` / `green` surface + icon + localized headline).
  - **`"Math-Verified"` Badge ([Priority #1]):** Displays verified status from `numericGuard` confirming every number in the verdict matches deterministic `calculator.ts` outputs.
  - Prominent **Listen Aloud** button (`speechPlayer.ts`) playing `24kHz` spoken explanation in `en-IN`, `hi-IN`, or `mr-IN` with play/stop state.
  - Unboxed metadata line: `Lender Name · Offer Category · Tenure · Confidence`.
- **Advertised vs. Real APR Comparison Card:**
  - Side-by-side `IBM Plex Mono tabular-nums` figures:
    - **They Say (Stated Rate):** e.g., `12.00% p.a. (Flat)`
    - **You Really Pay (True APR):** e.g., `25.42% p.a. (Reducing)`
  - Clear rupee rows (`Sanctioned`, `Actual Cash In Hand (t0)`, `Total Repayment`, `Total Extra Cost ₹`), tapping any figure highlights its bounding box in `EvidencePhotoBox` and opens its `WorkingTrailDrawer` formula.
  - If `stated_apr_mismatch` exceeds threshold, displays an explicit **"APR Mismatch"** callout (never *"illegal"*).
- **Action Bar:** *Save Scan*, *Check Disbursal SMS*, *Ask Live Advisor About This Offer* (seeds `WS /api/live` context), and *Save Signed Counter Receipt (QR)* (when Phase 7 enabled).

### 2.2 `AskLenderCard.tsx`
- **Warning Signs Checklist:** Unboxed hairline-separated rows combining Layer A `RuleFlag[]` (tappable to jump to `source_box` on the photo) and Layer B `gemini-decision-2` calibrated rubric summary (with graceful status note if `decisionSummary.degraded === true`).
- **1930 Cybercrime Helpline & RBI Guidance Banner (`D-09`):** Automatically surfaced whenever `PREDATORY_APP_SIGNALS` or `gemini-decision-2` sensitive-permission / personal-UPI / upfront-transfer gates trigger, showing clickable `tel:1930` and RBI regulated-lender check advice.
- **3 "Ask the Lender" Questions (`FR-5`):** Numbered `1–3` counter-ready questions in the user's active language with 1-tap **Copy** and **Play Aloud** buttons per question.

### 2.3 `ReceiptQrModal.tsx` **[Phase 7 / Priority #4 — Build After #1–#3]**
- Calls `POST /api/receipt/sign` and renders a clean, printable/downloadable **Counter Promise Audit Card** containing lender name, promised net disbursal, true APR, EMI, tenure, timestamp, and embedded `qrcode` SVG/PNG (containing **zero** raw loan images).
- Provides *Download Receipt PNG* and *Copy Verification Token* actions for later verification in `DisbursalCheckView`.
