import { GoogleGenAI } from '@google/genai';
import { serverConfig } from '../config';
import { safeLog } from '../security/piiScrubber';

let standardClient: GoogleGenAI | null = null;
let betaClient: GoogleGenAI | null = null;

export class MissingApiKeyError extends Error {
  constructor() {
    super(
      'GEMINI_API_KEY is not configured on the server. Enable Demo Mode or add GEMINI_API_KEY to .env.'
    );
    this.name = 'MissingApiKeyError';
  }
}

export function getGenAiStandard(): GoogleGenAI {
  if (!serverConfig.hasGeminiKey) {
    throw new MissingApiKeyError();
  }
  if (!standardClient) {
    standardClient = new GoogleGenAI({
      apiKey: serverConfig.geminiApiKey,
    });
  }
  return standardClient;
}

export function getGenAiBeta(): GoogleGenAI {
  if (!serverConfig.hasGeminiKey) {
    throw new MissingApiKeyError();
  }
  if (!betaClient) {
    betaClient = new GoogleGenAI({
      apiKey: serverConfig.geminiApiKey,
      httpOptions: {
        apiVersion: serverConfig.models.betaApiVersion,
      },
    });
  }
  return betaClient;
}

function isRetryableTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; code?: number | string; message?: string };
  const status = Number(anyErr.status || anyErr.code || 0);
  if (status === 429 || status === 503 || status === 502 || status === 504) {
    return true;
  }
  const msg = String(anyErr.message || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

export interface BackoffOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  operationName?: string;
}

export async function withExponentialBackoff<T>(
  operation: () => Promise<T>,
  opts: BackoffOptions = {}
): Promise<T> {
  const maxRetries = opts.maxRetries ?? 2;
  const baseDelayMs = opts.baseDelayMs ?? 800;
  const maxDelayMs = opts.maxDelayMs ?? 5000;
  const operationName = opts.operationName ?? 'gemini_call';

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isRetryableTransientError(err)) {
        throw err;
      }
      const expDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
      const jitterMs = Math.floor(Math.random() * 400);
      const waitMs = expDelay + jitterMs;
      safeLog.warn('gemini_transient_backoff', {
        operationName,
        attempt: attempt + 1,
        waitMs,
      });
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  throw lastError;
}
