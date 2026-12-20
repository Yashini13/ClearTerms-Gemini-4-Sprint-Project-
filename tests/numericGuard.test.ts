import { describe, expect, it } from 'vitest';
import { calculateLoanAudit } from '../src/shared/calculator';
import {
  buildCalculatorAllowlist,
  enforceNumericGuard,
  extractNumericTokens,
  normalizeIndicDigits,
} from '../src/shared/numericGuard';
import { evaluateOfferRules } from '../src/shared/rulesEngine';
import { DEMO_SAMPLE_DEFINITIONS } from '../src/shared/samplesData';

describe('numericGuard.ts — Priority #1 GeminiNumericGuard Firewall', () => {
  const sample = DEMO_SAMPLE_DEFINITIONS[0]; // QuickKhata ₹1,00,000 flat trap
  const calc = calculateLoanAudit(sample.extraction);
  const { flags, overallRisk } = evaluateOfferRules(sample.extraction, calc);
  const allowlist = buildCalculatorAllowlist(sample.extraction, calc, flags);

  it('normalizes Devanagari digits (०-९) and Indian lakh/thousand commas accurately', () => {
    expect(normalizeIndicDigits('₹१,२०,०००')).toBe('₹120000');
    expect(normalizeIndicDigits('व्याजदर २५.४% आणि हप्ता ₹९,३३३')).toBe(
      'व्याजदर 25.4% आणि हप्ता ₹9333'
    );
  });

  it('passes valid prose containing exact and rounded allowlist figures (including helpline 1930)', () => {
    const validHindiVerdict =
      'कागज पर १२% दर लिखी है, परंतु ₹२,००० शुल्क के बाद हाथ में ₹९८,००० मिलते हैं और वास्तविक दर ' +
      `${calc.true_apr_nominal.toFixed(2)}% बैठती है। १२ महीनों में ₹९,३३३ की किस्त से कुल ₹${calc.total_repayment} चुकाने होंगे। संदिग्ध दबाव होने पर 1930 पर कॉल करें।`;

    const report = enforceNumericGuard({
      verdictText: validHindiVerdict,
      questions: [
        `क्या मुझे ${calc.true_apr_nominal.toFixed(2)}% APR वाला KFS मिलेगा?`,
        'क्या 3 महीने का लॉक-इन हटाया जा सकता है?',
        'क्या खाते में पूरे ₹98,000 आएंगे?',
      ],
      allowlist,
      offer: sample.extraction,
      calculation: calc,
      overallRisk,
      locale: 'hi-IN',
    });

    expect(report.verified).toBe(true);
    expect(report.math_verified_badge).toBe(true);
    expect(report.used_deterministic_fallback).toBe(false);
    expect(report.flagged_tokens).toEqual([]);
  });

  it('intercepts hallucinated rupee amounts or invented APRs across en-IN, hi-IN, and mr-IN', () => {
    const locales = ['en-IN', 'hi-IN', 'mr-IN'] as const;

    for (const locale of locales) {
      const report = enforceNumericGuard({
        verdictText:
          'This loan charges 17.85% APR and your total repayment is ₹1,45,999 with ₹19,444 extra cost.',
        questions: ['Why is the fee ₹8,888?'],
        allowlist,
        offer: sample.extraction,
        calculation: calc,
        overallRisk,
        locale,
      });

      expect(report.verified).toBe(true);
      expect(report.math_verified_badge).toBe(true);
      expect(report.used_deterministic_fallback).toBe(true);
      expect(report.flagged_tokens.length).toBeGreaterThan(0);

      // Re-verify that the deterministic fallback itself contains ZERO unverified numbers
      const fallbackTokens = extractNumericTokens(
        [report.sanitized_verdict, ...report.sanitized_questions].join(' ')
      );
      expect(fallbackTokens.length).toBeGreaterThan(0);

      const recheck = enforceNumericGuard({
        verdictText: report.sanitized_verdict,
        questions: report.sanitized_questions,
        allowlist,
        offer: sample.extraction,
        calculation: calc,
        overallRisk,
        locale,
      });
      expect(recheck.used_deterministic_fallback).toBe(false);
      expect(recheck.flagged_tokens).toEqual([]);
      expect(report.sanitized_verdict).toContain('- **');
      expect(report.sanitized_verdict.split('\n').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('passes bulleted **bold** Marathi/Hindi/English responses through enforceNumericGuard cleanly', () => {
    const bulletedMarathi = [
      `- **खरा व्याजदर (APR):** **${calc.true_apr_nominal.toFixed(2)}%**`,
      '- **हातात रक्कम:** **₹९८,०००** (कपात: **₹२,०००**)',
      `- **एकूण परतफेड:** **₹${calc.total_repayment}**`,
    ].join('\n');

    const mrCheck = enforceNumericGuard({
      verdictText: bulletedMarathi,
      questions: ['KFS पत्रक मिळेल का?'],
      allowlist,
      offer: sample.extraction,
      calculation: calc,
      overallRisk,
      locale: 'mr-IN',
    });
    expect(mrCheck.verified).toBe(true);
    expect(mrCheck.used_deterministic_fallback).toBe(false);
    expect(mrCheck.flagged_tokens).toEqual([]);
    expect(mrCheck.sanitized_verdict).toContain('- **खरा व्याजदर (APR):**');
  });
});
