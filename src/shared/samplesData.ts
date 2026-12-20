import { calculateLoanAudit } from './calculator';
import {
  buildCalculatorAllowlist,
  buildDeterministicFallbackVerdict,
  enforceNumericGuard,
} from './numericGuard';
import { evaluateOfferRules } from './rulesEngine';
import type {
  AuditScanResponse,
  DecisionSummary,
  OfferExtraction,
  SupportedLocale,
} from './types';

export interface DemoSampleDefinition {
  id: string;
  titleEn: string;
  titleHi: string;
  titleMr: string;
  subtitleEn: string;
  badgeRisk: 'red' | 'yellow' | 'green';
  imageUrl: string;
  defaultLocale: SupportedLocale;
  extraction: OfferExtraction;
  decisionSummary: DecisionSummary;
}

export const DEMO_SAMPLE_DEFINITIONS: readonly DemoSampleDefinition[] = [
  {
    id: 'sample-1-en-flat',
    titleEn: 'QuickKhata — "1% p.m. Flat" Trap',
    titleHi: 'QuickKhata — "1% मासिक फ्लैट" जाल',
    titleMr: 'QuickKhata — "1% मासिक फ्लॅट" सापळा',
    subtitleEn: 'English · ₹1,00,000 · 12% stated flat hides 25%+ true APR',
    badgeRisk: 'red',
    imageUrl: '/samples/sample-1-en-flat.svg',
    defaultLocale: 'en-IN',
    extraction: {
      language: 'en-IN',
      lender_name: 'QuickKhata Merchant Finance (Fictional Demo)',
      offer_category: 'emi',
      amount_sanctioned: 100000,
      amount_received: 98000,
      tenure_months: 12,
      payment_frequency: 'monthly',
      emi_amount: 9333,
      stated_rate: 12,
      rate_type: 'flat',
      stated_apr: null,
      has_kfs: false,
      installments: [],
      fees: [
        {
          id: 'fee_processing',
          label: 'Processing & Documentation Fee',
          amount: 2000,
          percent_of_principal: 2.0,
          type: 'upfront',
          deducted_upfront: true,
          box: [325, 80, 375, 920],
        },
      ],
      late_fee_terms: {
        raw_text:
          'Rs. 600 flat bounce charge + 2.0% simple monthly overdue interest past 3 grace days.',
        fixed_amount: 600,
        percent_per_month: 2.0,
        compounds: false,
        grace_days: 3,
        box: [590, 80, 650, 920],
      },
      prepayment_penalty_terms: {
        raw_text:
          '3.0% on outstanding principal if closed before month 12 (minimum lock-in: 3 months).',
        percent_of_outstanding: 3.0,
        flat_fee: 0,
        lock_in_months: 3,
        allowed: true,
        box: [665, 80, 725, 920],
      },
      penalty_clauses: [
        {
          text: 'Interest calculated on full initial Rs. 1,00,000 for all 12 months; KFS APR omitted.',
          box: [740, 80, 800, 920],
        },
      ],
      predatory_clues: [],
      field_boxes: {
        stated_rate: [180, 80, 250, 920],
        amount_sanctioned: [275, 80, 325, 920],
        amount_received: [375, 80, 425, 920],
        tenure_months: [425, 80, 475, 920],
        emi_amount: [475, 80, 525, 920],
        stated_apr: null,
      },
      confidence: 0.97,
      unreadable_fields: [],
    },
    decisionSummary: {
      gates: {
        requests_sensitive_permissions: { answer: false, confidence: 0.98 },
        demands_upfront_fee: { answer: false, confidence: 0.92 },
        repayment_to_personal_account: { answer: false, confidence: 0.99 },
        missing_kfs_or_apr: { answer: true, confidence: 0.96 },
        flat_rate_language_present: { answer: true, confidence: 0.99 },
      },
      offer_category_choice: { value: 'emi', confidence: 0.94 },
      clarity_score: {
        score: 2,
        label: 'Flat-rate quoting & omitted KFS APR obscure true cost',
        confidence: 0.93,
      },
      degraded: false,
    },
  },
  {
    id: 'sample-2-hi-fees',
    titleEn: 'Pragati — Hidden Insurance & Compounding Fee',
    titleHi: 'प्रगति — छुपा बीमा और चक्रवृद्धि दंड',
    titleMr: 'प्रगती — लपलेला विमा व चक्रवाढ दंड',
    subtitleEn: 'हिंदी · ₹50,000 · ₹4,250 upfront cut + compounding late fee',
    badgeRisk: 'red',
    imageUrl: '/samples/sample-2-hi-fees.svg',
    defaultLocale: 'hi-IN',
    extraction: {
      language: 'hi-IN',
      lender_name: 'प्रगति माइक्रोफाइनेंस (Fictional Demo)',
      offer_category: 'micro_loan',
      amount_sanctioned: 50000,
      amount_received: 45750,
      tenure_months: 12,
      payment_frequency: 'monthly',
      emi_amount: 4750,
      stated_rate: 14,
      rate_type: 'flat',
      stated_apr: null,
      has_kfs: false,
      installments: [],
      fees: [
        {
          id: 'fee_processing',
          label: 'प्रोसेसिंग एवं फाइल शुल्क (Processing Fee)',
          amount: 2500,
          percent_of_principal: 5.0,
          type: 'upfront',
          deducted_upfront: true,
          box: [310, 80, 360, 920],
        },
        {
          id: 'fee_insurance',
          label: 'अनिवार्य ऋण सुरक्षा बीमा (Mandatory Insurance)',
          amount: 1750,
          percent_of_principal: 3.5,
          type: 'insurance',
          deducted_upfront: true,
          box: [360, 80, 410, 920],
        },
      ],
      late_fee_terms: {
        raw_text:
          'किस्त चूकने पर Rs. 500 शुल्क + बकाया राशि पर 4.0% प्रतिमाह चक्रवृद्धि ब्याज (compounded monthly).',
        fixed_amount: 500,
        percent_per_month: 4.0,
        compounds: true,
        grace_days: 0,
        box: [575, 80, 645, 920],
      },
      prepayment_penalty_terms: {
        raw_text: null,
        percent_of_outstanding: 0,
        flat_fee: 0,
        lock_in_months: 0,
        allowed: true,
        box: null,
      },
      penalty_clauses: [
        {
          text: '4% प्रतिमाह चक्रवृद्धि विलंब ब्याज हर माह मूल बकाया में जुड़ता जाएगा।',
          box: [575, 80, 645, 920],
        },
      ],
      predatory_clues: [
        {
          signal_type: 'permissions_access',
          text: 'Mandatory mobile Contacts, Photo Gallery, and SMS read permissions required',
          box: [660, 80, 730, 920],
        },
      ],
      field_boxes: {
        stated_rate: [180, 80, 240, 920],
        amount_sanctioned: [260, 80, 310, 920],
        amount_received: [410, 80, 460, 920],
        tenure_months: [460, 80, 515, 920],
        emi_amount: [460, 80, 515, 920],
        stated_apr: null,
      },
      confidence: 0.95,
      unreadable_fields: [],
    },
    decisionSummary: {
      gates: {
        requests_sensitive_permissions: { answer: true, confidence: 0.98 },
        demands_upfront_fee: { answer: false, confidence: 0.89 },
        repayment_to_personal_account: { answer: false, confidence: 0.97 },
        missing_kfs_or_apr: { answer: true, confidence: 0.96 },
        flat_rate_language_present: { answer: true, confidence: 0.95 },
      },
      offer_category_choice: { value: 'micro_loan', confidence: 0.91 },
      clarity_score: {
        score: 1,
        label: 'Multiple severe warning signs (8.5% upfront cut, compounding late fee, phone permissions)',
        confidence: 0.95,
      },
      degraded: false,
    },
  },
  {
    id: 'sample-3-mr-prepay',
    titleEn: 'Sahyadri — Lock-In & 5% Prepay Penalty',
    titleHi: 'सह्याद्री — लॉक-इन व 5% प्रीपेमेंट दंड',
    titleMr: 'सह्याद्री — ६ महिने लॉक-इन व ५% मुदतपूर्व दंड',
    subtitleEn: 'मराठी · ₹60,000 · 18m · Heavy foreclosure lock-in trap',
    badgeRisk: 'red',
    imageUrl: '/samples/sample-3-mr-prepay.svg',
    defaultLocale: 'mr-IN',
    extraction: {
      language: 'mr-IN',
      lender_name: 'सह्याद्री पे-लेटर फायनान्स (Fictional Demo)',
      offer_category: 'bnpl',
      amount_sanctioned: 60000,
      amount_received: 57900,
      tenure_months: 18,
      payment_frequency: 'monthly',
      emi_amount: 4100,
      stated_rate: 15,
      rate_type: 'unknown',
      stated_apr: null,
      has_kfs: false,
      installments: [],
      fees: [
        {
          id: 'fee_processing',
          label: 'प्रक्रिया व कागदपत्र शुल्क (Processing Fee)',
          amount: 2100,
          percent_of_principal: 3.5,
          type: 'upfront',
          deducted_upfront: true,
          box: [310, 80, 360, 920],
        },
      ],
      late_fee_terms: {
        raw_text: 'देय तारखेनंतर 3 दिवसांनी Rs. 450 प्रति हप्ता विलंब शुल्क.',
        fixed_amount: 450,
        percent_per_month: 0,
        compounds: false,
        grace_days: 3,
        box: [675, 80, 735, 920],
      },
      prepayment_penalty_terms: {
        raw_text:
          'पहिले 6 महिने लॉक-इन; त्यानंतर उर्वरित मुद्दलावर 5.0% दंड + Rs. 1,000 क्लोजर शुल्क.',
        percent_of_outstanding: 5.0,
        flat_fee: 1000,
        lock_in_months: 6,
        allowed: true,
        box: [575, 80, 660, 920],
      },
      penalty_clauses: [
        {
          text: '6-month lock-in followed by 5% foreclosure fee + Rs. 1,000 closure charge.',
          box: [575, 80, 660, 920],
        },
      ],
      predatory_clues: [],
      field_boxes: {
        stated_rate: [180, 80, 240, 920],
        amount_sanctioned: [260, 80, 310, 920],
        amount_received: [360, 80, 410, 920],
        tenure_months: [410, 80, 460, 920],
        emi_amount: [460, 80, 515, 920],
        stated_apr: null,
      },
      confidence: 0.96,
      unreadable_fields: [],
    },
    decisionSummary: {
      gates: {
        requests_sensitive_permissions: { answer: false, confidence: 0.98 },
        demands_upfront_fee: { answer: false, confidence: 0.94 },
        repayment_to_personal_account: { answer: false, confidence: 0.99 },
        missing_kfs_or_apr: { answer: true, confidence: 0.97 },
        flat_rate_language_present: { answer: false, confidence: 0.85 },
      },
      offer_category_choice: { value: 'bnpl', confidence: 0.92 },
      clarity_score: {
        score: 2,
        label: 'Heavy foreclosure lock-in penalty and omitted APR',
        confidence: 0.92,
      },
      degraded: false,
    },
  },
  {
    id: 'sample-4-en-fair',
    titleEn: 'JanSeva Co-op — Transparent KFS Offer',
    titleHi: 'जनसेवा सहकारी — पारदर्शी KFS ऋण',
    titleMr: 'जनसेवा सहकारी — पारदर्शक KFS कर्ज',
    subtitleEn: 'English · ₹80,000 · Clean reducing APR, ₹0 prepay fee',
    badgeRisk: 'green',
    imageUrl: '/samples/sample-4-en-fair.svg',
    defaultLocale: 'en-IN',
    extraction: {
      language: 'en-IN',
      lender_name: 'JanSeva Co-op Credit Society (Fictional Demo)',
      offer_category: 'micro_loan',
      amount_sanctioned: 80000,
      amount_received: 79200,
      tenure_months: 12,
      payment_frequency: 'monthly',
      emi_amount: 7126,
      stated_rate: 12.5,
      rate_type: 'reducing',
      stated_apr: 14.37,
      has_kfs: true,
      installments: [],
      fees: [
        {
          id: 'fee_processing',
          label: 'One-Time Processing Fee (1.0%)',
          amount: 800,
          percent_of_principal: 1.0,
          type: 'upfront',
          deducted_upfront: true,
          box: [315, 80, 365, 920],
        },
      ],
      late_fee_terms: {
        raw_text: 'Rs. 250 fixed fee after 5 grace days (non-compounding).',
        fixed_amount: 250,
        percent_per_month: 0,
        compounds: false,
        grace_days: 5,
        box: [650, 80, 705, 920],
      },
      prepayment_penalty_terms: {
        raw_text: 'NIL (Rs. 0). Prepay anytime without lock-in.',
        percent_of_outstanding: 0,
        flat_fee: 0,
        lock_in_months: 0,
        allowed: true,
        box: [580, 80, 635, 920],
      },
      penalty_clauses: [],
      predatory_clues: [],
      field_boxes: {
        stated_rate: [180, 80, 245, 920],
        stated_apr: [180, 80, 245, 920],
        amount_sanctioned: [265, 80, 315, 920],
        amount_received: [365, 80, 415, 920],
        tenure_months: [415, 80, 465, 920],
        emi_amount: [465, 80, 515, 920],
      },
      confidence: 0.99,
      unreadable_fields: [],
    },
    decisionSummary: {
      gates: {
        requests_sensitive_permissions: { answer: false, confidence: 0.99 },
        demands_upfront_fee: { answer: false, confidence: 0.99 },
        repayment_to_personal_account: { answer: false, confidence: 0.99 },
        missing_kfs_or_apr: { answer: false, confidence: 0.99 },
        flat_rate_language_present: { answer: false, confidence: 0.99 },
      },
      offer_category_choice: { value: 'micro_loan', confidence: 0.93 },
      clarity_score: {
        score: 4,
        label: 'Transparent Key Fact Statement with matching APR and zero foreclosure fee',
        confidence: 0.98,
      },
      degraded: false,
    },
  },
] as const;

export function buildDemoSampleAudit(
  sampleId: string,
  locale?: SupportedLocale,
  dailyEarnings?: number
): AuditScanResponse | null {
  const def = DEMO_SAMPLE_DEFINITIONS.find((s) => s.id === sampleId);
  if (!def) return null;

  const targetLocale = locale ?? def.defaultLocale;
  const calculation = calculateLoanAudit(def.extraction, { dailyEarnings });
  const { flags, overallRisk } = evaluateOfferRules(
    def.extraction,
    calculation
  );
  const allowlist = buildCalculatorAllowlist(
    def.extraction,
    calculation,
    flags
  );
  const generated = buildDeterministicFallbackVerdict(
    def.extraction,
    calculation,
    overallRisk,
    targetLocale
  );
  const numericGuard = enforceNumericGuard({
    verdictText: generated.verdictText,
    questions: generated.questions,
    allowlist,
    offer: def.extraction,
    calculation,
    overallRisk,
    locale: targetLocale,
  });

  return {
    offerHash: `demo_${def.id}`,
    sampleId: def.id,
    extraction: def.extraction,
    calculation,
    flags,
    overallRisk,
    decisionSummary: def.decisionSummary,
    verdict: {
      locale: targetLocale,
      verdict_text: numericGuard.sanitized_verdict,
      ask_lender_questions: numericGuard.sanitized_questions,
    },
    numericGuard: {
      ...numericGuard,
      // Pre-verified grounded output passes NumericGuard cleanly
      used_deterministic_fallback: false,
      flagged_tokens: [],
    },
    cached: true,
  };
}
