import {
  BISECTION_CONFIG,
  DEFAULT_DAILY_EARNINGS_INR,
  PAYMENT_PERIODS_PER_YEAR,
} from './constants';
import type {
  CalculationResult,
  DisbursalCheckResult,
  LateSimulationResult,
  OfferExtraction,
  PrepaymentSimulationResult,
  ShopOwnerUnitsResult,
  WorkingStep,
} from './types';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

/**
 * Deterministic Indian-grouping currency formatter (e.g. 100000 -> "₹1,00,000")
 * independent of host OS ICU locale tables.
 */
export function formatInr(amount: number, decimals = 0): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const fixed = decimals > 0 ? abs.toFixed(decimals) : Math.round(abs).toString();
  const [intPart, decPart] = fixed.split('.');

  let formattedInt = intPart;
  if (intPart.length > 3) {
    const last3 = intPart.slice(-3);
    const rest = intPart.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRest},${last3}`;
  }

  return decPart ? `${sign}₹${formattedInt}.${decPart}` : `${sign}₹${formattedInt}`;
}

export function computeFeeAmount(
  feeAmount: number | null,
  feePct: number | null,
  principal: number
): number {
  if (feeAmount !== null && feeAmount >= 0) {
    return feeAmount;
  }
  if (feePct !== null && feePct >= 0 && principal > 0) {
    return (principal * feePct) / 100;
  }
  return 0;
}

export function computeNetDisbursed(offer: OfferExtraction): {
  sanctioned: number;
  upfrontDeductions: number;
  netDisbursed: number;
} {
  const sanctioned = Math.max(0, offer.amount_sanctioned ?? 0);
  let explicitUpfrontSum = 0;

  for (const fee of offer.fees) {
    if (fee.deducted_upfront) {
      explicitUpfrontSum += computeFeeAmount(
        fee.amount,
        fee.percent_of_principal,
        sanctioned
      );
    }
  }

  if (offer.amount_received !== null && offer.amount_received > 0) {
    const impliedDeduction = Math.max(0, sanctioned - offer.amount_received);
    return {
      sanctioned,
      upfrontDeductions: round2(Math.max(explicitUpfrontSum, impliedDeduction)),
      netDisbursed: round2(offer.amount_received),
    };
  }

  const net = Math.max(0, sanctioned - explicitUpfrontSum);
  return {
    sanctioned: round2(sanctioned),
    upfrontDeductions: round2(explicitUpfrontSum),
    netDisbursed: round2(net),
  };
}

export function computeStandardReducingEmi(
  principal: number,
  annualRatePct: number,
  periodsCount: number,
  periodsPerYear: number
): number {
  if (principal <= 0 || periodsCount <= 0) return 0;
  const r = annualRatePct / 100 / periodsPerYear;
  if (r <= 0) return principal / periodsCount;
  const factor = Math.pow(1 + r, periodsCount);
  return (principal * r * factor) / (factor - 1);
}

export function buildCashFlowSchedule(offer: OfferExtraction): {
  cashFlows: number[];
  periodsPerYear: number;
  recurringFeePerPeriod: number;
  basePeriodicEmi: number;
} {
  const sanctioned = Math.max(0, offer.amount_sanctioned ?? 0);
  const periodsPerYear = PAYMENT_PERIODS_PER_YEAR[offer.payment_frequency] ?? 12;
  const tenureMonths = Math.max(1, offer.tenure_months ?? 12);

  let recurringFeePerPeriod = 0;
  for (const fee of offer.fees) {
    if (fee.type === 'recurring' && !fee.deducted_upfront) {
      recurringFeePerPeriod += computeFeeAmount(
        fee.amount,
        fee.percent_of_principal,
        sanctioned
      );
    }
  }

  if (offer.installments.length > 0) {
    const flows = offer.installments.map(
      (inst) => inst.amount + recurringFeePerPeriod
    );
    const avgBase =
      offer.installments.reduce((acc, i) => acc + i.amount, 0) /
      offer.installments.length;
    return {
      cashFlows: flows,
      periodsPerYear,
      recurringFeePerPeriod: round2(recurringFeePerPeriod),
      basePeriodicEmi: round2(avgBase),
    };
  }

  const count =
    offer.payment_frequency === 'monthly'
      ? Math.max(1, Math.round(tenureMonths))
      : Math.max(1, Math.round((tenureMonths / 12) * periodsPerYear));

  let baseEmi = offer.emi_amount ?? 0;
  if (baseEmi <= 0 && sanctioned > 0) {
    const rate = offer.stated_rate ?? 0;
    if (offer.rate_type === 'flat' && rate > 0) {
      const years = count / periodsPerYear;
      const totalFlatInterest = sanctioned * (rate / 100) * years;
      baseEmi = (sanctioned + totalFlatInterest) / count;
    } else {
      baseEmi = computeStandardReducingEmi(
        sanctioned,
        rate,
        count,
        periodsPerYear
      );
    }
  }

  const periodicOutflow = baseEmi + recurringFeePerPeriod;
  return {
    cashFlows: Array.from({ length: count }, () => periodicOutflow),
    periodsPerYear,
    recurringFeePerPeriod: round2(recurringFeePerPeriod),
    basePeriodicEmi: round2(baseEmi),
  };
}

/**
 * Deterministic Bisection IRR / APR Solver:
 * Finds periodic rate r >= 0 such that sum_{k=1..n} CF_k / (1 + r)^k = netDisbursed.
 */
export function solveTrueAprBisection(
  netDisbursed: number,
  cashFlows: readonly number[],
  periodsPerYear: number
): {
  periodicRate: number;
  nominalAprPct: number;
  effectiveAnnualRatePct: number;
  iterations: number;
} {
  if (netDisbursed <= 0 || cashFlows.length === 0) {
    return {
      periodicRate: 0,
      nominalAprPct: 0,
      effectiveAnnualRatePct: 0,
      iterations: 0,
    };
  }

  const npvDiff = (rate: number): number => {
    let pv = 0;
    for (let k = 0; k < cashFlows.length; k++) {
      pv += cashFlows[k] / Math.pow(1 + rate, k + 1);
    }
    return pv - netDisbursed;
  };

  const atZero = npvDiff(0);
  if (atZero <= 1e-7) {
    return {
      periodicRate: 0,
      nominalAprPct: 0,
      effectiveAnnualRatePct: 0,
      iterations: 1,
    };
  }

  let low: number = BISECTION_CONFIG.minRate;
  let high: number = BISECTION_CONFIG.maxRate;
  while (npvDiff(high) > 0 && high < 1000) {
    high *= 2;
  }

  let mid = 0;
  let iterations = 0;
  for (let i = 0; i < BISECTION_CONFIG.maxIterations; i++) {
    iterations = i + 1;
    mid = (low + high) / 2;
    const val = npvDiff(mid);
    if (Math.abs(val) < BISECTION_CONFIG.tolerance || high - low < 1e-11) {
      break;
    }
    if (val > 0) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const nominalAprPct = mid * periodsPerYear * 100;
  const effectiveAnnualRatePct = (Math.pow(1 + mid, periodsPerYear) - 1) * 100;

  return {
    periodicRate: mid,
    nominalAprPct: round2(nominalAprPct),
    effectiveAnnualRatePct: round2(effectiveAnnualRatePct),
    iterations,
  };
}

export function simulateLatePayment(
  offer: OfferExtraction,
  periodicInstallment: number,
  missedCount = 1,
  monthsDelayed = 1
): LateSimulationResult {
  const safeMissed = Math.max(1, Math.round(missedCount));
  const safeMonths = Math.max(1, Math.round(monthsDelayed));
  const fixedPerMiss = Math.max(0, offer.late_fee_terms.fixed_amount ?? 0);
  const monthlyPct = Math.max(0, offer.late_fee_terms.percent_per_month ?? 0);
  const compounds = Boolean(offer.late_fee_terms.compounds);

  const overdueBase = periodicInstallment * safeMissed;
  const fixedFeeTotal = fixedPerMiss * safeMissed;
  const rate = monthlyPct / 100;

  const interestPenaltyTotal = compounds
    ? overdueBase * (Math.pow(1 + rate, safeMonths) - 1)
    : overdueBase * rate * safeMonths;

  const totalPenaltyCost = fixedFeeTotal + interestPenaltyTotal;
  const totalDue = overdueBase + totalPenaltyCost;

  const formulaSummary = compounds
    ? `Fixed (${formatInr(fixedPerMiss)} × ${safeMissed}) + Compounding (${formatInr(overdueBase)} × ((1 + ${monthlyPct}%)^${safeMonths} - 1))`
    : `Fixed (${formatInr(fixedPerMiss)} × ${safeMissed}) + Simple (${formatInr(overdueBase)} × ${monthlyPct}% × ${safeMonths}m)`;

  return {
    missed_count: safeMissed,
    months_delayed: safeMonths,
    base_installment: round2(periodicInstallment),
    fixed_fee_total: round2(fixedFeeTotal),
    interest_penalty_total: round2(interestPenaltyTotal),
    total_penalty_cost: round2(totalPenaltyCost),
    total_amount_due_for_missed: round2(totalDue),
    compounds,
    formula_summary: formulaSummary,
  };
}

export function simulatePrepayment(
  offer: OfferExtraction,
  sanctioned: number,
  cashFlows: readonly number[],
  periodsPerYear: number,
  prepayAtMonth?: number
): PrepaymentSimulationResult {
  const totalPeriods = Math.max(1, cashFlows.length);
  const defaultMonth = Math.max(1, Math.floor(totalPeriods / 2));
  const targetPeriod = Math.min(
    Math.max(1, Math.round(prepayAtMonth ?? defaultMonth)),
    Math.max(1, totalPeriods - 1)
  );

  const prepayTerms = offer.prepayment_penalty_terms;
  const lockInMonths = Math.max(0, Math.round(prepayTerms.lock_in_months ?? 0));
  const elapsedMonths = Math.round((targetPeriod / periodsPerYear) * 12);
  const withinLockIn = lockInMonths > 0 && elapsedMonths <= lockInMonths;

  // Solve contract amortization periodic rate against sanctioned principal
  const contractIrr = solveTrueAprBisection(
    sanctioned,
    cashFlows,
    periodsPerYear
  );
  const rContract = contractIrr.periodicRate;

  let balance = sanctioned;
  for (let p = 0; p < targetPeriod && p < totalPeriods; p++) {
    const interestPart = balance * rContract;
    const principalPart = Math.max(0, cashFlows[p] - interestPart);
    balance = Math.max(0, balance - principalPart);
  }

  const remainingPayments = cashFlows
    .slice(targetPeriod)
    .reduce((acc, v) => acc + v, 0);

  const pctPenalty = Math.max(0, prepayTerms.percent_of_outstanding ?? 0);
  const flatPenalty = Math.max(0, prepayTerms.flat_fee ?? 0);
  const foreclosureFee =
    totalPeriods <= 1
      ? 0
      : (balance * pctPenalty) / 100 + flatPenalty;

  const grossInterestSaved = Math.max(0, remainingPayments - balance);
  const netSavings = grossInterestSaved - foreclosureFee;

  return {
    prepay_at_month: elapsedMonths || targetPeriod,
    within_lock_in: withinLockIn,
    lock_in_months: lockInMonths,
    allowed: prepayTerms.allowed !== false && !withinLockIn,
    outstanding_principal: round2(balance),
    foreclosure_fee: round2(foreclosureFee),
    total_payoff_amount: round2(balance + foreclosureFee),
    remaining_scheduled_payments: round2(remainingPayments),
    gross_interest_saved: round2(grossInterestSaved),
    net_savings_after_penalty: round2(netSavings),
    formula_summary: `Outstanding ${formatInr(balance)} × ${pctPenalty}% + ${formatInr(flatPenalty)} = ${formatInr(foreclosureFee)} fee`,
  };
}

export function calculateShopOwnerUnits(
  periodicInstallment: number,
  upfrontDeductions: number,
  totalExtraCost: number,
  dailyEarnings = DEFAULT_DAILY_EARNINGS_INR
): ShopOwnerUnitsResult {
  const safeDaily = Math.max(1, dailyEarnings);
  return {
    daily_earnings: round2(safeDaily),
    emi_in_days: round2(periodicInstallment / safeDaily),
    upfront_fees_in_days: round2(upfrontDeductions / safeDaily),
    total_extra_cost_in_days: round2(totalExtraCost / safeDaily),
  };
}

export function verifyDisbursalDelta(
  expectedNet: number,
  actualCredited: number,
  meta?: { creditDate?: string | null; referenceText?: string | null }
): DisbursalCheckResult {
  const safeExpected = round2(Math.max(0, expectedNet));
  const safeActual = round2(Math.max(0, actualCredited));
  const diff = round2(safeExpected - safeActual);
  const variancePct =
    safeExpected > 0 ? round2((Math.abs(diff) / safeExpected) * 100) : 0;
  const mismatchDetected = diff > 2; // > ₹2 shortfall

  return {
    expected_net: safeExpected,
    actual_credited: safeActual,
    undisclosed_deduction: diff,
    variance_percent: variancePct,
    credit_date: meta?.creditDate ?? null,
    reference_text: meta?.referenceText ?? null,
    mismatch_detected: mismatchDetected,
    working_step: {
      id: 'disbursal_delta',
      label: 'Post-Disbursal Net Cash Difference',
      value: diff,
      formatted_value: formatInr(diff),
      formula_display: 'Promised Net Disbursal − Actual Bank Credit',
      substituted_equation: `${formatInr(safeExpected)} − ${formatInr(safeActual)} = ${formatInr(diff)}`,
      inputs_used: ['expected_net', 'actual_credited'],
      source_box: null,
    },
  };
}

export interface CalculateOptions {
  dailyEarnings?: number;
  lateMissedCount?: number;
  lateMonthsDelayed?: number;
  prepayAtMonth?: number;
}

export function calculateLoanAudit(
  offer: OfferExtraction,
  options: CalculateOptions = {}
): CalculationResult {
  const { sanctioned, upfrontDeductions, netDisbursed } =
    computeNetDisbursed(offer);
  const { cashFlows, periodsPerYear, recurringFeePerPeriod, basePeriodicEmi } =
    buildCashFlowSchedule(offer);

  const paymentCount = cashFlows.length;
  const periodicInstallment =
    paymentCount > 0 ? round2(cashFlows[0]) : round2(basePeriodicEmi);

  const totalRepayment = round2(
    cashFlows.reduce((sum, cf) => sum + cf, 0)
  );
  const recurringFeesTotal = round2(recurringFeePerPeriod * paymentCount);
  const totalFees = round2(upfrontDeductions + recurringFeesTotal);
  const totalExtraCost = round2(Math.max(0, totalRepayment - netDisbursed));
  const totalInterest = round2(
    Math.max(0, totalRepayment - sanctioned - recurringFeesTotal)
  );

  const irr = solveTrueAprBisection(netDisbursed, cashFlows, periodsPerYear);

  let flatVsReducingDeltaApr: number | null = null;
  let flatVsReducingExtraRupees: number | null = null;

  if (offer.stated_rate !== null && offer.stated_rate > 0 && sanctioned > 0) {
    flatVsReducingDeltaApr = round2(irr.nominalAprPct - offer.stated_rate);
    const genuineReducingEmi = computeStandardReducingEmi(
      sanctioned,
      offer.stated_rate,
      paymentCount,
      periodsPerYear
    );
    const genuineReducingTotal = genuineReducingEmi * paymentCount;
    const genuineReducingInterest = Math.max(0, genuineReducingTotal - sanctioned);
    flatVsReducingExtraRupees = round2(
      totalExtraCost - genuineReducingInterest
    );
  }

  const statedAprMismatch =
    offer.stated_apr !== null && offer.stated_apr > 0
      ? round2(Math.abs(irr.nominalAprPct - offer.stated_apr))
      : null;

  const lateSim = simulateLatePayment(
    offer,
    periodicInstallment,
    options.lateMissedCount ?? 1,
    options.lateMonthsDelayed ?? 1
  );

  const prepaySim = simulatePrepayment(
    offer,
    sanctioned,
    cashFlows,
    periodsPerYear,
    options.prepayAtMonth
  );

  const shopUnits = calculateShopOwnerUnits(
    periodicInstallment,
    upfrontDeductions,
    totalExtraCost,
    options.dailyEarnings ?? DEFAULT_DAILY_EARNINGS_INR
  );

  const firstFeeBox = offer.fees.find((f) => f.box)?.box ?? null;

  const workingTrail: WorkingStep[] = [
    {
      id: 'net_disbursed',
      label: 'In-Hand Cash Received (t0)',
      value: netDisbursed,
      formatted_value: formatInr(netDisbursed),
      formula_display: 'Sanctioned Principal − Upfront Deducted Fees & Insurance',
      substituted_equation: `${formatInr(sanctioned)} − ${formatInr(upfrontDeductions)} = ${formatInr(netDisbursed)}`,
      inputs_used: ['amount_sanctioned', 'fees'],
      source_box: offer.field_boxes.amount_received ?? firstFeeBox ?? offer.field_boxes.amount_sanctioned ?? null,
    },
    {
      id: 'total_repayment',
      label: 'Total Repayment Outflow',
      value: totalRepayment,
      formatted_value: formatInr(totalRepayment),
      formula_display: 'Installment Amount × Number of Installments',
      substituted_equation: `${formatInr(periodicInstallment, 2)} × ${paymentCount} = ${formatInr(totalRepayment)}`,
      inputs_used: ['emi_amount', 'tenure_months'],
      source_box: offer.field_boxes.emi_amount ?? offer.field_boxes.tenure_months ?? null,
    },
    {
      id: 'total_extra_cost',
      label: 'Total Extra Cost Above Cash Received',
      value: totalExtraCost,
      formatted_value: formatInr(totalExtraCost),
      formula_display: 'Total Repayment − Net Cash Received',
      substituted_equation: `${formatInr(totalRepayment)} − ${formatInr(netDisbursed)} = ${formatInr(totalExtraCost)}`,
      inputs_used: ['total_repayment', 'net_disbursed'],
      source_box: firstFeeBox ?? offer.field_boxes.emi_amount ?? null,
    },
    {
      id: 'true_apr_nominal',
      label: 'True Reducing APR (RBI KFS Annualized)',
      value: irr.nominalAprPct,
      formatted_value: `${irr.nominalAprPct.toFixed(2)}%`,
      formula_display: 'Bisection IRR r where Σ [CF_k / (1 + r)^k] = Net Cash Received; APR = r × Periods/Year',
      substituted_equation: `r = ${(irr.periodicRate * 100).toFixed(4)}% per period × ${periodsPerYear} = ${irr.nominalAprPct.toFixed(2)}% p.a. (${irr.iterations} bisection steps)`,
      inputs_used: ['net_disbursed', 'emi_amount', 'tenure_months'],
      source_box: offer.field_boxes.stated_rate ?? offer.field_boxes.stated_apr ?? null,
    },
    {
      id: 'late_payment_cost',
      label: `Extra Cost if Late (${lateSim.missed_count} EMI, ${lateSim.months_delayed}m)`,
      value: lateSim.total_penalty_cost,
      formatted_value: formatInr(lateSim.total_penalty_cost),
      formula_display: lateSim.compounds
        ? 'Fixed Bounce Charge + Overdue EMI × ((1 + Monthly Penalty %)^Months − 1)'
        : 'Fixed Bounce Charge + Overdue EMI × Monthly Penalty % × Months',
      substituted_equation: `${lateSim.formula_summary} = ${formatInr(lateSim.total_penalty_cost)}`,
      inputs_used: ['late_fee_terms', 'emi_amount'],
      source_box: offer.late_fee_terms.box ?? null,
    },
    {
      id: 'prepayment_cost',
      label: `Early Closure Penalty at Month ${prepaySim.prepay_at_month}`,
      value: prepaySim.foreclosure_fee,
      formatted_value: formatInr(prepaySim.foreclosure_fee),
      formula_display: 'Remaining Reducing Principal × Foreclosure % + Flat Closure Fee',
      substituted_equation: prepaySim.formula_summary,
      inputs_used: ['prepayment_penalty_terms', 'amount_sanctioned'],
      source_box: offer.prepayment_penalty_terms.box ?? null,
    },
  ];

  return {
    amount_sanctioned: sanctioned,
    upfront_deductions: upfrontDeductions,
    net_disbursed: netDisbursed,
    periodic_installment: periodicInstallment,
    payment_count: paymentCount,
    periods_per_year: periodsPerYear,
    periodic_rate: round4(irr.periodicRate),
    true_apr_nominal: irr.nominalAprPct,
    effective_annual_rate: irr.effectiveAnnualRatePct,
    solver_method: 'bisection',
    solver_iterations: irr.iterations,
    total_repayment: totalRepayment,
    total_interest: totalInterest,
    total_fees: totalFees,
    total_extra_cost: totalExtraCost,
    flat_vs_reducing_delta_apr: flatVsReducingDeltaApr,
    flat_vs_reducing_extra_rupees: flatVsReducingExtraRupees,
    stated_apr_mismatch: statedAprMismatch,
    late_payment_simulation: lateSim,
    prepayment_simulation: prepaySim,
    shop_owner_units: shopUnits,
    working_trail: workingTrail,
  };
}
