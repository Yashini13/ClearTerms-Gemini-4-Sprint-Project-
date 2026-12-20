import {
  buildCalculatorAllowlist,
  buildDeterministicFallbackVerdict,
  enforceNumericGuard,
} from '../../shared/numericGuard';
import { VERDICT_EXPLANATION_SCHEMA } from '../../shared/schemas';
import type {
  CalculationResult,
  DecisionSummary,
  NumericGuardReport,
  OfferExtraction,
  RiskSeverity,
  RuleFlag,
  SupportedLocale,
  VerdictPayload,
} from '../../shared/types';
import { serverConfig } from '../config';
import { safeLog } from '../security/piiScrubber';
import { getGenAiStandard, withExponentialBackoff } from './geminiClient';

const LOCALE_LANGUAGE_NAMES: Record<SupportedLocale, string> = {
  'en-IN': 'simple Indian English (en-IN)',
  'hi-IN': 'simple everyday Hindi in Devanagari script (hi-IN)',
  'mr-IN': 'simple everyday Marathi in Devanagari script (mr-IN)',
};

export async function generateGroundedVerdict(params: {
  extraction: OfferExtraction;
  calculation: CalculationResult;
  overallRisk: RiskSeverity;
  flags: readonly RuleFlag[];
  decisionSummary: DecisionSummary;
  locale: SupportedLocale;
}): Promise<{ verdict: VerdictPayload; numericGuard: NumericGuardReport }> {
  const {
    extraction,
    calculation,
    overallRisk,
    flags,
    decisionSummary,
    locale,
  } = params;

  const allowlist = buildCalculatorAllowlist(extraction, calculation, flags);

  const systemInstruction = `You are ClearTerms Advisor explaining a verified loan audit to a first-time borrower or small shop owner in ${LOCALE_LANGUAGE_NAMES[locale]}.
STRICT NON-HALLUCINATION & LEGAL RULES:
1. Write ONLY in ${LOCALE_LANGUAGE_NAMES[locale]}.
2. Cite ONLY the exact pre-computed numbers provided in the JSON context below. NEVER perform arithmetic, NEVER invent new rupee or percentage figures, and NEVER alter any number.
3. Informational tone ONLY: use "warning signs" and "APR mismatch" — NEVER use words like "illegal", "unlawful", or "scam", and do not give legal advice.
4. Format verdict_text as 3 to 4 short bullet points, each on its own newline starting with "- **Main Term:** ..." wrapping main terms and verified figures in **bold** (no long paragraph). Provide exactly 3 practical ask_lender_questions.`;

  const verifiedFactsPrompt = JSON.stringify(
    {
      lender_name: extraction.lender_name,
      overall_risk: overallRisk,
      stated_rate_pct: extraction.stated_rate,
      rate_type: extraction.rate_type,
      stated_apr_pct: extraction.stated_apr,
      computed_true_apr_pct: calculation.true_apr_nominal,
      amount_sanctioned_inr: calculation.amount_sanctioned,
      upfront_deductions_inr: calculation.upfront_deductions,
      net_cash_received_inr: calculation.net_disbursed,
      installment_amount_inr: calculation.periodic_installment,
      payment_count: calculation.payment_count,
      total_repayment_inr: calculation.total_repayment,
      total_extra_cost_inr: calculation.total_extra_cost,
      late_one_emi_penalty_inr:
        calculation.late_payment_simulation.total_penalty_cost,
      prepay_foreclosure_fee_inr:
        calculation.prepayment_simulation.foreclosure_fee,
      triggered_warning_flags: flags.map((f) => ({
        severity: f.severity,
        reason: f.reason,
        show_helpline_1930: Boolean(f.show_helpline_1930),
      })),
      policy_clarity_score: decisionSummary.clarity_score,
    },
    null,
    2
  );

  try {
    const ai = getGenAiStandard();
    const response = await withExponentialBackoff(
      () =>
        ai.models.generateContent({
          model: serverConfig.models.explanation,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Verified Deterministic Calculation Context:\n${verifiedFactsPrompt}`,
                },
              ],
            },
          ],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: VERDICT_EXPLANATION_SCHEMA as unknown as Record<
              string,
              unknown
            >,
            temperature: 0.2,
          },
        }),
      { operationName: 'generateGroundedVerdict' }
    );

    const parsed = JSON.parse(response.text ?? '{}') as {
      verdict_text?: string;
      ask_lender_questions?: string[];
    };

    const guardReport = enforceNumericGuard({
      verdictText: String(parsed.verdict_text || ''),
      questions: Array.isArray(parsed.ask_lender_questions)
        ? parsed.ask_lender_questions.map(String)
        : [],
      allowlist,
      offer: extraction,
      calculation,
      overallRisk,
      locale,
    });

    if (guardReport.used_deterministic_fallback) {
      safeLog.warn('numeric_guard_intercepted_unverified_tokens', {
        locale,
        flaggedTokens: guardReport.flagged_tokens,
      });
    }

    return {
      verdict: {
        locale,
        verdict_text: guardReport.sanitized_verdict,
        ask_lender_questions: guardReport.sanitized_questions,
      },
      numericGuard: guardReport,
    };
  } catch (err) {
    safeLog.warn('explainer_fallback_used', {
      locale,
      error: err instanceof Error ? err.message : String(err),
    });

    const deterministic = buildDeterministicFallbackVerdict(
      extraction,
      calculation,
      overallRisk,
      locale
    );
    const guardReport = enforceNumericGuard({
      verdictText: deterministic.verdictText,
      questions: deterministic.questions,
      allowlist,
      offer: extraction,
      calculation,
      overallRisk,
      locale,
    });

    return {
      verdict: {
        locale,
        verdict_text: guardReport.sanitized_verdict,
        ask_lender_questions: guardReport.sanitized_questions,
      },
      numericGuard: {
        ...guardReport,
        used_deterministic_fallback: true,
      },
    };
  }
}
