import { formatInr, round2 } from './calculator';
import rulesConfigJson from './rulesConfig.json';
import type {
  CalculationResult,
  OfferExtraction,
  RiskSeverity,
  RuleFlag,
  RulesThresholdsConfig,
} from './types';

export const DEFAULT_RULES_CONFIG: RulesThresholdsConfig = rulesConfigJson;

const SEVERITY_RANK: Record<RiskSeverity, number> = {
  green: 0,
  yellow: 1,
  red: 2,
};

export function evaluateOfferRules(
  offer: OfferExtraction,
  calculation: CalculationResult,
  config: RulesThresholdsConfig = DEFAULT_RULES_CONFIG
): {
  flags: RuleFlag[];
  overallRisk: RiskSeverity;
} {
  const flags: RuleFlag[] = [];
  const sanctioned = calculation.amount_sanctioned;

  // 1. Upfront deductions & bundled insurance check
  if (sanctioned > 0 && calculation.upfront_deductions > 0) {
    const upfrontPct = round2(
      (calculation.upfront_deductions / sanctioned) * 100
    );
    const feeBox =
      offer.fees.find((f) => f.deducted_upfront && f.box)?.box ??
      offer.field_boxes.amount_received ??
      null;

    if (upfrontPct > config.upfrontFeeRedPct) {
      flags.push({
        id: 'UPFRONT_FEE_HIGH',
        severity: 'red',
        title_key: 'flag.upfront_fee_high.red',
        reason: `Upfront deductions of ${formatInr(calculation.upfront_deductions)} (${upfrontPct.toFixed(1)}% of loan) sharply reduce cash received to ${formatInr(calculation.net_disbursed)}.`,
        metric_value: `${upfrontPct.toFixed(1)}% (${formatInr(calculation.upfront_deductions)})`,
        source_box: feeBox,
      });
    } else if (upfrontPct > config.upfrontFeeYellowPct) {
      flags.push({
        id: 'UPFRONT_FEE_HIGH',
        severity: 'yellow',
        title_key: 'flag.upfront_fee_high.yellow',
        reason: `Upfront fees of ${formatInr(calculation.upfront_deductions)} (${upfrontPct.toFixed(1)}% of loan) are deducted before disbursal.`,
        metric_value: `${upfrontPct.toFixed(1)}% (${formatInr(calculation.upfront_deductions)})`,
        source_box: feeBox,
      });
    }
  }

  // 2. Flat-rate trap check
  if (
    offer.rate_type === 'flat' &&
    offer.stated_rate !== null &&
    calculation.flat_vs_reducing_delta_apr !== null &&
    calculation.flat_vs_reducing_delta_apr >= config.flatRateTrapMinDeltaPct
  ) {
    flags.push({
      id: 'FLAT_RATE_TRAP',
      severity: 'red',
      title_key: 'flag.flat_rate_trap',
      reason: `Advertised ${offer.stated_rate.toFixed(2)}% flat rate charges interest on the full initial principal every month — true reducing APR is ${calculation.true_apr_nominal.toFixed(2)}%.`,
      metric_value: `${offer.stated_rate.toFixed(2)}% flat → ${calculation.true_apr_nominal.toFixed(2)}% APR`,
      source_box: offer.field_boxes.stated_rate ?? null,
    });
  }

  // 3. Stated APR mismatch check (strictly worded "APR mismatch", never "illegal")
  if (
    offer.stated_apr !== null &&
    calculation.stated_apr_mismatch !== null &&
    calculation.stated_apr_mismatch > config.aprMismatchThresholdPct
  ) {
    flags.push({
      id: 'APR_MISMATCH',
      severity: 'red',
      title_key: 'flag.apr_mismatch',
      reason: `APR mismatch warning sign: stated APR on paper (${offer.stated_apr.toFixed(2)}%) differs from recomputed true APR (${calculation.true_apr_nominal.toFixed(2)}%) by ${calculation.stated_apr_mismatch.toFixed(2)} percentage points.`,
      metric_value: `${calculation.stated_apr_mismatch.toFixed(2)}% mismatch`,
      source_box:
        offer.field_boxes.stated_apr ?? offer.field_boxes.stated_rate ?? null,
    });
  }

  // 4. Prepayment / Foreclosure penalty check
  const prepay = offer.prepayment_penalty_terms;
  const hasPrepayPenalty =
    prepay.allowed === false ||
    (prepay.percent_of_outstanding ?? 0) > 0 ||
    (prepay.flat_fee ?? 0) > 0 ||
    (prepay.lock_in_months ?? 0) > 0;

  if (hasPrepayPenalty) {
    const parts: string[] = [];
    if ((prepay.lock_in_months ?? 0) > 0) {
      parts.push(`${prepay.lock_in_months}-month lock-in`);
    }
    if ((prepay.percent_of_outstanding ?? 0) > 0) {
      parts.push(`${prepay.percent_of_outstanding}% foreclosure charge`);
    }
    if ((prepay.flat_fee ?? 0) > 0) {
      parts.push(`${formatInr(prepay.flat_fee ?? 0)} closure fee`);
    }
    if (prepay.allowed === false) {
      parts.push('early closure restricted');
    }

    flags.push({
      id: 'PREPAYMENT_PENALTY',
      severity: 'red',
      title_key: 'flag.prepayment_penalty',
      reason: `Early repayment carries warning signs (${parts.join(', ')}), costing ${formatInr(calculation.prepayment_simulation.foreclosure_fee)} if closed at month ${calculation.prepayment_simulation.prepay_at_month}.`,
      metric_value: formatInr(calculation.prepayment_simulation.foreclosure_fee),
      source_box: prepay.box ?? null,
    });
  }

  // 5. Compounding or steep fixed late fee check
  const late = offer.late_fee_terms;
  if (late.compounds) {
    flags.push({
      id: 'COMPOUNDING_LATE_FEE',
      severity: 'red',
      title_key: 'flag.compounding_late_fee',
      reason: `Late penalty compounds over time (${late.percent_per_month ?? 0}% per month${late.fixed_amount ? ` + ${formatInr(late.fixed_amount)}` : ''}), causing missed-EMI debt to snowball.`,
      metric_value: `${formatInr(calculation.late_payment_simulation.total_penalty_cost)} on 1 miss`,
      source_box: late.box ?? null,
    });
  } else if ((late.fixed_amount ?? 0) > config.highFixedLateFeeInr) {
    flags.push({
      id: 'HIGH_FIXED_LATE_FEE',
      severity: 'yellow',
      title_key: 'flag.high_fixed_late_fee',
      reason: `Late fee of ${formatInr(late.fixed_amount ?? 0)} per missed installment adds up quickly if cash flow is delayed.`,
      metric_value: formatInr(late.fixed_amount ?? 0),
      source_box: late.box ?? null,
    });
  }

  // 6. Missing KFS / APR disclosure
  if (!offer.has_kfs && offer.stated_apr === null) {
    flags.push({
      id: 'MISSING_KFS_APR',
      severity: 'yellow',
      title_key: 'flag.missing_kfs_apr',
      reason:
        'Offer does not display an all-inclusive Key Fact Statement (KFS) or Annual Percentage Rate (APR). Ask for a written KFS before signing.',
      metric_value: 'APR omitted',
      source_box: offer.field_boxes.stated_rate ?? null,
    });
  }

  // 7. Predatory digital lending signals (1930 helpline trigger)
  if (offer.predatory_clues.length > 0) {
    flags.push({
      id: 'PREDATORY_APP_SIGNALS',
      severity: 'red',
      title_key: 'flag.predatory_app_signals',
      reason: `Severe warning sign detected on offer (${offer.predatory_clues.map((c) => c.text).join('; ')}). Verify the lender on the RBI directory and call 1930 helpline if pressured.`,
      metric_value: `${offer.predatory_clues.length} warning signal(s)`,
      source_box: offer.predatory_clues[0]?.box ?? null,
      show_helpline_1930: true,
    });
  }

  // 8. Unreadable or low-confidence critical fields
  const missingCritical =
    !offer.amount_sanctioned ||
    !offer.tenure_months ||
    (!offer.emi_amount && offer.installments.length === 0 && !offer.stated_rate);

  if (
    missingCritical ||
    offer.unreadable_fields.length > 0 ||
    offer.confidence < config.lowConfidenceThreshold
  ) {
    flags.push({
      id: 'UNREADABLE_KEY_FIELDS',
      severity: 'yellow',
      title_key: 'flag.unreadable_fields',
      reason:
        offer.unreadable_fields.length > 0
          ? `Some fields were unclear (${offer.unreadable_fields.join(', ')}). Please verify values below or retake a clearer photo.`
          : 'Reading confidence is low on parts of the document. Please verify extracted figures or retake a clearer photo in bright light.',
      metric_value: `${Math.round(offer.confidence * 100)}% confidence`,
      source_box: null,
    });
  }

  let overallRisk: RiskSeverity = 'green';
  for (const flag of flags) {
    if (SEVERITY_RANK[flag.severity] > SEVERITY_RANK[overallRisk]) {
      overallRisk = flag.severity;
    }
  }

  return { flags, overallRisk };
}
