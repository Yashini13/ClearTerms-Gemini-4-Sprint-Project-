# Shared Deterministic Core Specification (`src/shared/spec.md`)

## 1. Purpose & Scope
`src/shared/` is the pure-TypeScript mathematical, schema, and policy core of **ClearTerms**. Every file in this folder runs identically in Node.js (Express REST routes, `WS /api/live` tool handlers, Vitest) and in the browser (instant client-side OCR edits, Shop-Owner daily earnings conversion, and What-If sliders with zero API calls).

## 2. Module Boundary Rules
- **Zero External Runtime Dependencies:** Must **never** import `@google/genai`, `firebase/*`, Node built-ins (`fs`, `crypto`, `path`), or DOM APIs (`window`, `document`).
- **Determinism Guarantee:** Given identical `OfferExtraction` inputs and configuration parameters, every function in `src/shared/` must return byte-identical outputs across runs (`Same Offer, Same Answer`).

## 3. File-by-File Specifications

### 3.1 `types.ts` — Canonical Domain Contracts
Defines strict TypeScript types shared across API payloads, UI state, and storage:
- `SupportedLocale`: `'en-IN' | 'hi-IN' | 'mr-IN'`
- `OfferCategory`: `'bnpl' | 'micro_loan' | 'emi' | 'instant_app' | 'other'`
- `RiskSeverity`: `'red' | 'yellow' | 'green'`
- `BoundingBox`: `[number, number, number, number]` (`[ymin, xmin, ymax, xmax]` normalized on a `0–1000` grid).
- `ExtractedFieldWithBox<T>`: `{ value: T; box?: BoundingBox | null }`
- `FeeItem`: `{ id: string; label: string; amount: number | null; percent_of_principal: number | null; type: 'upfront' | 'recurring' | 'insurance' | 'penalty'; deducted_upfront: boolean; box?: BoundingBox | null }`
- `InstallmentItem`: `{ index: number; due_date?: string | null; amount: number }`
- `LateFeeTerms`: `{ raw_text: string | null; fixed_amount: number | null; percent_per_month: number | null; compounds: boolean; grace_days: number | null; box?: BoundingBox | null }`
- `PrepaymentPenaltyTerms`: `{ raw_text: string | null; percent_of_outstanding: number | null; flat_fee: number | null; lock_in_months: number | null; allowed: boolean; box?: BoundingBox | null }`
- `PredatoryClue`: `{ signal_type: 'permissions_access' | 'upfront_transfer_demand' | 'personal_upi_repayment' | 'coercive_clause'; text: string; box?: BoundingBox | null }`
- `OfferExtraction`: Full structured extraction contract (`language`, `lender_name`, `offer_category`, `amount_sanctioned`, `amount_received`, `tenure_months`, `payment_frequency`, `emi_amount`, `stated_rate`, `rate_type: 'flat' | 'reducing' | 'unknown'`, `stated_apr`, `has_kfs`, `installments[]`, `fees[]`, `late_fee_terms`, `prepayment_penalty_terms`, `penalty_clauses[]`, `predatory_clues[]`, `field_boxes`, `confidence`, `unreadable_fields[]`).
- `WorkingStep`: `{ id: string; label: string; value: number; formatted_value: string; formula_display: string; substituted_equation: string; inputs_used: string[]; source_box?: BoundingBox | null }`
- `CalculationResult`: `{ net_disbursed: number; periodic_rate: number; true_apr_nominal: number; effective_annual_rate: number; solver_method: 'bisection'; solver_iterations: number; total_repayment: number; total_interest: number; total_fees: number; total_extra_cost: number; flat_vs_reducing_delta_apr: number | null; flat_vs_reducing_extra_rupees: number | null; stated_apr_mismatch: number | null; late_payment_simulation: LateSimulationResult; prepayment_simulation: PrepaymentSimulationResult; shop_owner_units?: ShopOwnerUnitsResult; working_trail: WorkingStep[] }`
- `RuleFlag`: `{ id: string; severity: RiskSeverity; title_key: string; reason: string; metric_value?: string; source_box?: BoundingBox | null; show_helpline_1930?: boolean }`
- `DecisionSummary`: Calibrated `gemini-decision-2` output (`gates`, `offer_category_choice`, `clarity_score`, `degraded: boolean`, `status_note?: string`).
- `NumericGuardReport`: `{ verified: boolean; math_verified_badge: boolean; flagged_tokens: string[]; used_deterministic_fallback: boolean; sanitized_verdict: string; sanitized_questions: string[] }`
- `DisbursalCheckResult`: `{ expected_net: number; actual_credited: number; undisclosed_deduction: number; variance_percent: number; credit_date?: string | null; reference_text?: string | null; mismatch_detected: boolean; working_step: WorkingStep }`
- `CounterPromiseReceiptPayload`: Canonical signed receipt data (`v: 1`, `offerHash`, `lenderName`, `sanctioned`, `promisedNetDisbursal`, `trueApr`, `emi`, `tenureMonths`, `riskLevel`, `ts`).

### 3.2 `schemas.ts` — Gemini Structured Output & Validation Schemas
- Exports strict OpenAPI/JSON Schema definitions compatible with `@google/genai` `responseSchema` for:
  1. `OFFER_EXTRACTION_SCHEMA` (enforcing `0–1000` integer/float arrays of length 4 for bounding boxes, enums for `rate_type`/`payment_frequency`, nullable fields instead of omitted guesses).
  2. `DISBURSAL_EXTRACTION_SCHEMA` (`credited_amount`, `credit_date`, `sender_or_bank`, `reference_id`, `visible_deduction_notes[]`, `confidence`).
  3. `VERDICT_EXPLANATION_SCHEMA` (`verdict_text` 3–5 sentences, `ask_lender_questions` exact array of 3 strings).
- Exports lightweight runtime guards (`validateOfferExtraction`, `validateDisbursalExtraction`) to sanitize raw JSON payloads without external heavy validators.

### 3.3 `constants.ts` — Global Constants & Defaults
- `SUPPORTED_LOCALES` (`['en-IN', 'hi-IN', 'mr-IN']`), `DEFAULT_LOCALE = 'en-IN'`.
- `DEFAULT_DAILY_EARNINGS_INR = 800`.
- `PAYMENT_PERIODS_PER_YEAR`: `{ monthly: 12, biweekly: 26, weekly: 52 }`.
- `BISECTION_CONFIG`: `{ minRate: 0, maxRate: 10, tolerance: 1e-9, maxIterations: 100 }`.
- `HELPLINE_1930 = '1930'` and RBI Sachet / regulated-entity directory reference URLs.

### 3.4 `rulesConfig.json` — Editable Threshold Configuration
- Declarative JSON thresholds (no code changes needed to tune):
  - `upfrontFeeYellowPct`: `3.0`, `upfrontFeeRedPct`: `6.0`
  - `flatRateTrapMinDeltaPct`: `4.0`
  - `aprMismatchThresholdPct`: `0.5`
  - `highFixedLateFeeInr`: `500`
  - `lowConfidenceThreshold`: `0.65`
  - `numericGuardRupeeTolerance`: `2`, `numericGuardAprTolerancePct`: `0.15`

### 3.5 `calculator.ts` — Deterministic Financial Engine
Implements pure functions covered by `tests/calculator.test.ts`:
1. `computeNetDisbursed(offer)`: Uses explicit `amount_received` if stated; else `amount_sanctioned - sum(upfront_deducted_fees_and_insurance)`.
2. `buildCashFlowSchedule(offer)`: Uses explicit `installments[]` if present; else derives periodic outflow (`emi_amount + recurring_fees`), deriving standard flat or reducing EMI when `emi_amount` is absent on paper.
3. `solveTrueAprBisection(netDisbursed, cashFlows, periodsPerYear)`:
   - Solves $\sum_{k=1}^{n} \frac{\text{CF}_k}{(1 + r)^k} - \text{NetDisbursed} = 0$ over $r \in [0, 10]$ with $\epsilon = 10^{-9}$ (up to 100 iterations).
   - Computes **Nominal Annualized APR** ($r \times m$, RBI KFS convention) and **Effective Annual Rate** ($(1 + r)^m - 1$).
4. `computeFlatVsReducingComparison(offer, calc)`: Quantifies exact rupee overpayment caused by flat-rate interest quoting and upfront fee deductions.
5. `simulateLatePayment(offer, missedCount = 1, monthsDelayed = 1)`: Models grace days, fixed late penalty, and simple vs. **compounding** monthly penalty (`principal_or_emi * ((1 + rate)^d - 1)`).
6. `simulatePrepayment(offer, calc, prepayAtMonth)`: Generates reducing-balance amortization schedule to month $N$, checks `lock_in_months`, computes `foreclosure_fee`, and compares against remaining scheduled interest saved.
7. `calculateShopOwnerUnits(calc, dailyEarnings)`: Computes `emi_in_days`, `upfront_fees_in_days`, and `total_extra_cost_in_days`.
8. `verifyDisbursalDelta(expectedNet, actualCredited)`: Computes `undisclosed_deduction = expectedNet - actualCredited` and percentage shortfall.
9. Emits complete `working_trail: WorkingStep[]` linking each computed value to its human-readable formula, substituted equation, and `source_box`.

### 3.6 `rulesEngine.ts` — Deterministic Policy Evaluator (Layer A)
- `evaluateOfferRules(offer, calculation, config = rulesConfig)`:
  - Evaluates `UPFRONT_FEE_HIGH` (>3% Yellow, >6% Red), `PREPAYMENT_PENALTY` (Red), `COMPOUNDING_LATE_FEE` (Red if compounds, Yellow if high fixed fee), `FLAT_RATE_TRAP` (Red when flat & `true_apr - stated_rate >= 4%`), `APR_MISMATCH` (Red when `|true_apr - stated_apr| > 0.5%` — strictly worded `"APR mismatch"`, never `"illegal"`), `MISSING_KFS_APR` (Yellow), `PREDATORY_APP_SIGNALS` (Red + sets `show_helpline_1930 = true`), and `UNREADABLE_KEY_FIELDS` (Yellow + retake photo prompt).
  - Computes `overallRisk`: worst severity across triggered rules (`red > yellow > green`).

### 3.7 `numericGuard.ts` — Numeric Hallucination Firewall **[Priority #1]**
- `normalizeIndicDigits(text)`: Maps Devanagari digits (`०`–`९`, U+0966..U+096F) to ASCII (`0`–`9`) and strips Indian/Western comma separators (`1,20,000` -> `120000`).
- `extractNumericTokens(text)`: Extracts integers, decimals, rupee amounts, and percentages while ignoring benign fixed allowlist tokens (e.g., helpline `1930`, numbered list prefixes `1.`, `2.`, `3.`).
- `buildCalculatorAllowlist(offer, calc, flags, disbursal?)`: Builds the exact set of verified figures (sanctioned, net disbursed, fees, EMI, tenure, stated rate, nominal APR, EAR, total repayment, extra cost, what-if outputs, shop-owner days, rule count).
- `enforceNumericGuard(verdictText, questions, allowlist, locale, contextSummary)`:
  - Checks every extracted number in `verdictText` and `questions[]` against `allowlist` within tolerance (`±₹2` integer rounding, `±0.15%` rate rounding).
  - If 100% pass: returns `{ verified: true, math_verified_badge: true, used_deterministic_fallback: false, ... }`.
  - If any unverified/hallucinated number appears: logs flagged tokens and deterministically substitutes a clean, localized (`en-IN` / `hi-IN` / `mr-IN`) template verdict + questions populated strictly from `CalculationResult` and `RuleFlag[]`, ensuring an unverified figure **never** reaches the user.

### 3.8 `benchmarks.ts` — Seeded Illustrative Reference Ranges
- Exports typical Indian borrower APR bands (`Bank Gold Loan: 9–13%`, `Prime Personal Loan: 11–18%`, `Regulated NBFC / Microfinance: 18–26%`, `Credit Card / High-Cost BNPL EMI: 28–42%+`) along with mandatory `isSeededIllustrativeData: true` metadata and localized disclaimer keys.

### 3.9 `samplesData.ts` — 4 Synthetic Demo Offers
- Exports `DEMO_SAMPLES` (`sample-1-en-flat`, `sample-2-hi-fees`, `sample-3-mr-prepay`, `sample-4-en-fair`) using strictly fictional lender names (*QuickKhata Finance*, *प्रगति माइक्रोफाइनेंस*, *सह्याद्री पे-लेटर*, *JanSeva Co-op Credit*).
- Runs each ground-truth `OfferExtraction` dynamically through `calculator.ts`, `rulesEngine.ts`, and `numericGuard.ts` so Demo Mode always exercises live deterministic code.

## 4. Phase & Verification Gate
- **Build Phase:** Phase 1 (Core Math & Priority #1).
- **Exit Gate:** 100% pass rate on `tests/calculator.test.ts`, `tests/rulesEngine.test.ts`, and `tests/numericGuard.test.ts` via `vitest run`.
