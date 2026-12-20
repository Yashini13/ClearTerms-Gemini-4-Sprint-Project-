import { describe, expect, it } from 'vitest';
import { calculateLoanAudit } from '../src/shared/calculator';
import { evaluateOfferRules } from '../src/shared/rulesEngine';
import { validateOfferExtraction } from '../src/shared/schemas';

function buildOffer(overrides: Record<string, unknown> = {}) {
  return validateOfferExtraction({
    language: 'en-IN',
    lender_name: 'Sample Co-op',
    offer_category: 'micro_loan',
    amount_sanctioned: 100000,
    amount_received: null,
    tenure_months: 12,
    payment_frequency: 'monthly',
    emi_amount: 8885, // ~12% reducing
    stated_rate: 12,
    rate_type: 'reducing',
    stated_apr: 12.01,
    has_kfs: true,
    installments: [],
    fees: [],
    late_fee_terms: {
      fixed_amount: 200,
      percent_per_month: 0,
      compounds: false,
      grace_days: 5,
    },
    prepayment_penalty_terms: {
      percent_of_outstanding: 0,
      flat_fee: 0,
      lock_in_months: 0,
      allowed: true,
    },
    penalty_clauses: [],
    predatory_clues: [],
    field_boxes: {},
    confidence: 0.96,
    unreadable_fields: [],
    ...overrides,
  });
}

describe('rulesEngine.ts — Deterministic Policy & Risk Thresholds', () => {
  it(' enforces upfront fee boundaries (<=3% Green, 3.01-6% Yellow, >6% Red)', () => {
    const lowFeeOffer = buildOffer({
      stated_apr: null,
      has_kfs: true,
      fees: [
        {
          id: 'f1',
          label: 'Fee',
          amount: 2500, // 2.5%
          type: 'upfront',
          deducted_upfront: true,
        },
      ],
    });
    const lowRes = evaluateOfferRules(
      lowFeeOffer,
      calculateLoanAudit(lowFeeOffer)
    );
    expect(lowRes.flags.find((f) => f.id === 'UPFRONT_FEE_HIGH')).toBeUndefined();
    expect(lowRes.overallRisk).toBe('green');

    const medFeeOffer = buildOffer({
      stated_apr: null,
      has_kfs: true,
      fees: [
        {
          id: 'f1',
          label: 'Fee',
          amount: 4500, // 4.5% -> Yellow
          type: 'upfront',
          deducted_upfront: true,
        },
      ],
    });
    const medRes = evaluateOfferRules(
      medFeeOffer,
      calculateLoanAudit(medFeeOffer)
    );
    expect(medRes.flags.find((f) => f.id === 'UPFRONT_FEE_HIGH')?.severity).toBe(
      'yellow'
    );
    expect(medRes.overallRisk).toBe('yellow');

    const highFeeOffer = buildOffer({
      stated_apr: null,
      has_kfs: true,
      fees: [
        {
          id: 'f1',
          label: 'Fee',
          amount: 7500, // 7.5% -> Red
          type: 'upfront',
          deducted_upfront: true,
        },
      ],
    });
    const highRes = evaluateOfferRules(
      highFeeOffer,
      calculateLoanAudit(highFeeOffer)
    );
    expect(highRes.flags.find((f) => f.id === 'UPFRONT_FEE_HIGH')?.severity).toBe(
      'red'
    );
    expect(highRes.overallRisk).toBe('red');
  });

  it('flags APR mismatch as "mismatch" and NEVER uses "illegal" or "scam"', () => {
    const mismatchOffer = buildOffer({
      stated_apr: 10.5, // True APR is ~12.01% -> >0.5% delta
    });
    const res = evaluateOfferRules(
      mismatchOffer,
      calculateLoanAudit(mismatchOffer)
    );
    const aprFlag = res.flags.find((f) => f.id === 'APR_MISMATCH');
    expect(aprFlag).toBeDefined();
    expect(aprFlag?.severity).toBe('red');
    expect(aprFlag?.reason.toLowerCase()).toContain('mismatch');
    expect(aprFlag?.reason.toLowerCase()).not.toContain('illegal');
    expect(aprFlag?.reason.toLowerCase()).not.toContain('scam');
  });

  it('triggers Red + show_helpline_1930 on predatory digital lending clues', () => {
    const predOffer = buildOffer({
      predatory_clues: [
        {
          signal_type: 'personal_upi_repayment',
          text: 'Repay EMI directly to agent personal UPI ID',
        },
      ],
    });
    const res = evaluateOfferRules(predOffer, calculateLoanAudit(predOffer));
    const predFlag = res.flags.find((f) => f.id === 'PREDATORY_APP_SIGNALS');
    expect(predFlag?.severity).toBe('red');
    expect(predFlag?.show_helpline_1930).toBe(true);
    expect(res.overallRisk).toBe('red');
  });

  it('flags low OCR confidence or unreadable fields as Yellow with retake prompt', () => {
    const blurryOffer = buildOffer({
      confidence: 0.51,
      unreadable_fields: ['emi_amount'],
    });
    const res = evaluateOfferRules(
      blurryOffer,
      calculateLoanAudit(blurryOffer)
    );
    const flag = res.flags.find((f) => f.id === 'UNREADABLE_KEY_FIELDS');
    expect(flag?.severity).toBe('yellow');
    expect(flag?.reason.toLowerCase()).toContain('retake');
  });
});
