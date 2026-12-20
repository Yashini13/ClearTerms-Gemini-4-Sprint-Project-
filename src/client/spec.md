# Frontend Client Root Specification (`src/client/spec.md`)

## 1. Purpose & Scope
`src/client/` is the mobile-first **React + Vite + Tailwind CSS Progressive Web App (PWA)** for **ClearTerms**, engineered for outdoor shop-counter legibility, zero-prompting-skill regional language usability (`en-IN`, `hi-IN`, `mr-IN`), instant local re-calculation via `src/shared/calculator.ts`, and hybrid offline/Firestore persistence.

## 2. Submodules
- `src/client/styles/` — *Calm Daylight Editorial Fintech* CSS custom properties, font stacks, and `tabular-nums` utilities.
- `src/client/i18n/` — Trilingual UI copy, stage indicators, legal disclaimers, and 1930 helpline banners (`en-IN`, `hi-IN`, `mr-IN`).
- `src/client/lib/` — REST API client, `LiveVisionGovernor` (**[Priority #2]**), WebAudio `16kHz`/`24kHz` engine, ticketed `WS /api/live` manager, speech fallback chain, and hybrid `localStorage`/Firestore repository.
- `src/client/components/` — Modular feature-grouped UI views (`layout`, `scan`, `verdict`, `evidence`, `simulators`, `live`, `disbursal`, `history`).

## 3. Root File Specifications

### 3.1 `main.tsx` — Application Entry & PWA Registration
- Mounts `<App />` inside React `StrictMode` on `#root`.
- Imports `src/client/styles/index.css`.
- Initializes PWA service worker update listener (`virtual:pwa-register` when built with `vite-plugin-pwa`) and captures `beforeinstallprompt` for the non-intrusive install trigger.

### 3.2 `App.tsx` — Responsive 4-Tab Shell & Global Audit State
- **4 Primary Tabs:** `scan` (*Scan*) · `live` (*Live Advisor*) · `check` (*Disbursal Check*) · `history` (*History & Benchmarks*).
- **Global Session State Managed Cleanly:**
  - `locale`: `'en-IN' | 'hi-IN' | 'mr-IN'` (persisted in preferences; syncs explanation & TTS locale).
  - `demoMode`: boolean (initialized from `?demo=1` URL param or `/api/healthz` `demoModeDefault`, toggleable in `HeaderBar`).
  - `dailyEarnings`: number (default `₹800`, editable inline; recomputes `ShopOwnerUnitsResult` instantaneously).
  - `activeScan`: `{ offerHash, imagePreviewUrl (ephemeral memory URL only), extraction, calculation, flags, overallRisk, decisionSummary, verdict, numericGuard } | null`.
  - `highlightedFieldId`: string | null (synchronizes `EvidencePhotoBox` bounding-box focus with `AuditResultView` & `WorkingTrailDrawer`).
  - `authUser`: optional Firebase Google user (`null` when signed out or when `VITE_FIREBASE_*` keys are unset).
- **Responsive Viewport Ergonomics:**
  - **Mobile (`375px–430px`):** `52px` top `HeaderBar` + single-scroll workspace + `64px` fixed `BottomNav` (aggregate sticky chrome `< 15%` of viewport height; all interactive controls `>= 44px × 44px`).
  - **Desktop (`>= 1024px` / `1440px`):** Clean 3-zone top navigation bar + spacious `max-w-7xl` 2-column split layout on the Scan Audit view (sticky interactive offer photo on the left, scrollable verdict & formula working ledger on the right).
- **Privacy Guarantee:** `imagePreviewUrl` (`URL.createObjectURL` / memory data URL) is revoked/cleared on reset and is **never** passed to `storageAdapter` for Firestore persistence.
