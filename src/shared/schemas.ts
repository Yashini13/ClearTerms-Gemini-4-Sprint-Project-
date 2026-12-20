import type {
  BoundingBox,
  DisbursalProofExtraction,
  FeeItem,
  OfferCategory,
  OfferExtraction,
  PaymentFrequency,
  PredatoryClue,
  RateType,
  SupportedLocale,
} from './types';

const BOX_SCHEMA = {
  type: 'ARRAY',
  nullable: true,
  description:
    'Normalized [ymin, xmin, ymax, xmax] coordinates on a 0..1000 scale matching the source region on the image.',
  items: { type: 'NUMBER' },
} as const;

export const OFFER_EXTRACTION_SCHEMA = {
  type: 'OBJECT',
  required: [
    'language',
    'offer_category',
    'payment_frequency',
    'rate_type',
    'has_kfs',
    'installments',
    'fees',
    'late_fee_terms',
    'prepayment_penalty_terms',
    'penalty_clauses',
    'predatory_clues',
    'field_boxes',
    'confidence',
    'unreadable_fields',
  ],
  properties: {
    language: {
      type: 'STRING',
      enum: ['en-IN', 'hi-IN', 'mr-IN', 'other'],
    },
    lender_name: { type: 'STRING', nullable: true },
    offer_category: {
      type: 'STRING',
      enum: ['bnpl', 'micro_loan', 'emi', 'instant_app', 'other'],
    },
    amount_sanctioned: { type: 'NUMBER', nullable: true },
    amount_received: { type: 'NUMBER', nullable: true },
    tenure_months: { type: 'NUMBER', nullable: true },
    payment_frequency: {
      type: 'STRING',
      enum: ['monthly', 'biweekly', 'weekly'],
    },
    emi_amount: { type: 'NUMBER', nullable: true },
    stated_rate: {
      type: 'NUMBER',
      nullable: true,
      description:
        'Annualized stated interest rate percentage (if quoted per month e.g. 1% p.m., convert stated annual nominal e.g. 12 and set rate_type accordingly).',
    },
    rate_type: {
      type: 'STRING',
      enum: ['flat', 'reducing', 'unknown'],
    },
    stated_apr: { type: 'NUMBER', nullable: true },
    has_kfs: { type: 'BOOLEAN' },
    installments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['index', 'amount'],
        properties: {
          index: { type: 'INTEGER' },
          due_date: { type: 'STRING', nullable: true },
          amount: { type: 'NUMBER' },
        },
      },
    },
    fees: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['id', 'label', 'type', 'deducted_upfront'],
        properties: {
          id: { type: 'STRING' },
          label: { type: 'STRING' },
          amount: { type: 'NUMBER', nullable: true },
          percent_of_principal: { type: 'NUMBER', nullable: true },
          type: {
            type: 'STRING',
            enum: ['upfront', 'recurring', 'insurance', 'penalty'],
          },
          deducted_upfront: { type: 'BOOLEAN' },
          box: BOX_SCHEMA,
        },
      },
    },
    late_fee_terms: {
      type: 'OBJECT',
      required: ['compounds'],
      properties: {
        raw_text: { type: 'STRING', nullable: true },
        fixed_amount: { type: 'NUMBER', nullable: true },
        percent_per_month: { type: 'NUMBER', nullable: true },
        compounds: { type: 'BOOLEAN' },
        grace_days: { type: 'NUMBER', nullable: true },
        box: BOX_SCHEMA,
      },
    },
    prepayment_penalty_terms: {
      type: 'OBJECT',
      required: ['allowed'],
      properties: {
        raw_text: { type: 'STRING', nullable: true },
        percent_of_outstanding: { type: 'NUMBER', nullable: true },
        flat_fee: { type: 'NUMBER', nullable: true },
        lock_in_months: { type: 'NUMBER', nullable: true },
        allowed: { type: 'BOOLEAN' },
        box: BOX_SCHEMA,
      },
    },
    penalty_clauses: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['text'],
        properties: {
          text: { type: 'STRING' },
          box: BOX_SCHEMA,
        },
      },
    },
    predatory_clues: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['signal_type', 'text'],
        properties: {
          signal_type: {
            type: 'STRING',
            enum: [
              'permissions_access',
              'upfront_transfer_demand',
              'personal_upi_repayment',
              'coercive_clause',
            ],
          },
          text: { type: 'STRING' },
          box: BOX_SCHEMA,
        },
      },
    },
    field_boxes: {
      type: 'OBJECT',
      properties: {
        amount_sanctioned: BOX_SCHEMA,
        amount_received: BOX_SCHEMA,
        tenure_months: BOX_SCHEMA,
        emi_amount: BOX_SCHEMA,
        stated_rate: BOX_SCHEMA,
        stated_apr: BOX_SCHEMA,
      },
    },
    confidence: { type: 'NUMBER' },
    unreadable_fields: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
} as const;

export const DISBURSAL_EXTRACTION_SCHEMA = {
  type: 'OBJECT',
  required: ['visible_deduction_notes', 'confidence'],
  properties: {
    credited_amount: { type: 'NUMBER', nullable: true },
    credit_date: { type: 'STRING', nullable: true },
    sender_or_bank: { type: 'STRING', nullable: true },
    reference_id: { type: 'STRING', nullable: true },
    visible_deduction_notes: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    confidence: { type: 'NUMBER' },
  },
} as const;

export const VERDICT_EXPLANATION_SCHEMA = {
  type: 'OBJECT',
  required: ['verdict_text', 'ask_lender_questions'],
  properties: {
    verdict_text: {
      type: 'STRING',
      description:
        '3 to 5 plain-language sentences citing ONLY the provided computed figures. Never invent or alter any number.',
    },
    ask_lender_questions: {
      type: 'ARRAY',
      description:
        'Exactly 3 short, direct questions the borrower should ask the lender at the counter.',
      items: { type: 'STRING' },
    },
  },
} as const;

function sanitizeBox(raw: unknown): BoundingBox | null {
  if (!Array.isArray(raw) || raw.length !== 4) {
    return null;
  }
  const nums = raw.map((n) => Number(n));
  if (nums.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const clamped = nums.map((n) =>
    Math.max(0, Math.min(1000, Math.round(n)))
  ) as BoundingBox;
  if (clamped[2] <= clamped[0] || clamped[3] <= clamped[1]) {
    return null;
  }
  return clamped;
}

function finiteOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function validateOfferExtraction(raw: unknown): OfferExtraction {
  const obj =
    raw !== null && typeof raw === 'object'
      ? (raw as Record<string, unknown>)
      : {};

  const langRaw = String(obj.language || 'en-IN');
  const language: SupportedLocale | 'other' =
    langRaw === 'en-IN' || langRaw === 'hi-IN' || langRaw === 'mr-IN'
      ? langRaw
      : 'other';

  const catRaw = String(obj.offer_category || 'other');
  const offer_category: OfferCategory =
    catRaw === 'bnpl' ||
    catRaw === 'micro_loan' ||
    catRaw === 'emi' ||
    catRaw === 'instant_app'
      ? catRaw
      : 'other';

  const freqRaw = String(obj.payment_frequency || 'monthly');
  const payment_frequency: PaymentFrequency =
    freqRaw === 'weekly' || freqRaw === 'biweekly' ? freqRaw : 'monthly';

  const rateTypeRaw = String(obj.rate_type || 'unknown');
  const rate_type: RateType =
    rateTypeRaw === 'flat' || rateTypeRaw === 'reducing'
      ? rateTypeRaw
      : 'unknown';

  const feesRaw = Array.isArray(obj.fees) ? obj.fees : [];
  const fees: FeeItem[] = feesRaw
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .map((f, idx) => {
      const t = String(f.type || 'upfront');
      const feeType: FeeItem['type'] =
        t === 'recurring' || t === 'insurance' || t === 'penalty'
          ? t
          : 'upfront';
      return {
        id: String(f.id || `fee_${idx + 1}`),
        label: String(f.label || `Fee ${idx + 1}`).slice(0, 140),
        amount: finiteOrNull(f.amount),
        percent_of_principal: finiteOrNull(f.percent_of_principal),
        type: feeType,
        deducted_upfront: Boolean(f.deducted_upfront),
        box: sanitizeBox(f.box),
      };
    });

  const installmentsRaw = Array.isArray(obj.installments) ? obj.installments : [];
  const installments = installmentsRaw
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i, idx) => ({
      index: Number(i.index) || idx + 1,
      due_date: typeof i.due_date === 'string' ? i.due_date.slice(0, 40) : null,
      amount: Math.max(0, Number(i.amount) || 0),
    }))
    .filter((i) => i.amount > 0);

  const lateRaw =
    obj.late_fee_terms && typeof obj.late_fee_terms === 'object'
      ? (obj.late_fee_terms as Record<string, unknown>)
      : {};

  const prepayRaw =
    obj.prepayment_penalty_terms &&
    typeof obj.prepayment_penalty_terms === 'object'
      ? (obj.prepayment_penalty_terms as Record<string, unknown>)
      : {};

  const boxesRaw =
    obj.field_boxes && typeof obj.field_boxes === 'object'
      ? (obj.field_boxes as Record<string, unknown>)
      : {};

  const predatoryRaw = Array.isArray(obj.predatory_clues)
    ? obj.predatory_clues
    : [];
  const predatory_clues: PredatoryClue[] = predatoryRaw
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => {
      const st = String(p.signal_type || 'coercive_clause');
      const signal_type: PredatoryClue['signal_type'] =
        st === 'permissions_access' ||
        st === 'upfront_transfer_demand' ||
        st === 'personal_upi_repayment'
          ? st
          : 'coercive_clause';
      return {
        signal_type,
        text: String(p.text || '').slice(0, 240),
        box: sanitizeBox(p.box),
      };
    })
    .filter((p) => p.text.length > 0);

  const confidenceNum = Number(obj.confidence);
  const confidence = Number.isFinite(confidenceNum)
    ? Math.max(0, Math.min(1, confidenceNum))
    : 0.75;

  return {
    language,
    lender_name:
      typeof obj.lender_name === 'string' && obj.lender_name.trim()
        ? obj.lender_name.trim().slice(0, 120)
        : null,
    offer_category,
    amount_sanctioned: finiteOrNull(obj.amount_sanctioned),
    amount_received: finiteOrNull(obj.amount_received),
    tenure_months: finiteOrNull(obj.tenure_months),
    payment_frequency,
    emi_amount: finiteOrNull(obj.emi_amount),
    stated_rate: finiteOrNull(obj.stated_rate),
    rate_type,
    stated_apr: finiteOrNull(obj.stated_apr),
    has_kfs: Boolean(obj.has_kfs),
    installments,
    fees,
    late_fee_terms: {
      raw_text:
        typeof lateRaw.raw_text === 'string'
          ? lateRaw.raw_text.slice(0, 280)
          : null,
      fixed_amount: finiteOrNull(lateRaw.fixed_amount),
      percent_per_month: finiteOrNull(lateRaw.percent_per_month),
      compounds: Boolean(lateRaw.compounds),
      grace_days: finiteOrNull(lateRaw.grace_days),
      box: sanitizeBox(lateRaw.box),
    },
    prepayment_penalty_terms: {
      raw_text:
        typeof prepayRaw.raw_text === 'string'
          ? prepayRaw.raw_text.slice(0, 280)
          : null,
      percent_of_outstanding: finiteOrNull(prepayRaw.percent_of_outstanding),
      flat_fee: finiteOrNull(prepayRaw.flat_fee),
      lock_in_months: finiteOrNull(prepayRaw.lock_in_months),
      allowed: prepayRaw.allowed !== false,
      box: sanitizeBox(prepayRaw.box),
    },
    penalty_clauses: (Array.isArray(obj.penalty_clauses)
      ? obj.penalty_clauses
      : []
    )
      .filter(
        (c): c is Record<string, unknown> => Boolean(c && typeof c === 'object')
      )
      .map((c) => ({
        text: String(c.text || '').slice(0, 240),
        box: sanitizeBox(c.box),
      }))
      .filter((c) => c.text.length > 0),
    predatory_clues,
    field_boxes: {
      amount_sanctioned: sanitizeBox(boxesRaw.amount_sanctioned),
      amount_received: sanitizeBox(boxesRaw.amount_received),
      tenure_months: sanitizeBox(boxesRaw.tenure_months),
      emi_amount: sanitizeBox(boxesRaw.emi_amount),
      stated_rate: sanitizeBox(boxesRaw.stated_rate),
      stated_apr: sanitizeBox(boxesRaw.stated_apr),
    },
    confidence,
    unreadable_fields: (Array.isArray(obj.unreadable_fields)
      ? obj.unreadable_fields
      : []
    )
      .map((u) => String(u).slice(0, 80))
      .filter(Boolean),
  };
}

export function validateDisbursalExtraction(
  raw: unknown
): DisbursalProofExtraction {
  const obj =
    raw !== null && typeof raw === 'object'
      ? (raw as Record<string, unknown>)
      : {};
  const conf = Number(obj.confidence);
  return {
    credited_amount: finiteOrNull(obj.credited_amount),
    credit_date:
      typeof obj.credit_date === 'string' ? obj.credit_date.slice(0, 60) : null,
    sender_or_bank:
      typeof obj.sender_or_bank === 'string'
        ? obj.sender_or_bank.slice(0, 120)
        : null,
    reference_id:
      typeof obj.reference_id === 'string'
        ? obj.reference_id.slice(0, 80)
        : null,
    visible_deduction_notes: (Array.isArray(obj.visible_deduction_notes)
      ? obj.visible_deduction_notes
      : []
    )
      .map((s) => String(s).slice(0, 160))
      .filter(Boolean),
    confidence: Number.isFinite(conf) ? Math.max(0, Math.min(1, conf)) : 0.8,
  };
}
