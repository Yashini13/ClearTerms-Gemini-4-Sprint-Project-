# Visual Evidence & Formula Working Specification (`src/client/components/evidence/spec.md`)

## 1. Purpose & Scope
`src/client/components/evidence/` implements ClearTerms' *"Show Your Working"* USP (`FR-2`, `FR-3`, `FR-6`): two-way linking between normalized `[ymin, xmin, ymax, xmax]` (`0–1000`) bounding boxes on the photographed loan offer, step-by-step mathematical formulas, and inline user OCR field corrections.

## 2. File-by-File Specifications

### 2.1 `EvidencePhotoBox.tsx` — Responsive `0–1000` Bounding-Box Overlay
- **Coordinate Scaling:**
  - Wraps the rendered `<img>` in a positioned container tracked by `ResizeObserver` so overlays stay aligned across orientation changes, mobile pinch/zoom, and desktop split-pane resizing.
  - Maps Gemini `[ymin, xmin, ymax, xmax]` (`0–1000`) directly to percentage CSS styles relative to the rendered image box:
    - `top: `${ymin / 10}%``
    - `left: `${xmin / 10}%``
    - `height: `${(ymax - ymin) / 10}%``
    - `width: `${(xmax - xmin) / 10}%``
- **Two-Way Interaction:**
  - **Ledger -> Photo:** When `highlightedFieldId` is selected in `AuditResultView` or `AskLenderCard`, illuminates the matching box with high-contrast `#1E3A5F` / semantic outline and subtle compositor pulse (`opacity`/`transform`).
  - **Photo -> Ledger:** Tapping any bounding box directly on the image sets `highlightedFieldId` and opens its corresponding formula/source entry in `WorkingTrailDrawer`.
- **Low-Confidence / Unreadable Field Prompt:** If `extraction.unreadable_fields.length > 0` or `confidence < 0.65`, displays a subtle top strip prompting the user to verify/edit numbers below or retake a clearer photo.

### 2.2 `WorkingTrailDrawer.tsx` — Formula Audit & Inline OCR Editor
- **Mathematical Working Trail (`working_trail[]`):**
  - Displays the selected metric's exact `formula_display`, `substituted_equation` (in `IBM Plex Mono tabular-nums`), solver metadata (`Bisection Solver · 1e-9 precision · N iterations`), and extracted input lines used.
- **Inline OCR Field Verification & Correction (`FR-2`):**
  - Lets the borrower inspect and edit core extracted figures (`Sanctioned Amount`, `In-Hand Amount`, `EMI`, `Tenure Months`, `Stated Rate %`, `Rate Type: Flat/Reducing`, `Upfront Fees ₹`).
  - Editing any field runs `src/shared/calculator.ts` and `src/shared/rulesEngine.ts` **immediately in browser memory (`< 5ms`, `0` API calls)**, updating True APR, flags, and working equations live with an *"Edited by you"* indicator and 1-tap *Reset to Scanned Values*.
