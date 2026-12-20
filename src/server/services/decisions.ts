import type {
  DecisionSummary,
  OfferCategory,
  OfferExtraction,
} from '../../shared/types';
import { serverConfig } from '../config';
import { decisionCircuitBreaker } from '../security/circuitBreaker';
import { safeLog } from '../security/piiScrubber';
import { getGenAiBeta, withExponentialBackoff } from './geminiClient';

function buildFallbackDecisionSummary(
  extraction: OfferExtraction,
  note: string
): DecisionSummary {
  const hasPermClue = extraction.predatory_clues.some(
    (c) => c.signal_type === 'permissions_access'
  );
  const hasUpfrontTransfer = extraction.predatory_clues.some(
    (c) => c.signal_type === 'upfront_transfer_demand'
  );
  const hasPersonalUpi = extraction.predatory_clues.some(
    (c) => c.signal_type === 'personal_upi_repayment'
  );
  const missingKfs = !extraction.has_kfs && extraction.stated_apr === null;
  const isFlat = extraction.rate_type === 'flat';

  return {
    gates: {
      requests_sensitive_permissions: { answer: hasPermClue, confidence: 0.8 },
      demands_upfront_fee: { answer: hasUpfrontTransfer, confidence: 0.8 },
      repayment_to_personal_account: { answer: hasPersonalUpi, confidence: 0.8 },
      missing_kfs_or_apr: { answer: missingKfs, confidence: 0.9 },
      flat_rate_language_present: { answer: isFlat, confidence: 0.9 },
    },
    offer_category_choice: {
      value: extraction.offer_category,
      confidence: 0.8,
    },
    clarity_score: {
      score: extraction.has_kfs && !isFlat ? 4 : missingKfs ? 2 : 3,
      label: note,
      confidence: 0.8,
    },
    degraded: true,
    status_note: note,
  };
}

export async function evaluateOfferDecisions(
  imageBuffer: Buffer,
  mimeType: string,
  extraction: OfferExtraction
): Promise<DecisionSummary> {
  try {
    return await decisionCircuitBreaker.execute(async () => {
      const ai = getGenAiBeta();
      const base64Image = imageBuffer.toString('base64');

      const response = await withExponentialBackoff(
        () =>
          ai.decisions.create({
            api_version: serverConfig.models.betaApiVersion,
            model: serverConfig.models.decision,
            input: [
              {
                type: 'image',
                data: base64Image,
                mime_type: mimeType,
              },
              {
                type: 'text',
                text: `Extracted Offer JSON:\n${JSON.stringify(extraction)}`,
              },
            ],
            questions: {
              requests_sensitive_permissions: {
                type: 'noul',
                instructions:
                  'Does the loan offer or app screenshot require access to sensitive phone permissions such as Contacts, Photo Gallery, Camera roll, or personal SMS messages?',
                criteria: {
                  true_description:
                    'Explicitly asks for contacts, gallery/photos, or SMS read permissions.',
                  false_description:
                    'Does not demand contacts, gallery, or SMS read permissions.',
                },
              },
              demands_upfront_fee: {
                type: 'noul',
                instructions:
                  'Does the offer demand that the borrower send/transfer money out-of-pocket BEFORE loan disbursal (advance fee transfer rather than standard deduction from principal)?',
                criteria: {
                  true_description:
                    'Asks borrower to pay/transfer a deposit, processing fee, or GST before receiving the loan.',
                  false_description:
                    'Either has no fee or deducts standard fees from disbursed loan amount.',
                },
              },
              repayment_to_personal_account: {
                type: 'noul',
                instructions:
                  'Does the offer ask for EMI repayment to an individual/personal UPI ID, personal mobile wallet, or unverified personal bank account rather than an institutional lender account?',
                criteria: {
                  true_description:
                    'Directs repayment to a personal name UPI handle or personal account.',
                  false_description:
                    'Repayment is to a formal institutional mandate/account or not a personal handle.',
                },
              },
              missing_kfs_or_apr: {
                type: 'noul',
                instructions:
                  'Is an all-inclusive Annual Percentage Rate (APR) or formal Key Fact Statement (KFS) missing or omitted from this loan document?',
                criteria: {
                  true_description: 'APR or KFS disclosure is absent or omitted.',
                  false_description:
                    'Document clearly states an all-inclusive APR or KFS summary.',
                },
              },
              flat_rate_language_present: {
                type: 'noul',
                instructions:
                  'Does the offer quote a flat interest rate (e.g., flat p.a., flat monthly %, or interest charged on full initial principal throughout tenure)?',
                criteria: {
                  true_description:
                    'Uses flat rate quoting or monthly flat interest on full principal.',
                  false_description:
                    'Uses reducing-balance interest or does not use flat-rate quoting.',
                },
              },
              offer_category: {
                type: 'choice',
                instructions:
                  'Classify this loan document into the closest Indian borrower credit category.',
                criteria: {
                  bnpl: 'Buy Now Pay Later / shop counter pay-later credit',
                  micro_loan: 'Microfinance / small shop working capital or group loan',
                  emi: 'Consumer durable / merchant installment EMI offer',
                  instant_app: 'Digital instant loan mobile app offer/screenshot',
                  other: 'Other general personal or business loan offer',
                },
              },
              overall_risk_clarity: {
                type: 'score',
                instructions:
                  'Rate the transparency and borrower-friendliness of the disclosed loan terms on this 4-level rubric.',
                criteria: [
                  'Severe predatory or deceptive warning signs (phone permission demands, personal UPI, compounding traps, or heavy hidden cuts)',
                  'Opaque counter slip with flat-rate trap, high foreclosure lock-in, or missing KFS APR',
                  'Moderately clear terms with minor omissions or moderate fees worth checking',
                  'Transparent formal Key Fact Statement (KFS) with reducing-balance APR, low fees, and clear borrower protections',
                ],
              },
            },
          }),
        { operationName: 'evaluateOfferDecisions' }
      );

      const answers = response.answers ?? {};

      const readNoul = (key: string, fallbackVal: boolean) => {
        const ans = answers[key];
        if (ans && ans.type === 'noul') {
          return {
            answer: ans.noul >= 0.5,
            confidence: Math.round(ans.confidence * 100) / 100,
          };
        }
        return { answer: fallbackVal, confidence: 0.5 };
      };

      const catAns = answers.offer_category;
      const validCats: OfferCategory[] = [
        'bnpl',
        'micro_loan',
        'emi',
        'instant_app',
        'other',
      ];
      const chosenCategory: OfferCategory =
        catAns &&
        catAns.type === 'choice' &&
        validCats.includes(catAns.choice as OfferCategory)
          ? (catAns.choice as OfferCategory)
          : extraction.offer_category;

      const scoreAns = answers.overall_risk_clarity;
      const rawScoreZeroBased =
        scoreAns && scoreAns.type === 'score' ? scoreAns.score : 1.5;
      // Map 0..3 rubric to 1..4 display scale
      const mappedScore = Math.max(
        1,
        Math.min(4, Math.round(rawScoreZeroBased + 1))
      );
      const scoreLabels: Record<number, string> = {
        1: 'Multiple severe warning signs detected',
        2: 'Opaque terms or flat-rate / penalty traps present',
        3: 'Mostly clear terms; verify minor fees before signing',
        4: 'Transparent KFS disclosure with clear borrower terms',
      };

      return {
        gates: {
          requests_sensitive_permissions: readNoul(
            'requests_sensitive_permissions',
            false
          ),
          demands_upfront_fee: readNoul('demands_upfront_fee', false),
          repayment_to_personal_account: readNoul(
            'repayment_to_personal_account',
            false
          ),
          missing_kfs_or_apr: readNoul(
            'missing_kfs_or_apr',
            !extraction.has_kfs
          ),
          flat_rate_language_present: readNoul(
            'flat_rate_language_present',
            extraction.rate_type === 'flat'
          ),
        },
        offer_category_choice: {
          value: chosenCategory,
          confidence:
            catAns && catAns.type === 'choice'
              ? Math.round(catAns.confidence * 100) / 100
              : 0.8,
        },
        clarity_score: {
          score: mappedScore,
          label: scoreLabels[mappedScore] || scoreLabels[2],
          confidence:
            scoreAns && scoreAns.type === 'score'
              ? Math.round(scoreAns.confidence * 100) / 100
              : 0.8,
        },
        degraded: false,
      };
    });
  } catch (err) {
    safeLog.warn('decisions_api_degraded_fallback', {
      error: err instanceof Error ? err.message : String(err),
    });
    return buildFallbackDecisionSummary(
      extraction,
      'Policy rubric unavailable; showing verified deterministic code rules.'
    );
  }
}
