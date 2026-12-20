import { Router } from 'express';
import { calculateLoanAudit } from '../../shared/calculator';
import { DEFAULT_DAILY_EARNINGS_INR, DEFAULT_LOCALE } from '../../shared/constants';
import { evaluateOfferRules } from '../../shared/rulesEngine';
import { buildDemoSampleAudit } from '../../shared/samplesData';
import type { AuditScanResponse, SupportedLocale } from '../../shared/types';
import { serverConfig } from '../config';
import { safeLog } from '../security/piiScrubber';
import { meteredRateLimiter } from '../security/rateLimiter';
import {
  UploadValidationError,
  validateImagePayload,
} from '../security/uploadValidator';
import { analysisCache, sha256Hex } from '../services/cache';
import { evaluateOfferDecisions } from '../services/decisions';
import { generateGroundedVerdict } from '../services/explainer';
import { extractLoanOffer } from '../services/extractor';
import { MissingApiKeyError } from '../services/geminiClient';

export const analyzeRouter = Router();

function parseLocale(raw: unknown): SupportedLocale {
  if (raw === 'hi-IN' || raw === 'mr-IN' || raw === 'en-IN') {
    return raw;
  }
  return DEFAULT_LOCALE;
}

analyzeRouter.post('/analyze', meteredRateLimiter, async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      sampleId?: string;
      imageBase64?: string;
      locale?: string;
      dailyEarnings?: number;
      demoMode?: boolean;
    };

    const locale = parseLocale(body.locale);
    const dailyEarnings =
      typeof body.dailyEarnings === 'number' && body.dailyEarnings > 0
        ? body.dailyEarnings
        : DEFAULT_DAILY_EARNINGS_INR;

    // 1. Zero-API synthetic sample path
    if (typeof body.sampleId === 'string' && body.sampleId.trim() !== '') {
      const samplePayload = buildDemoSampleAudit(
        body.sampleId.trim(),
        locale,
        dailyEarnings
      );
      if (!samplePayload) {
        res.status(404).json({ error: `Unknown sampleId "${body.sampleId}".` });
        return;
      }
      res.status(200).json(samplePayload);
      return;
    }

    if (body.demoMode && !body.imageBase64) {
      const defaultDemo = buildDemoSampleAudit(
        'sample-1-en-flat',
        locale,
        dailyEarnings
      )!;
      res.status(200).json(defaultDemo);
      return;
    }

    if (!body.imageBase64 || typeof body.imageBase64 !== 'string') {
      res.status(400).json({
        error: 'Please provide either a sampleId or an uploaded loan offer image.',
      });
      return;
    }

    // 2. Magic-byte + <=4MB verification (Priority #3)
    const { buffer, mimeType } = validateImagePayload(body.imageBase64);
    const offerHash = sha256Hex(buffer);
    const cacheKey = `${offerHash}:${locale}`;

    // 3. SHA-256 content cache lookup
    const cachedHit = analysisCache.get(cacheKey);
    if (cachedHit) {
      const calculation = calculateLoanAudit(cachedHit.extraction, {
        dailyEarnings,
      });
      const { flags, overallRisk } = evaluateOfferRules(
        cachedHit.extraction,
        calculation
      );
      const responsePayload: AuditScanResponse = {
        offerHash,
        extraction: cachedHit.extraction,
        calculation,
        flags,
        overallRisk,
        decisionSummary: cachedHit.decisionSummary,
        verdict: cachedHit.verdict,
        numericGuard: cachedHit.numericGuard,
        cached: true,
      };
      res.status(200).json(responsePayload);
      return;
    }

    if (serverConfig.defaultDemoMode && !serverConfig.hasGeminiKey) {
      const fallbackDemo = buildDemoSampleAudit(
        'sample-1-en-flat',
        locale,
        dailyEarnings
      )!;
      res.status(200).json(fallbackDemo);
      return;
    }

    // 4. Multimodal structured extraction (gemini-4-neon)
    const extraction = await extractLoanOffer(buffer, mimeType);

    // 5. Pure deterministic math & Layer A code rules
    const calculation = calculateLoanAudit(extraction, { dailyEarnings });
    const { flags, overallRisk } = evaluateOfferRules(extraction, calculation);

    // 6. Layer B Decisions API (gemini-decision-2, circuit-protected)
    const decisionSummary = await evaluateOfferDecisions(
      buffer,
      mimeType,
      extraction
    );

    // 7. Grounded explanation + Priority #1 GeminiNumericGuard firewall
    const { verdict, numericGuard } = await generateGroundedVerdict({
      extraction,
      calculation,
      overallRisk,
      flags,
      decisionSummary,
      locale,
    });

    analysisCache.set(cacheKey, {
      extraction,
      decisionSummary,
      verdict,
      numericGuard,
    });

    const responsePayload: AuditScanResponse = {
      offerHash,
      extraction,
      calculation,
      flags,
      overallRisk,
      decisionSummary,
      verdict,
      numericGuard,
      cached: false,
    };

    res.status(200).json(responsePayload);
  } catch (err) {
    if (err instanceof UploadValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    if (err instanceof MissingApiKeyError) {
      res.status(503).json({
        error: err.message,
        demoModeSuggested: true,
      });
      return;
    }
    safeLog.error('analyze_route_error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error:
        'Could not finish analyzing the loan offer right now. Please try again with a clear photo or switch to Demo Mode.',
    });
  }
});
