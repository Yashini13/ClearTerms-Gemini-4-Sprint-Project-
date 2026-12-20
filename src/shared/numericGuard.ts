import { formatInr, round2 } from './calculator';
import { HELPLINE_1930 } from './constants';
import rulesConfigJson from './rulesConfig.json';
import type {
  CalculationResult,
  DisbursalCheckResult,
  NumericGuardReport,
  OfferExtraction,
  RiskSeverity,
  RuleFlag,
  SupportedLocale,
} from './types';

const DEVANAGARI_ZERO_CODE = 0x0966; // '०'
const DEVANAGARI_NINE_CODE = 0x096f; // '९'

/**
 * Converts Devanagari digits (०-९) to ASCII (0-9) and strips Indian/Western
 * thousands comma separators inside numbers (e.g. "₹१,२०,०००" -> "₹120000").
 */
export function normalizeIndicDigits(text: string): string {
  let asciiDigits = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= DEVANAGARI_ZERO_CODE && code <= DEVANAGARI_NINE_CODE) {
      asciiDigits += String(code - DEVANAGARI_ZERO_CODE);
    } else {
      asciiDigits += text[i];
    }
  }
  // Repeatedly merge digit,digit groups (handles both 1,20,000 and 120,000)
  let prev = '';
  let curr = asciiDigits;
  while (curr !== prev) {
    prev = curr;
    curr = curr.replace(/(\d),(\d)/g, '$1$2');
  }
  return curr;
}

export interface ExtractedNumericToken {
  raw: string;
  value: number;
  isPercentage: boolean;
}

/**
 * Extracts numeric tokens from normalized text while ignoring benign fixed
 * tokens like helpline 1930 and small list/sentence ordinals (1, 2, 3).
 */
export function extractNumericTokens(text: string): ExtractedNumericToken[] {
  const normalized = normalizeIndicDigits(text);
  const tokens: ExtractedNumericToken[] = [];
  const regex = /(\d+(?:\.\d+)?)(\s*%)?/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(normalized)) !== null) {
    const numStr = match[1];
    const isPct = Boolean(match[2]);
    const val = Number(numStr);
    if (!Number.isFinite(val)) continue;

    // Ignore National Cybercrime Helpline 1930
    if (!isPct && String(Math.round(val)) === HELPLINE_1930) {
      continue;
    }

    // Ignore small standalone conversational counts/list indices 0..3 when not %
    if (!isPct && Number.isInteger(val) && val >= 0 && val <= 3) {
      continue;
    }

    tokens.push({
      raw: match[0].trim(),
      value: val,
      isPercentage: isPct,
    });
  }

  return tokens;
}

export interface CalculatorAllowlist {
  rupeeAndCountValues: number[];
  percentageValues: number[];
}

export function buildCalculatorAllowlist(
  offer: OfferExtraction,
  calc: CalculationResult,
  flags: readonly RuleFlag[],
  disbursal?: DisbursalCheckResult | null
): CalculatorAllowlist {
  const rupeeSet = new Set<number>();
  const pctSet = new Set<number>();

  const addNum = (v: number | null | undefined) => {
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      rupeeSet.add(round2(v));
      rupeeSet.add(Math.round(v));
    }
  };

  const addPct = (v: number | null | undefined) => {
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      pctSet.add(round2(v));
      pctSet.add(Math.round(v * 10) / 10);
      pctSet.add(Math.round(v));
      // Also allow periodic monthly equivalent if annualized rate (e.g. 12% <-> 1%)
      pctSet.add(round2(v / 12));
    }
  };

  addNum(offer.amount_sanctioned);
  addNum(offer.amount_received);
  addNum(offer.tenure_months);
  addNum(offer.emi_amount);

  addPct(offer.stated_rate);
  addPct(offer.stated_apr);

  for (const fee of offer.fees) {
    addNum(fee.amount);
    addPct(fee.percent_of_principal);
  }
  for (const inst of offer.installments) {
    addNum(inst.amount);
  }

  addNum(offer.late_fee_terms.fixed_amount);
  addNum(offer.late_fee_terms.grace_days);
  addPct(offer.late_fee_terms.percent_per_month);

  addNum(offer.prepayment_penalty_terms.flat_fee);
  addNum(offer.prepayment_penalty_terms.lock_in_months);
  addPct(offer.prepayment_penalty_terms.percent_of_outstanding);

  addNum(calc.amount_sanctioned);
  addNum(calc.upfront_deductions);
  addNum(calc.net_disbursed);
  addNum(calc.periodic_installment);
  addNum(calc.payment_count);
  addNum(calc.periods_per_year);
  addNum(calc.total_repayment);
  addNum(calc.total_interest);
  addNum(calc.total_fees);
  addNum(calc.total_extra_cost);
  addNum(calc.flat_vs_reducing_extra_rupees);

  addPct(calc.true_apr_nominal);
  addPct(calc.effective_annual_rate);
  addPct(calc.flat_vs_reducing_delta_apr);
  addPct(calc.stated_apr_mismatch);

  if (calc.amount_sanctioned > 0 && calc.upfront_deductions > 0) {
    addPct((calc.upfront_deductions / calc.amount_sanctioned) * 100);
  }

  addNum(calc.late_payment_simulation.missed_count);
  addNum(calc.late_payment_simulation.months_delayed);
  addNum(calc.late_payment_simulation.fixed_fee_total);
  addNum(calc.late_payment_simulation.interest_penalty_total);
  addNum(calc.late_payment_simulation.total_penalty_cost);
  addNum(calc.late_payment_simulation.total_amount_due_for_missed);

  addNum(calc.prepayment_simulation.prepay_at_month);
  addNum(calc.prepayment_simulation.lock_in_months);
  addNum(calc.prepayment_simulation.outstanding_principal);
  addNum(calc.prepayment_simulation.foreclosure_fee);
  addNum(calc.prepayment_simulation.total_payoff_amount);
  addNum(calc.prepayment_simulation.gross_interest_saved);
  addNum(calc.prepayment_simulation.net_savings_after_penalty);

  if (calc.shop_owner_units) {
    addNum(calc.shop_owner_units.daily_earnings);
    addNum(calc.shop_owner_units.emi_in_days);
    addNum(calc.shop_owner_units.upfront_fees_in_days);
    addNum(calc.shop_owner_units.total_extra_cost_in_days);
  }

  addNum(flags.length);

  if (disbursal) {
    addNum(disbursal.expected_net);
    addNum(disbursal.actual_credited);
    addNum(disbursal.undisclosed_deduction);
    addPct(disbursal.variance_percent);
  }

  return {
    rupeeAndCountValues: Array.from(rupeeSet),
    percentageValues: Array.from(pctSet),
  };
}

function isTokenAllowed(
  token: ExtractedNumericToken,
  allowlist: CalculatorAllowlist,
  rupeeTol = rulesConfigJson.numericGuardRupeeTolerance,
  aprTol = rulesConfigJson.numericGuardAprTolerancePct
): boolean {
  if (token.isPercentage) {
    return allowlist.percentageValues.some(
      (allowed) => Math.abs(token.value - allowed) <= aprTol
    );
  }
  // Non-percentage token could match either a rupee/count value OR an un-suffixed rate
  const matchesRupee = allowlist.rupeeAndCountValues.some(
    (allowed) => Math.abs(token.value - allowed) <= rupeeTol
  );
  if (matchesRupee) return true;

  return allowlist.percentageValues.some(
    (allowed) => Math.abs(token.value - allowed) <= aprTol
  );
}

export function buildDeterministicFallbackVerdict(
  offer: OfferExtraction,
  calc: CalculationResult,
  overallRisk: RiskSeverity,
  locale: SupportedLocale
): { verdictText: string; questions: string[] } {
  const apr = calc.true_apr_nominal.toFixed(2);
  const net = formatInr(calc.net_disbursed);
  const total = formatInr(calc.total_repayment);
  const extra = formatInr(calc.total_extra_cost);
  const emi = formatInr(calc.periodic_installment);
  const stated =
    offer.stated_rate !== null ? `${offer.stated_rate.toFixed(2)}%` : null;

  if (locale === 'hi-IN') {
    const riskBullet =
      overallRisk === 'red'
        ? '- **चेतावनी संकेत:** इस ऋण प्रस्ताव में गंभीर चेतावनी संकेत मिले हैं।'
        : overallRisk === 'yellow'
          ? '- **जाँच सलाह:** हस्ताक्षर करने से पहले इस ऋण की शर्तों की ध्यानपूर्वक जाँच करें।'
          : '- **स्थिति:** इस ऋण प्रस्ताव की मुख्य शर्तें स्पष्ट दिखाई देती हैं।';

    const rateBullet = stated
      ? `- **वास्तविक ब्याज दर (APR):** कागज पर घोषित दर **${stated}** है, लेकिन वास्तविक घटती दर (APR) **${apr}%** बैठती है।`
      : `- **वास्तविक ब्याज दर (APR):** गणना के अनुसार वास्तविक वार्षिक लागत दर (APR) **${apr}%** बैठती है।`;

    const cashBullet = `- **शुद्ध राशि और कुल खर्च:** हाथ में **${net}** आएंगे और **${calc.payment_count}** किस्तों (**${emi}** प्रति किस्त) में कुल भुगतान **${total}** होगा (अतिरिक्त लागत: **${extra}**)।`;

    return {
      verdictText: [riskBullet, rateBullet, cashBullet].join('\n'),
      questions: [
        `क्या मुझे हस्ताक्षर से पहले सभी शुल्कों सहित लिखित Key Fact Statement (APR ${apr}% के मिलान हेतु) मिलेगा?`,
        `खाते में ठीक ${net} ही जमा होंगे या कोई और कटौती बाकी है?`,
        `समय से पहले ऋण बंद करने या एक किस्त में देरी होने पर कुल दंड कितना लगेगा?`,
      ],
    };
  }

  if (locale === 'mr-IN') {
    const riskBullet =
      overallRisk === 'red'
        ? '- **धोक्याची चिन्हे:** या कर्ज प्रस्तावामध्ये महत्त्वाची धोक्याची चिन्हे आढळली आहेत.'
        : overallRisk === 'yellow'
          ? '- **तपासणी सल्ला:** सही करण्यापूर्वी या कर्जाच्या अटी नीट तपासून घ्या.'
          : '- **स्थिती:** या कर्ज प्रस्तावाच्या मुख्य अटी पारदर्शक दिसत आहेत.';

    const rateBullet = stated
      ? `- **खरा व्याजदर (APR):** कागदावर जाहीर व्याजदर **${stated}** आहे, परंतु खरा वार्षिक व्याजदर (APR) **${apr}%** पडतो.`
      : `- **खरा व्याजदर (APR):** गणनेनुसार या कर्जाचा खरा वार्षिक व्याजदर (APR) **${apr}%** आहे.`;

    const cashBullet = `- **हातात रक्कम व एकूण खर्च:** प्रत्यक्ष **${net}** मिळतील आणि **${calc.payment_count}** हप्त्यांमध्ये (**${emi}** प्रति हप्ता) एकूण परतफेड **${total}** होईल (जादा खर्च: **${extra}**).`;

    return {
      verdictText: [riskBullet, rateBullet, cashBullet].join('\n'),
      questions: [
        `सही करण्यापूर्वी सर्व शुल्कांसह अधिकृत Key Fact Statement (KFS) पत्रक मिळेल का?`,
        `बँक खात्यात नेमके ${net} जमा होतील की अजून कोणती कपात केली जाईल?`,
        `कर्ज मुदतीपूर्वी बंद केल्यास किंवा एक हप्ता चुकल्यास नेमका किती दंड आकारला जाईल?`,
      ],
    };
  }

  const riskBullet =
    overallRisk === 'red'
      ? '- **Warning Signs:** Warning signs were found in this loan offer.'
      : overallRisk === 'yellow'
        ? '- **Check First:** Please check several terms carefully before signing this offer.'
        : '- **Status:** This offer appears transparent with consistent reducing-balance terms.';

  const rateBullet = stated
    ? `- **True APR:** Paper advertises **${stated}**, while your true reducing-balance APR is **${apr}%** after cash flows and upfront deductions.`
    : `- **True APR:** Based on your cash received and repayment schedule, your true reducing-balance APR is **${apr}%**.`;

  const cashBullet = `- **Cash & Total Cost:** You receive **${net}** in hand and repay **${total}** across **${calc.payment_count}** installments of **${emi}** (total extra cost: **${extra}**).`;

  return {
    verdictText: [riskBullet, rateBullet, cashBullet].join('\n'),
    questions: [
      `Can you provide a signed Key Fact Statement (KFS) confirming the all-inclusive APR against ${apr}%?`,
      `Will exactly ${net} be credited to my bank account with zero additional deductions?`,
      `Can any prepayment penalty or compounding late charge be waived in writing before I sign?`,
    ],
  };
}

/**
 * Priority #1: GeminiNumericGuard
 * Validates every Latin (0-9) and Devanagari (०-९) number in generated prose
 * and lender questions against deterministic calculator outputs.
 */
export function enforceNumericGuard(params: {
  verdictText: string;
  questions: string[];
  allowlist: CalculatorAllowlist;
  offer: OfferExtraction;
  calculation: CalculationResult;
  overallRisk: RiskSeverity;
  locale: SupportedLocale;
}): NumericGuardReport {
  const {
    verdictText,
    questions,
    allowlist,
    offer,
    calculation,
    overallRisk,
    locale,
  } = params;

  const trimmedVerdict = verdictText.trim();
  const cleanQuestions = questions.map((q) => q.trim()).filter(Boolean);

  if (!trimmedVerdict || cleanQuestions.length === 0) {
    const fallback = buildDeterministicFallbackVerdict(
      offer,
      calculation,
      overallRisk,
      locale
    );
    return {
      verified: true,
      math_verified_badge: true,
      flagged_tokens: ['EMPTY_AI_OUTPUT'],
      used_deterministic_fallback: true,
      sanitized_verdict: fallback.verdictText,
      sanitized_questions: fallback.questions,
    };
  }

  const combinedText = [trimmedVerdict, ...cleanQuestions].join(' ');
  const extractedTokens = extractNumericTokens(combinedText);
  const flaggedTokens: string[] = [];

  for (const tok of extractedTokens) {
    if (!isTokenAllowed(tok, allowlist)) {
      flaggedTokens.push(tok.raw);
    }
  }

  if (flaggedTokens.length > 0) {
    const fallback = buildDeterministicFallbackVerdict(
      offer,
      calculation,
      overallRisk,
      locale
    );
    return {
      verified: true,
      math_verified_badge: true,
      flagged_tokens: flaggedTokens,
      used_deterministic_fallback: true,
      sanitized_verdict: fallback.verdictText,
      sanitized_questions: fallback.questions,
    };
  }

  return {
    verified: true,
    math_verified_badge: true,
    flagged_tokens: [],
    used_deterministic_fallback: false,
    sanitized_verdict: trimmedVerdict,
    sanitized_questions: cleanQuestions.slice(0, 3),
  };
}
