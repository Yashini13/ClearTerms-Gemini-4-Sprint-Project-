import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

export type NodeEnv = 'development' | 'production' | 'test';

function resolveNodeEnv(raw?: string): NodeEnv {
  if (raw === 'production' || raw === 'test') {
    return raw;
  }
  return 'development';
}

function resolveHmacSecret(nodeEnv: NodeEnv, rawSecret?: string): string {
  const trimmed = (rawSecret ?? '').trim();
  const isPlaceholder =
    trimmed === '' ||
    trimmed === 'replace_with_32_plus_char_random_secret_in_production';

  if (nodeEnv === 'production') {
    if (isPlaceholder || trimmed.length < 32) {
      throw new Error(
        '[ClearTerms Config] FATAL: HMAC_SIGNING_SECRET must be set to a random 32+ character secret in production.'
      );
    }
    return trimmed;
  }

  if (!isPlaceholder && trimmed.length >= 16) {
    return trimmed;
  }

  return crypto.randomBytes(32).toString('hex');
}

const nodeEnv = resolveNodeEnv(process.env.NODE_ENV);
const rawGeminiKey = (process.env.GEMINI_API_KEY ?? '').trim();
const hasValidGeminiKey =
  rawGeminiKey.length > 0 &&
  rawGeminiKey !== 'your_paid_or_credited_gemini_api_key_here';

export interface FirebaseWebConfig {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly projectId: string;
  readonly storageBucket: string;
  readonly messagingSenderId: string;
  readonly appId: string;
  readonly databaseId: string;
}

const fbApiKey = (process.env.VITE_FIREBASE_API_KEY ?? '').trim();
const fbAuthDomain = (process.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim();
const fbProjectId = (process.env.VITE_FIREBASE_PROJECT_ID ?? '').trim();
const fbStorageBucket = (process.env.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim();
const fbMessagingSenderId = (
  process.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? ''
).trim();
const fbAppId = (process.env.VITE_FIREBASE_APP_ID ?? '').trim();
const fbDatabaseId = (
  process.env.VITE_FIREBASE_DATABASE_ID || '(default)'
).trim();

const hasFirebaseWebConfig = Boolean(fbApiKey && fbProjectId && fbAppId);

export interface ServerConfig {
  readonly port: number;
  readonly nodeEnv: NodeEnv;
  readonly geminiApiKey: string;
  readonly hasGeminiKey: boolean;
  readonly hmacSigningSecret: string;
  readonly models: {
    readonly extraction: string;
    readonly explanation: string;
    readonly decision: string;
    readonly live: string;
    readonly tts: string;
    readonly betaApiVersion: string;
  };
  readonly defaultDemoMode: boolean;
  readonly cacheMaxEntries: number;
  readonly maxUploadBytes: number;
  readonly region: string;
  readonly hasFirebaseWebConfig: boolean;
  readonly firebaseWebConfig: FirebaseWebConfig | null;
}

export const serverConfig: ServerConfig = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv,
  geminiApiKey: hasValidGeminiKey ? rawGeminiKey : '',
  hasGeminiKey: hasValidGeminiKey,
  hmacSigningSecret: resolveHmacSecret(nodeEnv, process.env.HMAC_SIGNING_SECRET),
  models: {
    extraction: (process.env.GEMINI_EXTRACTION_MODEL || 'gemini-4-neon').trim(),
    explanation: (process.env.GEMINI_EXPLANATION_MODEL || 'gemini-4-neon').trim(),
    decision: (process.env.GEMINI_DECISION_MODEL || 'gemini-decision-2').trim(),
    live: (process.env.GEMINI_LIVE_MODEL || 'gemini-4-live').trim(),
    tts: (process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts').trim(),
    betaApiVersion: (process.env.GEMINI_BETA_API_VERSION || 'v1beta').trim(),
  },
  defaultDemoMode: process.env.DEFAULT_DEMO_MODE === 'true',
  cacheMaxEntries: Math.max(10, Number(process.env.CACHE_MAX_ENTRIES) || 200),
  maxUploadBytes: 4 * 1024 * 1024, // 4 MB decoded binary cap
  region: (process.env.GCP_REGION || 'asia-south1').trim(),
  hasFirebaseWebConfig,
  firebaseWebConfig: hasFirebaseWebConfig
    ? {
        apiKey: fbApiKey,
        authDomain: fbAuthDomain,
        projectId: fbProjectId,
        storageBucket: fbStorageBucket,
        messagingSenderId: fbMessagingSenderId,
        appId: fbAppId,
        databaseId: fbDatabaseId || '(default)',
      }
    : null,
};
