# Multilingual Localization Specification (`src/client/i18n/spec.md`)

## 1. Purpose & Scope
`src/client/i18n/` provides complete, idiomatic translations across **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Marathi (`mr-IN`)** so first-time borrowers and small shop owners can navigate every tab, understand every risk badge, and read safety disclaimers in their preferred language (`FR-1`, `D-01`).

## 2. File-by-File Specifications

### 2.1 `index.ts` — Typed Translation Hook & Formatter Helpers
- Exports `TranslationDictionary` TypeScript type (enforcing 100% key parity across `en-IN.ts`, `hi-IN.ts`, and `mr-IN.ts` at compile time).
- Exports `I18nProvider` & `useI18n()` returning `{ locale, setLocale, t, formatRupees, formatPercent }`:
  - `formatRupees(amount)`: Formats using `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })` (`₹1,20,000` Indian lakh/crore grouping).
  - `formatPercent(rate, decimals = 2)`: Formats fixed tabular percentages (`25.40%`).

### 2.2 `en-IN.ts`, `hi-IN.ts`, `mr-IN.ts` — Trilingual Copy Dictionaries
Each locale file provides complete strings for:
1. **Navigation & Header:** Brand tagline (*"Know the real cost of your loan."*), 4 tab labels (`Scan`, `Live`, `Check`, `History`), Demo Mode pill, Sign-In / Sign-Out labels.
2. **Capture & Stage Progress:** Camera capture CTA, upload CTA, 4 sample offer card titles/subtitles, and 4 pipeline progress labels (*Reading paper -> Checking math -> Reviewing warning signs -> Preparing explanation*).
3. **Verdict & Badges:**
   - Traffic-light status headlines (`Red: Warning Signs Found`, `Yellow: Check Before Signing`, `Green: Looks Clear`).
   - `"Math-Verified"` (`GeminiNumericGuard`) badge label & tooltip explanation.
   - Advertised vs. Real APR comparison labels, In-Hand Cash, Total Extra Cost, and *"APR mismatch"* notice.
4. **Simulators & Evidence:** Shop-owner daily earnings prompt (*"This EMI equals {days} days of your shop earnings"*), 1-late-EMI & early-prepayment slider labels, inline OCR field edit controls, and *"Retake clearer photo"* prompt.
5. **Live Counter Advisor:** Start/Stop voice session, *"Snap Current Page"*, `LiveVisionGovernor` efficiency label, and *"Tap to Ask (Fallback)"* controls.
6. **Post-Disbursal & History:** SMS/passbook upload prompt, Counter Receipt QR verification status, undisclosed deduction alert, and **mandatory seeded illustrative data label** on the Fair-Rate Benchmark chart.
7. **Safety, Legal & Helpline Guardrails (`D-09`):**
   - Strictly uses *"warning signs"* (`चेतावनी संकेत` / `धोक्याची चिन्हे`) and *"APR mismatch"* (`APR विसंगति` / `APR तफावत`) — **never** *"illegal"* or *"scam"*.
   - **1930 National Cybercrime Helpline** & RBI regulated-lender verification banner copy.
   - Persistent footer disclaimer stating ClearTerms is an informational reading and calculation aid, not financial or legal advice.
