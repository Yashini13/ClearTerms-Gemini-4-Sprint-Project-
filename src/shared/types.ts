export type SupportedLocale = 'en-IN' | 'hi-IN' | 'mr-IN';

export type OfferCategory =
  | 'bnpl'
  | 'micro_loan'
  | 'emi'
  | 'instant_app'
  | 'other';

export type RiskSeverity = 'red' | 'yellow' | 'green';

export type PaymentFrequency = 'monthly' | 'biweekly' | 'weekly';

export type RateType = 'flat' | 'reducing' | 'unknown';

/**
 * Normalized bounding box [ymin, xmin, ymax, xmax] on a 0..1000 grid.
 */
export type BoundingBox = [number, number, number, number];

export interface ExtractedFieldWithBox<T> {
  value: T;
  box?: BoundingBox | null;
}

export interface FeeItem {
  id: string;
  label: string;
  amount: number | null;
  percent_of_principal: number | null;
  type: 'upfront' | 'recurring' | 'insurance' | 'penalty';
  deducted_upfront: boolean;
  box?: BoundingBox | null;
}

export interface InstallmentItem {
  index: number;
  due_date?: string | null;
  amount: number;
}

export interface LateFeeTerms {
  raw_text: string | null;
  fixed_amount: number | null;
  percent_per_month: number | null;
  compounds: boolean;
  grace_days: number | null;
  box?: BoundingBox | null;
}

export interface PrepaymentPenaltyTerms {
  raw_text: string | null;
  percent_of_outstanding: number | null;
  flat_fee: number | null;
  lock_in_months: number | null;
  allowed: boolean;
  box?: BoundingBox | null;
}

export interface PenaltyClause {
  text: string;
  box?: BoundingBox | null;
}

export interface PredatoryClue {
  signal_type:
    | 'permissions_access'
    | 'upfront_transfer_demand'
    | 'personal_upi_repayment'
    | 'coercive_clause';
  text: string;
  box?: BoundingBox | null;
}

export interface OfferFieldBoxes {
  amount_sanctioned?: BoundingBox | null;
  amount_received?: BoundingBox | null;
  tenure_months?: BoundingBox | null;
  emi_amount?: BoundingBox | null;
  stated_rate?: BoundingBox | null;
  stated_apr?: BoundingBox | null;
}

export interface OfferExtraction {
  language: SupportedLocale | 'other';
  lender_name: string | null;
  offer_category: OfferCategory;
  amount_sanctioned: number | null;
  amount_received: number | null;
  tenure_months: number | null;
  payment_frequency: PaymentFrequency;
  emi_amount: number | null;
  stated_rate: number | null;
  rate_type: RateType;
  stated_apr: number | null;
  has_kfs: boolean;
  installments: InstallmentItem[];
  fees: FeeItem[];
  late_fee_terms: LateFeeTerms;
  prepayment_penalty_terms: PrepaymentPenaltyTerms;
  penalty_clauses: PenaltyClause[];
  predatory_clues: PredatoryClue[];
  field_boxes: OfferFieldBoxes;
  confidence: number;
  unreadable_fields: string[];
}

export interface WorkingStep {
  id: string;
  label: string;
  value: number;
  formatted_value: string;
  formula_display: string;
  substituted_equation: string;
  inputs_used: string[];
  source_box?: BoundingBox | null;
}

export interface LateSimulationResult {
  missed_count: number;
  months_delayed: number;
  base_installment: number;
  fixed_fee_total: number;
  interest_penalty_total: number;
  total_penalty_cost: number;
  total_amount_due_for_missed: number;
  compounds: boolean;
  formula_summary: string;
}

export interface PrepaymentSimulationResult {
  prepay_at_month: number;
  within_lock_in: boolean;
  lock_in_months: number;
  allowed: boolean;
  outstanding_principal: number;
  foreclosure_fee: number;
  total_payoff_amount: number;
  remaining_scheduled_payments: number;
  gross_interest_saved: number;
  net_savings_after_penalty: number;
  formula_summary: string;
}

export interface ShopOwnerUnitsResult {
  daily_earnings: number;
  emi_in_days: number;
  upfront_fees_in_days: number;
  total_extra_cost_in_days: number;
}

export interface CalculationResult {
  amount_sanctioned: number;
  upfront_deductions: number;
  net_disbursed: number;
  periodic_installment: number;
  payment_count: number;
  periods_per_year: number;
  periodic_rate: number;
  true_apr_nominal: number;
  effective_annual_rate: number;
  solver_method: 'bisection';
  solver_iterations: number;
  total_repayment: number;
  total_interest: number;
  total_fees: number;
  total_extra_cost: number;
  flat_vs_reducing_delta_apr: number | null;
  flat_vs_reducing_extra_rupees: number | null;
  stated_apr_mismatch: number | null;
  late_payment_simulation: LateSimulationResult;
  prepayment_simulation: PrepaymentSimulationResult;
  shop_owner_units?: ShopOwnerUnitsResult;
  working_trail: WorkingStep[];
}

export interface RulesThresholdsConfig {
  upfrontFeeYellowPct: number;
  upfrontFeeRedPct: number;
  flatRateTrapMinDeltaPct: number;
  aprMismatchThresholdPct: number;
  highFixedLateFeeInr: number;
  lowConfidenceThreshold: number;
  numericGuardRupeeTolerance: number;
  numericGuardAprTolerancePct: number;
}

export interface RuleFlag {
  id: string;
  severity: RiskSeverity;
  title_key: string;
  reason: string;
  metric_value?: string;
  source_box?: BoundingBox | null;
  show_helpline_1930?: boolean;
}

export interface DecisionGateValue {
  answer: boolean;
  confidence: number;
}

export interface DecisionSummary {
  gates: {
    requests_sensitive_permissions: DecisionGateValue;
    demands_upfront_fee: DecisionGateValue;
    repayment_to_personal_account: DecisionGateValue;
    missing_kfs_or_apr: DecisionGateValue;
    flat_rate_language_present: DecisionGateValue;
  };
  offer_category_choice: {
    value: OfferCategory;
    confidence: number;
  };
  clarity_score: {
    score: number; // 1 (opaque/risky) .. 4 (transparent KFS)
    label: string;
    confidence: number;
  };
  degraded: boolean;
  status_note?: string;
}

export interface VerdictPayload {
  locale: SupportedLocale;
  verdict_text: string;
  ask_lender_questions: string[];
}

export interface NumericGuardReport {
  verified: boolean;
  math_verified_badge: boolean;
  flagged_tokens: string[];
  used_deterministic_fallback: boolean;
  sanitized_verdict: string;
  sanitized_questions: string[];
}

export interface DisbursalProofExtraction {
  credited_amount: number | null;
  credit_date: string | null;
  sender_or_bank: string | null;
  reference_id: string | null;
  visible_deduction_notes: string[];
  confidence: number;
}

export interface DisbursalCheckResult {
  expected_net: number;
  actual_credited: number;
  undisclosed_deduction: number;
  variance_percent: number;
  credit_date?: string | null;
  reference_text?: string | null;
  mismatch_detected: boolean;
  working_step: WorkingStep;
}

export interface CounterPromiseReceiptPayload {
  v: 1;
  offerHash: string;
  lenderName: string;
  sanctioned: number;
  promisedNetDisbursal: number;
  trueApr: number;
  emi: number;
  tenureMonths: number;
  riskLevel: RiskSeverity;
  ts: number;
}

export interface AuditScanResponse {
  offerHash: string;
  sampleId?: string;
  extraction: OfferExtraction;
  calculation: CalculationResult;
  flags: RuleFlag[];
  overallRisk: RiskSeverity;
  decisionSummary: DecisionSummary;
  verdict: VerdictPayload;
  numericGuard: NumericGuardReport;
  cached: boolean;
}

export interface SavedScanRecord {
  id: string;
  createdAt: number;
  offerHash: string;
  sampleId?: string;
  language: SupportedLocale;
  lenderName: string | null;
  offerCategory: OfferCategory;
  statedRate: number | null;
  rateType: RateType;
  trueApr: number;
  amountSanctioned: number;
  netReceived: number;
  totalRepayment: number;
  extraCost: number;
  overallRisk: RiskSeverity;
  extraction: OfferExtraction;
  calculation: CalculationResult;
  flags: RuleFlag[];
  decisionSummary: DecisionSummary;
  verdictText: string;
  lenderQuestions: string[];
  mathVerified: boolean;
  checks?: DisbursalCheckResult[];
}
