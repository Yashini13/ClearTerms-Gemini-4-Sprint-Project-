# UI Components Root Specification (`src/client/components/spec.md`)

## 1. Purpose & Scope
`src/client/components/` contains all modular React UI components for **ClearTerms**, organized into 8 domain folders mapping cleanly to the 4 primary tabs (`Scan`, `Live`, `Check`, `History`) and shared layout/interactive primitives.

## 2. Subfolder Map
- `layout/` — Chrome, language switcher, mobile 4-tab bar, and persistent disclaimer/offline banners (`HeaderBar`, `BottomNav`, `FooterDisclaimer`).
- `scan/` — Camera/upload entry, 4 instant Demo sample cards, and 4-stage analysis progress (`ScanCaptureView`).
- `verdict/` — Traffic-light risk verdict, `"Math-Verified"` badge, Advertised-vs-Real APR card, 3 lender questions + 1930 safety notice, and Counter Promise QR modal (`AuditResultView`, `AskLenderCard`, `ReceiptQrModal`).
- `evidence/` — Bidirectional `0–1000` bounding-box photo overlay & formula working drawer with inline OCR correction (`EvidencePhotoBox`, `WorkingTrailDrawer`).
- `simulators/` — Shop-owner daily earnings bar & instant client-side missed-EMI / early-prepayment sliders (`ShopEarningsBar`, `WhatIfSimulator`).
- `live/` — Real-time camera + voice counter advisor with `LiveVisionGovernor` stats, tool callout cards, and Tap-to-Record fallback (`LiveAdvisorView`).
- `disbursal/` — Post-disbursal SMS/passbook mismatch checker & receipt token verifier (`DisbursalCheckView`).
- `history/` — Saved scan filter list & seeded illustrative Fair-Rate Benchmark chart (`HistoryBenchmarksView`).

## 3. Universal Component Rules
1. **Accessibility & Color-Blind Safety:** Every risk status (`red`, `yellow`, `green`) MUST pair semantic surface/text colors with a distinct `lucide-react` icon (`AlertTriangle`, `AlertCircle`, `CheckCircle2`) and explicit localized text label.
2. **Tabular Numerals:** Every ₹ figure, APR %, fee %, and EMI column must apply `font-mono tabular-nums`.
3. **Ergonomic Touch Targets:** Every button, tab item, sample trigger, and interactive ledger row must have a minimum hit area of `44px × 44px`.
4. **Single-Elevation Surface Discipline:** Avoid nesting boxed cards inside boxed cards; separate metadata (`Lender · Tenure · Language`) using clean `·` text dividers and `1px` `#E2E8F0` hairlines.
