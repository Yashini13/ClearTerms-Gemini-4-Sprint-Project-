# Post-Disbursal Mismatch Check Specification (`src/client/components/disbursal/spec.md`)

## 1. Purpose & Scope
`src/client/components/disbursal/DisbursalCheckView.tsx` implements the *"Did They Keep Their Word?"* post-disbursal verification flow (`FR-8`, `FR-13`), catching undisclosed processing/insurance deductions taken out between loan signing and bank account credit.

## 2. `DisbursalCheckView.tsx` Specifications
- **Step 1 — Select Promised Net Disbursal Source:**
  1. **Pick a Saved Scan:** Dropdown/list of recent scans from `storageAdapter` pre-filling `expectedNet = net_disbursed` and `lenderName`.
  2. **Manual Entry:** Direct `₹` input for promised in-hand disbursal amount.
  3. **Counter Promise QR / Token Verification ([Phase 7 / Priority #4]):** Upload/paste a signed Counter Promise Receipt (`POST /api/receipt/verify`), displaying a cryptographic *"Signature Verified — Tamper-Free Counter Promise"* badge and auto-filling the exact promised net disbursal.
- **Step 2 — Provide Disbursal Proof:**
  - Upload bank credit SMS screenshot / passbook photo (`JPEG`/`PNG`/`WebP`, resized client-side) **or** paste bank credit SMS text directly (plus a 1-tap *Try Sample SMS Mismatch* button in Demo Mode).
- **Step 3 — Deterministic Shortfall Verdict:**
  - Calls `POST /api/verify-disbursal` (`gemini-4-neon` reads credited amount -> `calculator.verifyDisbursalDelta` computes exact shortfall).
  - Displays side-by-side `IBM Plex Mono tabular-nums` comparison:
    - **Promised Cash In Hand:** `₹47,500`
    - **Actually Credited in Bank:** `₹45,200`
    - **Undisclosed Deduction:** `₹2,300 (-4.84% shortfall)`
  - Allows inline correction if SMS OCR misread a digit and provides a 1-tap *Save Verification to Scan History* action (storing compact numbers only—never the SMS/passbook screenshot).
