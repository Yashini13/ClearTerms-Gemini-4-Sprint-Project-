# Shop-Owner Units & What-If Simulators Specification (`src/client/components/simulators/spec.md`)

## 1. Purpose & Scope
`src/client/components/simulators/` translates abstract percentages into everyday borrower realities (`FR-3`, `FR-6`)—expressing loan costs in **days of shop/daily earnings** and letting users test *"What if I'm late once?"* or *"What if I repay early?"* instantaneously on the client with **zero API calls**.

## 2. File-by-File Specifications

### 2.1 `ShopEarningsBar.tsx` — Daily Income Translator
- Compact single-row interactive bar with an inline numeric input for **Daily Earnings (`₹/day`)** (default `₹800/day`, quick preset chips `₹500 · ₹800 · ₹1,200 · ₹2,000`).
- Calls `calculateShopOwnerUnits(calculation, dailyEarnings)` (`src/shared/calculator.ts`) synchronously on keystroke and displays in active language:
  - **Monthly EMI:** `{emi_in_days} days of your earnings every month`
  - **Upfront Deductions:** `{upfront_fees_in_days} days of work deducted on Day 1`
  - **Total Extra Cost:** `{total_extra_cost_in_days} total days of earnings above cash received`

### 2.2 `WhatIfSimulator.tsx` — Missed Payment & Early Foreclosure Controls
- Two clean, accessible tab/accordion panels powered purely by `src/shared/calculator.ts` in browser memory:
  1. **"What if I miss / delay an EMI?"**
     - Steppercontrols for `Missed EMIs (1–3)` and `Months Delayed (1–6)` (`>= 44px` stepper buttons).
     - Displays exact penalty in ₹, highlighting the exponential jump when `late_fee_terms.compounds === true` vs. simple fixed fee, alongside the substituted formula.
  2. **"What if I prepay / close early?"**
     - Slider/stepper for `Prepay at Month N` (`1 .. tenure_months - 1`).
     - Alerts if `N <= lock_in_months` (lock-in restriction), shows remaining reducing-balance principal at Month `N`, foreclosure penalty ₹, total payout to close, and net interest saved (or lost due to steep penalty).
