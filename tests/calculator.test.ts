import { describe, expect, it } from 'vitest';
import {
  calculateLoanAudit,
  calculateShopOwnerUnits,
  formatInr,
  simulateLatePayment,
  simulatePrepayment,
  solveTrueAprBisection,
  verifyDisbursalDelta,
} from '../src/shared/calculator';
import { buildDemoSampleAudit, DEMO_SAMPLE_DEFINITIONS } from '../src/shared/samplesData';
import { validateOfferExtraction } from '../src/shared/schemas';

function makeBaseOffer(overrides: Record<string, unknown> = {}) {
  return validateOfferExtraction({
    language: 'en-IN',
    lender_name: 'Test Fictional Lender',
    offer_category: 'emi',
    amount_sanctioned: 100000,
    amount_received: 100000,
    tenure_months: 12,
    payment_frequency: 'monthly',
    emi_amount: 100000 / 12 + 1000, // 9333.3333...
    stated_rate: 12,
    rate_type: 'flat',
    stated_apr: null,
    has_kfs: false,
    installments: [],
    fees: [],
    late_fee_terms: {
      raw_text: 'Rs. 400 flat fee',
      fixed_amount: 400,
      percent_per_month: 2,
      compounds: false,
      grace_days: 3,
    },
    prepayment_penalty_terms: {
      raw_text: '4% on remaining principal, 3m lock-in',
      percent_of_outstanding: 4,
      flat_fee: 500,
      lock_in_months: 3,
      allowed: true,
    },
    penalty_clauses: [],
    predatory_clues: [],
    field_boxes: {},
    confidence: 0.98,
    unreadable_fields: [],
    ...overrides,
  });
}

describe('calculator.ts — Deterministic Financial Engine', () => {
  it('formats Indian rupee grouping deterministically', () => {
    expect(formatInr(100000)).toBe('₹1,00,000');
    expect(formatInr(1250000)).toBe('₹12,50,000');
    expect(formatInr(9333.33, 2)).toBe('₹9,333.33');
  });

  it('solves Excel-verified 12% p.a. flat rate trap (~21.46% reducing APR)', () => {
    const offer = makeBaseOffer();
    const result = calculateLoanAudit(offer);

    expect(result.net_disbursed).toBe(100000);
    expect(result.total_repayment).toBe(112000);
    expect(result.total_extra_cost).toBe(12000);
    // Excel IRR(-100000, 9333.3333 x 12) * 12 = 21.457% -> 21.46%
    expect(result.true_apr_nominal).toBeCloseTo(21.46, 2);
    expect(result.solver_method).toBe('bisection');
    expect(result.solver_iterations).toBeGreaterThan(10);
    // Genuine 12% reducing total interest on 1L over 12m is ₹6,618.55; flat overpays by ₹5,381.45
    expect(result.flat_vs_reducing_extra_rupees).toBeCloseTo(5381.45, 1);
  });

  it('captures sharp True APR jump from upfront processing fee + bundled insurance', () => {
    const offer = makeBaseOffer({
      amount_sanctioned: 50000,
      amount_received: null,
      emi_amount: 4750,
      stated_rate: 14,
      rate_type: 'flat',
      fees: [
        {
          id: 'proc',
          label: 'Processing Fee',
          amount: 2500,
          type: 'upfront',
          deducted_upfront: true,
        },
        {
          id: 'ins',
          label: 'Bundled Insurance',
          amount: 1500,
          type: 'insurance',
          deducted_upfront: true,
        },
      ],
    });

    const result = calculateLoanAudit(offer);
    expect(result.upfront_deductions).toBe(4000);
    expect(result.net_disbursed).toBe(46000);
    expect(result.total_repayment).toBe(57000);
    expect(result.total_extra_cost).toBe(11000);
    // Paying 57,000 back on 46,000 received over 12m > 40% APR
    expect(result.true_apr_nominal).toBeGreaterThan(40);
  });

  it('solves weekly (m=52) and biweekly (m=26) micro-loan schedules accurately', () => {
    const weeklyFlows = Array.from({ length: 26 }, () => 2100);
    const weeklyIrr = solveTrueAprBisection(50000, weeklyFlows, 52);
    expect(weeklyIrr.nominalAprPct).toBeGreaterThan(33);
    expect(weeklyIrr.effectiveAnnualRatePct).toBeGreaterThan(
      weeklyIrr.nominalAprPct
    );

    const biweeklyOffer = makeBaseOffer({
      amount_sanctioned: 26000,
      amount_received: 25000,
      tenure_months: 6,
      payment_frequency: 'biweekly',
      emi_amount: 2150,
    });
    const biweeklyAudit = calculateLoanAudit(biweeklyOffer);
    expect(biweeklyAudit.payment_count).toBe(13);
    expect(biweeklyAudit.periods_per_year).toBe(26);
    expect(biweeklyAudit.true_apr_nominal).toBeGreaterThan(25);
  });

  it('distinguishes simple vs compounding monthly late payment penalties across d=1, 3, 6 months', () => {
    const simpleOffer = makeBaseOffer({
      late_fee_terms: {
        raw_text: 'Simple 4%/m',
        fixed_amount: 500,
        percent_per_month: 4,
        compounds: false,
        grace_days: 0,
      },
    });
    const compoundOffer = makeBaseOffer({
      late_fee_terms: {
        raw_text: 'Compounding 4%/m',
        fixed_amount: 500,
        percent_per_month: 4,
        compounds: true,
        grace_days: 0,
      },
    });

    const s1 = simulateLatePayment(simpleOffer, 5000, 1, 1);
    const c1 = simulateLatePayment(compoundOffer, 5000, 1, 1);
    expect(s1.total_penalty_cost).toBeCloseTo(700, 2);
    expect(c1.total_penalty_cost).toBeCloseTo(700, 2);

    const s6 = simulateLatePayment(simpleOffer, 5000, 1, 6);
    const c6 = simulateLatePayment(compoundOffer, 5000, 1, 6);
    // Simple 6m: 500 + 5000 * 0.24 = 1700
    expect(s6.total_penalty_cost).toBeCloseTo(1700, 2);
    // Compounding 6m: 500 + 5000 * (1.04^6 - 1) = 500 + 1326.595 = 1826.60
    expect(c6.total_penalty_cost).toBeCloseTo(1826.6, 1);
    expect(c6.total_penalty_cost).toBeGreaterThan(s6.total_penalty_cost);
  });

  it('models early prepayment lock-in, remaining reducing principal, and foreclosure fee', () => {
    const offer = makeBaseOffer();
    const flows = Array.from({ length: 12 }, () => 9333.33);

    const locked = simulatePrepayment(offer, 100000, flows, 12, 2);
    expect(locked.within_lock_in).toBe(true);
    expect(locked.allowed).toBe(false);

    const midTenure = simulatePrepayment(offer, 100000, flows, 12, 6);
    expect(midTenure.within_lock_in).toBe(false);
    expect(midTenure.allowed).toBe(true);
    expect(midTenure.outstanding_principal).toBeGreaterThan(50000);
    expect(midTenure.foreclosure_fee).toBeGreaterThan(2500);
  });

  it('computes shop-owner daily earnings units and post-disbursal shortfall accurately', () => {
    const units = calculateShopOwnerUnits(4800, 2400, 9600, 800);
    expect(units.emi_in_days).toBe(6);
    expect(units.upfront_fees_in_days).toBe(3);
    expect(units.total_extra_cost_in_days).toBe(12);

    const disbursal = verifyDisbursalDelta(45750, 44250);
    expect(disbursal.mismatch_detected).toBe(true);
    expect(disbursal.undisclosed_deduction).toBe(1500);
    expect(disbursal.working_step.substituted_equation).toContain('₹1,500');
  });

  it('populates complete working_trail and evaluates all 4 synthetic demo samples cleanly', () => {
    for (const def of DEMO_SAMPLE_DEFINITIONS) {
      const audit = buildDemoSampleAudit(def.id);
      expect(audit).not.toBeNull();
      expect(audit!.calculation.working_trail.length).toBeGreaterThanOrEqual(6);
      for (const step of audit!.calculation.working_trail) {
        expect(step.formula_display.length).toBeGreaterThan(5);
        expect(step.substituted_equation.length).toBeGreaterThan(5);
      }
    }

    const fairSample = buildDemoSampleAudit('sample-4-en-fair')!;
    expect(fairSample.overallRisk).toBe('green');
    expect(fairSample.calculation.stated_apr_mismatch).toBeLessThan(0.2);
  });
});
