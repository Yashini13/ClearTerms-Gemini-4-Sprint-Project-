# Offer Capture & Demo Entry Specification (`src/client/components/scan/spec.md`)

## 1. Purpose & Scope
`src/client/components/scan/ScanCaptureView.tsx` is the zero-friction home entry screen (`FR-1`) where a borrower captures a loan offer via rear camera, uploads an image screenshot, or launches one of the **4 fictional Demo sample offers** with a single tap.

## 2. `ScanCaptureView.tsx` Specifications
- **Primary Action Zone:**
  - Dominant `#1E3A5F` CTA button: **Photograph Loan Offer** wired to `<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment">` (`>= 48px` height).
  - Secondary outline CTA: **Upload Offer Screenshot / Photo** (standard file picker without `capture` attribute for BNPL/app screenshots) + quick shortcut to **Ask Live Counter Advisor**.
- **Zero-API Instant Sample Strip (`4 Synthetic Offers`):**
  - Displays 4 clean single-elevation cards loading instantaneously (`0` API calls):
    1. *QuickKhata Finance* (`English`) — Advertised `12% Flat` trap.
    2. *प्रगति माइक्रोफाइनेंस* (`हिंदी`) — Hidden upfront deductions + compounding late fee.
    3. *सह्याद्री पे-लेटर* (`मराठी`) — Foreclosure lock-in & prepayment penalty.
    4. *JanSeva Co-op Credit* (`English`) — Transparent reducing-balance fair control.
- **4-Stage Analysis Progress State:**
  - While `/api/analyze` is in flight, disables duplicate taps and renders a calm SVG progress indicator stepping through localized stages:
    1. *Reading loan paper...*
    2. *Computing true APR & fees...*
    3. *Checking warning signs...*
    4. *Preparing plain-language summary...*
- **Recoverable Error Banner:** Clear inline guidance if an uploaded file is unreadable/unsupported, exceeds size limits, or encounters a temporary network/quota error (offering 1-tap retry or Demo sample preview).
