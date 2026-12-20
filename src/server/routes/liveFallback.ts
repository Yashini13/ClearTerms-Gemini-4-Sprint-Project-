import { Router } from 'express';
import { calculateLoanAudit, formatInr } from '../../shared/calculator';
import { DEFAULT_DAILY_EARNINGS_INR, DEFAULT_LOCALE } from '../../shared/constants';
import {
  buildCalculatorAllowlist,
  enforceNumericGuard,
} from '../../shared/numericGuard';
import { evaluateOfferRules } from '../../shared/rulesEngine';
import { validateOfferExtraction } from '../../shared/schemas';
import type { SupportedLocale } from '../../shared/types';
import { serverConfig } from '../config';
import { safeLog } from '../security/piiScrubber';
import { meteredRateLimiter } from '../security/rateLimiter';
import {
  UploadValidationError,
  validateAudioPayload,
  validateImagePayload,
} from '../security/uploadValidator';
import { getGenAiStandard, withExponentialBackoff } from '../services/geminiClient';
import { synthesizeVerdictSpeech } from '../services/tts';

export const liveFallbackRouter = Router();

const FALLBACK_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['detected_locale', 'transcript', 'bullet_points', 'spoken_answer'],
  properties: {
    detected_locale: {
      type: 'STRING',
      enum: ['en-IN', 'hi-IN', 'mr-IN'],
      description:
        'The exact language detected from the borrower question/audio: mr-IN for Marathi, hi-IN for Hindi, en-IN for English.',
    },
    transcript: {
      type: 'STRING',
      description: 'What the borrower asked in their original language/script.',
    },
    bullet_points: {
      type: 'ARRAY',
      description:
        '3 to 4 concise bullet points written strictly in detected_locale (Devanagari for mr-IN/hi-IN), wrapping key financial terms and verified figures in **bold** (e.g., "**उशिरा भरल्यास दंड:** **₹0**").',
      items: { type: 'STRING' },
    },
    spoken_answer: {
      type: 'STRING',
      description:
        '2 to 3 natural spoken-friendly sentences strictly in detected_locale, with NO markdown asterisks or bullet symbols, citing ONLY verified numbers.',
    },
  },
} as const;

const LOCALE_LABELS: Record<SupportedLocale, string> = {
  'en-IN': 'simple Indian English (en-IN)',
  'hi-IN': 'simple everyday Hindi in Devanagari script (hi-IN)',
  'mr-IN': 'simple everyday Marathi in Devanagari script (mr-IN)',
};

const MARATHI_MARKERS = [
  'आहे',
  'माझा',
  'माझी',
  'माझे',
  'हप्ता',
  'हप्ते',
  'किती',
  'लागेल',
  'लागणार',
  'उशिरा',
  'भरला',
  'व्याजदर',
  'कर्जाचा',
  'कर्ज',
  'मुदतपूर्व',
  'दंड',
  'जादा',
  'कमाई',
  'करावे',
  'पडतो',
  'मिळतील',
  'तुमच्या',
  'माझ्या',
  'नाही',
  'केले',
  'असेल',
  'आणि',
  'जर',
  'तर',
  'ळ',
];

const HINDI_MARKERS = [
  'है',
  'हैं',
  'मेरा',
  'मेरी',
  'मेरे',
  'किस्त',
  'कितना',
  'कितनी',
  'लगेगा',
  'लगेगी',
  'देरी',
  'अगर',
  'ब्याजदर',
  'ऋण',
  'लोन',
  'जल्दी',
  'जुर्माना',
  'ज्यादा',
  'रुपये',
  'होगा',
  'मिलेगा',
  'नहीं',
  'और',
  'क्या',
  'यदि',
  'तो',
];

function inferLocaleFromText(
  text: string,
  fallbackLocale: SupportedLocale
): SupportedLocale {
  const sample = text.trim();
  if (!sample) return fallbackLocale;

  const hasDevanagari = /[\u0900-\u097F]/.test(sample);
  if (!hasDevanagari) {
    // Pure Latin script question -> reply in English unless no clear English words
    const hasEnglish = /[A-Za-z]{2,}/.test(sample);
    return hasEnglish ? 'en-IN' : fallbackLocale;
  }

  let mrScore = 0;
  let hiScore = 0;
  for (const w of MARATHI_MARKERS) {
    if (sample.includes(w)) mrScore += 1;
  }
  for (const w of HINDI_MARKERS) {
    if (sample.includes(w)) hiScore += 1;
  }

  if (mrScore > hiScore) return 'mr-IN';
  if (hiScore > mrScore) return 'hi-IN';
  return fallbackLocale === 'en-IN' ? 'hi-IN' : fallbackLocale;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^[-*•]+\s+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/__(.+?)__/g, '$1')
        .replace(/\*/g, '')
        .trim()
    )
    .filter(Boolean)
    .join('. ')
    .replace(/\.\s*\./g, '.')
    .trim();
}

liveFallbackRouter.post('/live-fallback', meteredRateLimiter, async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      audioBase64?: string;
      frameBase64?: string;
      activeExtraction?: unknown;
      locale?: string;
      dailyEarnings?: number;
      textQuestion?: string;
    };

    const locale: SupportedLocale =
      body.locale === 'hi-IN' ||
      body.locale === 'mr-IN' ||
      body.locale === 'en-IN'
        ? body.locale
        : DEFAULT_LOCALE;

    const dailyEarnings =
      typeof body.dailyEarnings === 'number' && body.dailyEarnings > 0
        ? body.dailyEarnings
        : DEFAULT_DAILY_EARNINGS_INR;

    const offer = body.activeExtraction
      ? validateOfferExtraction(body.activeExtraction)
      : null;
    const calc = offer ? calculateLoanAudit(offer, { dailyEarnings }) : null;
    const rules =
      offer && calc ? evaluateOfferRules(offer, calc) : { flags: [], overallRisk: 'yellow' as const };

    if (!serverConfig.hasGeminiKey) {
      if (offer && calc) {
        const inferredLocale = inferLocaleFromText(
          body.textQuestion || '',
          locale
        );
        const aprStr = `${calc.true_apr_nominal.toFixed(2)}%`;
        const netStr = formatInr(calc.net_disbursed);
        const extraStr = formatInr(calc.total_extra_cost);
        const lateStr = formatInr(calc.late_payment_simulation.total_penalty_cost);
        const prepayStr = formatInr(calc.prepayment_simulation.foreclosure_fee);

        const bullets =
          inferredLocale === 'mr-IN'
            ? [
                `- **खरा व्याजदर (APR):** **${aprStr}**`,
                `- **हातात रक्कम:** **${netStr}** (जादा खर्च: **${extraStr}**)`,
                `- **एक हप्ता उशिरा दंड:** **${lateStr}**`,
                `- **मुदतपूर्व बंद शुल्क:** **${prepayStr}**`,
              ]
            : inferredLocale === 'hi-IN'
              ? [
                  `- **वास्तविक दर (APR):** **${aprStr}**`,
                  `- **हाथ में राशि:** **${netStr}** (अतिरिक्त खर्च: **${extraStr}**)`,
                  `- **एक किस्त देरी दंड:** **${lateStr}**`,
                  `- **समय से पहले बंद शुल्क:** **${prepayStr}**`,
                ]
              : [
                  `- **True APR:** **${aprStr}**`,
                  `- **Net Cash Received:** **${netStr}** (extra cost: **${extraStr}**)`,
                  `- **1 Late EMI Penalty:** **${lateStr}**`,
                  `- **Early Closure Fee:** **${prepayStr}**`,
                ];
        const joinedBullets = bullets.join('\n');
        res.status(200).json({
          transcript: body.textQuestion || 'Voice check (Demo Mode)',
          detectedLocale: inferredLocale,
          bulletPoints: bullets.map((b) => b.replace(/^-\s+/, '')),
          answerText: joinedBullets,
          spokenText: stripMarkdownForSpeech(joinedBullets),
          toolCard: {
            title: 'Deterministic Counter Summary',
            trueApr: aprStr,
            lateOneCost: lateStr,
            prepayCost: prepayStr,
          },
        });
        return;
      }
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured for live voice fallback.',
      });
      return;
    }

    const parts: Array<
      | { inlineData: { data: string; mimeType: string } }
      | { text: string }
    > = [];

    if (body.audioBase64) {
      const { buffer, mimeType } = validateAudioPayload(body.audioBase64);
      parts.push({
        inlineData: {
          data: buffer.toString('base64'),
          mimeType,
        },
      });
    }

    if (body.frameBase64) {
      const { buffer, mimeType } = validateImagePayload(body.frameBase64);
      parts.push({
        inlineData: {
          data: buffer.toString('base64'),
          mimeType,
        },
      });
    }

    if (body.textQuestion && body.textQuestion.trim()) {
      parts.push({ text: `Borrower question: ${body.textQuestion.trim()}` });
    }

    if (parts.length === 0) {
      res.status(400).json({
        error: 'Provide recorded audio, a camera frame, or a question.',
      });
      return;
    }

    if (calc && offer) {
      parts.push({
        text: `Verified Deterministic Loan Math (cite ONLY these numbers):\n${JSON.stringify({
          lender: offer.lender_name,
          stated_rate_pct: offer.stated_rate,
          true_apr_pct: calc.true_apr_nominal,
          sanctioned_inr: calc.amount_sanctioned,
          net_received_inr: calc.net_disbursed,
          emi_inr: calc.periodic_installment,
          tenure_count: calc.payment_count,
          total_repayment_inr: calc.total_repayment,
          total_extra_cost_inr: calc.total_extra_cost,
          late_once_penalty_inr: calc.late_payment_simulation.total_penalty_cost,
          prepay_mid_tenure_fee_inr: calc.prepayment_simulation.foreclosure_fee,
          emi_in_shop_days: calc.shop_owner_units?.emi_in_days,
        })}`,
      });
    }

    const ai = getGenAiStandard();
    const response = await withExponentialBackoff(
      () =>
        ai.models.generateContent({
          model: serverConfig.models.explanation,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction: `You are ClearTerms Friend at the Counter helping an Indian borrower or small shop owner.
CRITICAL LANGUAGE & FORMATTING RULES:
1. DETECT THE EXACT LANGUAGE of the borrower's spoken audio or typed question FIRST, and set detected_locale accordingly ("mr-IN" for Marathi, "hi-IN" for Hindi, "en-IN" for English).
2. ALWAYS respond strictly in THAT SAME detected language (Marathi in Devanagari script if asked in Marathi, Hindi in Devanagari script if asked in Hindi, English if asked in English) — OVERRIDE the UI default (${LOCALE_LABELS[locale]}) whenever the question is in a different language.
3. Return bullet_points as 3 to 4 short, easy-to-scan points in detected_locale, wrapping key financial terms and verified numbers in **bold** (for example: "**एक हप्ता उशिरा दंड:** **₹0**", "**खरा व्याजदर (APR):** **25.43%**"). Do NOT write a long paragraph.
4. Return spoken_answer as 2 to 3 natural spoken sentences strictly in detected_locale with NO markdown asterisks or bullet symbols.
5. Cite ONLY the verified deterministic numbers provided. NEVER perform mental arithmetic, NEVER invent or alter numbers, and NEVER say "illegal" or "scam" (use "warning sign" / "चेतावनी संकेत" / "धोक्याचे चिन्ह" or "APR mismatch").`,
            responseMimeType: 'application/json',
            responseSchema: FALLBACK_RESPONSE_SCHEMA as unknown as Record<
              string,
              unknown
            >,
            temperature: 0.2,
          },
        }),
      { operationName: 'liveFallbackTurn' }
    );

    const parsed = JSON.parse(response.text ?? '{}') as {
      detected_locale?: string;
      transcript?: string;
      bullet_points?: string[];
      spoken_answer?: string;
      answer_text?: string;
    };

    const transcript = String(parsed.transcript || body.textQuestion || '');
    const modelLocaleRaw = parsed.detected_locale;
    const modelLocale: SupportedLocale | null =
      modelLocaleRaw === 'mr-IN' ||
      modelLocaleRaw === 'hi-IN' ||
      modelLocaleRaw === 'en-IN'
        ? modelLocaleRaw
        : null;

    // Cross-check detected locale with script/keyword heuristic on transcript
    const heuristicLocale = inferLocaleFromText(
      transcript || body.textQuestion || '',
      modelLocale ?? locale
    );
    const detectedLocale: SupportedLocale =
      modelLocale && !(modelLocale === 'en-IN' && heuristicLocale !== 'en-IN')
        ? modelLocale
        : heuristicLocale;

    const rawBullets = Array.isArray(parsed.bullet_points)
      ? parsed.bullet_points
          .map((item) => String(item).trim().replace(/^[-*•]+\s+/, ''))
          .filter(Boolean)
      : [];

    const answerBullets =
      rawBullets.length > 0
        ? rawBullets.map((b) => `- ${b}`)
        : parsed.answer_text
          ? [String(parsed.answer_text).trim()]
          : [];

    let answerText = answerBullets.join('\n');
    let spokenText = stripMarkdownForSpeech(
      String(parsed.spoken_answer || answerText)
    );
    let numericGuard = undefined;

    if (offer && calc) {
      const allowlist = buildCalculatorAllowlist(offer, calc, rules.flags);
      numericGuard = enforceNumericGuard({
        verdictText: answerText,
        questions: ['KFS'],
        allowlist,
        offer,
        calculation: calc,
        overallRisk: rules.overallRisk,
        locale: detectedLocale,
      });
      answerText = numericGuard.sanitized_verdict;
      if (numericGuard.used_deterministic_fallback) {
        spokenText = stripMarkdownForSpeech(answerText);
      }
    }

    const finalBulletPoints = answerText
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^[-*•]+\s+/, ''))
      .filter(Boolean);

    let audioBase64: string | undefined;
    try {
      if (spokenText) {
        const tts = await synthesizeVerdictSpeech(spokenText, detectedLocale);
        audioBase64 = tts.wavBuffer.toString('base64');
      }
    } catch {
      // Client falls back to speechSynthesis cleanly
    }

    res.status(200).json({
      transcript,
      detectedLocale,
      bulletPoints: finalBulletPoints,
      answerText,
      spokenText,
      audioBase64,
      numericGuard,
      toolCard: calc
        ? {
            title: 'Verified Calculator Output',
            trueApr: `${calc.true_apr_nominal.toFixed(2)}%`,
            lateOneCost: formatInr(calc.late_payment_simulation.total_penalty_cost),
            prepayCost: formatInr(calc.prepayment_simulation.foreclosure_fee),
          }
        : undefined,
    });
  } catch (err) {
    if (err instanceof UploadValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    safeLog.error('live_fallback_error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error: 'Could not process voice question right now. Please try again.',
    });
  }
});
