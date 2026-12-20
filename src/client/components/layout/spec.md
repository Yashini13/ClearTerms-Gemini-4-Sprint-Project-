# Layout & Navigation Chrome Specification (`src/client/components/layout/spec.md`)

## 1. Purpose & Scope
`src/client/components/layout/` provides the persistent responsive navigation shell, language switcher, Demo Mode indicator, optional Google Sign-In control, offline connectivity status, PWA install banner, and mandatory legal disclaimer.

## 2. File-by-File Specifications

### 2.1 `HeaderBar.tsx`
- **Mobile Height:** Compact `52px` (`h-[52px]`) sticky top bar preserving viewport space.
- **Desktop Layout (`>= 1024px`):** Clean 3-zone header:
  1. Left: **ClearTerms** wordmark + subtle tagline.
  2. Center: Inline 4-tab desktop navigation links (`Scan · Live · Check · History`).
  3. Right: Language segmented switcher (`EN · हिं · मरा`), Demo Mode toggle/indicator, and Google Sign-In / user avatar menu (shown only when `isFirebaseConfigured === true`, with subtle *"Saved on device"* indicator when signed out).

### 2.2 `BottomNav.tsx`
- **Mobile Only (`< 1024px`):** Fixed bottom thumb-zone bar (`64px` + `env(safe-area-inset-bottom)`) keeping total sticky chrome (`HeaderBar + BottomNav`) `< 15%` of mobile viewport height.
- **4 Tabs (`>= 44px × 44px` hit areas):**
  1. `Scan` (`ScanLine` icon)
  2. `Live` (`Mic` / `Video` icon)
  3. `Check` (`FileCheck2` icon)
  4. `History` (`History` / `BarChart3` icon)
- Active tab uses `--accent-primary` (`#1E3A5F`) ink and crisp top indicator bar.

### 2.3 `FooterDisclaimer.tsx`
- **Persistent Quiet Disclaimer (`D-09`, `FR-1`):** Always rendered at the bottom of scrollable content in the active language (`en-IN`, `hi-IN`, `mr-IN`), stating that ClearTerms is an informational reading and math aid—not financial or legal advice—and surfaces warning signs rather than judging legality.
- **Non-Blocking System Banners:**
  - **Offline Indicator:** Subtle banner when `navigator.onLine === false`, noting that Demo samples, saved local history, and client-side math calculators remain 100% functional offline.
  - **PWA Install Helper:** Dismissible install prompt supporting Chromium `beforeinstallprompt` and concise iOS Safari *Share -> Add to Home Screen* instructions.
