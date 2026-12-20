import { Router } from 'express';
import { DEFAULT_LOCALE } from '../../shared/constants';
import type { SupportedLocale } from '../../shared/types';
import { serverConfig } from '../config';
import { CircuitOpenError } from '../security/circuitBreaker';
import { safeLog } from '../security/piiScrubber';
import { meteredRateLimiter } from '../security/rateLimiter';
import { MissingApiKeyError } from '../services/geminiClient';
import { synthesizeVerdictSpeech } from '../services/tts';

export const speakRouter = Router();

speakRouter.post('/speak', meteredRateLimiter, async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      text?: string;
      locale?: string;
    };

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Missing text to synthesize.' });
      return;
    }
    if (text.length > 1400) {
      res
        .status(400)
        .json({ error: 'Text exceeds 1,400 character narration limit.' });
      return;
    }

    const locale: SupportedLocale =
      body.locale === 'hi-IN' ||
      body.locale === 'mr-IN' ||
      body.locale === 'en-IN'
        ? body.locale
        : DEFAULT_LOCALE;

    if (!serverConfig.hasGeminiKey) {
      res.status(503).json({
        fallback: 'speechSynthesis',
        reason: 'GEMINI_API_KEY not set; using browser speechSynthesis.',
      });
      return;
    }

    const { wavBuffer, cached } = await synthesizeVerdictSpeech(text, locale);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('X-ClearTerms-TTS-Cached', cached ? '1' : '0');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.status(200).send(wavBuffer);
  } catch (err) {
    if (err instanceof CircuitOpenError || err instanceof MissingApiKeyError) {
      res.status(503).json({
        fallback: 'speechSynthesis',
        reason: err.message,
      });
      return;
    }
    safeLog.warn('speak_route_fallback', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(503).json({
      fallback: 'speechSynthesis',
      reason: 'Server TTS unavailable; fall back to browser voice.',
    });
  }
});
