# History & Fair-Rate Benchmarks Specification (`src/client/components/history/spec.md`)

## 1. Purpose & Scope
`src/client/components/history/HistoryBenchmarksView.tsx` provides borrowers with persistent access to past loan audits (`FR-9`, `D-07`) across signed-out `localStorage` and signed-in **Firebase Firestore**, alongside an honest **Fair-Rate Benchmark Comparison** chart contextualizing where an offer's True APR sits.

## 2. `HistoryBenchmarksView.tsx` Specifications
- **Storage Mode Header & Sync Status:**
  - Shows whether history is currently stored *Locally on this device* (`localStorage`) or *Synced to your Google account* (`Cloud Firestore`), with an optional *Sign in with Google to sync across devices* prompt when `isFirebaseConfigured` is true (never blocking signed-out usage).
- **Filterable Saved Scans List:**
  - Filter controls (`>= 44px` tap targets) by **Risk Severity** (`All · Red · Yellow · Green`) and **Language** (`All · EN · हिं · मरा`).
  - Each row renders clean single-elevation editorial layout: traffic-light icon + risk label, `Lender Name · Offer Category · Date`, tabular `Stated Rate -> True APR` & `Extra Cost ₹`, attached post-disbursal check status badge (if verified), **Reopen Full Working** action, and **Delete** action.
- **Seeded Fair-Rate Benchmark Chart (`FR-9`, `D-09`):**
  - Horizontal bar/range visualization (`src/shared/benchmarks.ts`) plotting the active or selected scan's **True APR** against typical Indian credit APR bands:
    - *Bank Gold Loan (`9% – 13%`)*
    - *Prime Personal / Business Loan (`11% – 18%`)*
    - *Regulated NBFC / Microfinance (`18% – 26%`)*
    - *Credit Card Revolving / High-Cost BNPL (`28% – 42%+`)*
  - **Mandatory Labelling Invariant:**Prominently displays a clear notice directly on the chart header/caption in the active language: *"Illustrative seeded reference ranges — for educational comparison only, not live market quotes."*
