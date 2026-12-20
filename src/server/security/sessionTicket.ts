import crypto from 'node:crypto';
import type { CounterPromiseReceiptPayload } from '../../shared/types';
import { serverConfig } from '../config';

export const WS_TICKET_TTL_MS = 120_000; // 120 seconds
export const LIVE_MAX_SESSION_SECONDS = 180; // 3 minutes hard cap per ticket

interface WsTicketPayload {
  nonce: string;
  ipHash: string;
  origin: string;
  iat: number;
  exp: number;
}

const consumedNonces = new Map<string, number>();

function cleanupConsumedNonces(nowMs: number): void {
  if (consumedNonces.size < 250) return;
  for (const [nonce, exp] of consumedNonces.entries()) {
    if (exp <= nowMs) {
      consumedNonces.delete(nonce);
    }
  }
}

function hashIp(ip: string): string {
  return crypto
    .createHash('sha256')
    .update(`${ip}:${serverConfig.hmacSigningSecret.slice(0, 8)}`)
    .digest('hex')
    .slice(0, 16);
}

function signHmacBase64Url(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function timingSafeVerify(
  payloadB64: string,
  providedSigB64: string,
  secret: string
): boolean {
  const expectedSig = signHmacBase64Url(payloadB64, secret);
  const a = Buffer.from(expectedSig, 'utf8');
  const b = Buffer.from(providedSigB64, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function issueWsTicket(params: {
  clientIp: string;
  origin: string;
  nowMs?: number;
  secret?: string;
}): { ticket: string; expiresAt: number; maxSessionSeconds: number } {
  const now = params.nowMs ?? Date.now();
  const secret = params.secret ?? serverConfig.hmacSigningSecret;
  const expiresAt = now + WS_TICKET_TTL_MS;

  const payload: WsTicketPayload = {
    nonce: crypto.randomBytes(16).toString('hex'),
    ipHash: hashIp(params.clientIp || 'unknown'),
    origin: (params.origin || '').trim().toLowerCase(),
    iat: now,
    exp: expiresAt,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sigB64 = signHmacBase64Url(payloadB64, secret);

  return {
    ticket: `${payloadB64}.${sigB64}`,
    expiresAt,
    maxSessionSeconds: LIVE_MAX_SESSION_SECONDS,
  };
}

export function consumeWsTicket(params: {
  ticket: string;
  clientIp: string;
  origin: string;
  nowMs?: number;
  secret?: string;
}): { valid: boolean; reason?: string } {
  const now = params.nowMs ?? Date.now();
  const secret = params.secret ?? serverConfig.hmacSigningSecret;
  cleanupConsumedNonces(now);

  if (!params.ticket || typeof params.ticket !== 'string') {
    return { valid: false, reason: 'Missing session ticket.' };
  }

  const parts = params.ticket.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'Malformed session ticket.' };
  }

  const [payloadB64, sigB64] = parts;
  if (!timingSafeVerify(payloadB64, sigB64, secret)) {
    return { valid: false, reason: 'Invalid session ticket signature.' };
  }

  let parsed: WsTicketPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as WsTicketPayload;
  } catch {
    return { valid: false, reason: 'Corrupted ticket payload.' };
  }

  if (!parsed.exp || now > parsed.exp) {
    return { valid: false, reason: 'Session ticket expired.' };
  }

  const normalizedOrigin = (params.origin || '').trim().toLowerCase();
  if (parsed.origin && normalizedOrigin && parsed.origin !== normalizedOrigin) {
    return { valid: false, reason: 'Session ticket origin mismatch.' };
  }

  if (consumedNonces.has(parsed.nonce)) {
    return { valid: false, reason: 'Session ticket already used.' };
  }

  consumedNonces.set(parsed.nonce, parsed.exp);
  return { valid: true };
}

function canonicalizeReceiptPayload(
  input: CounterPromiseReceiptPayload
): CounterPromiseReceiptPayload {
  return {
    v: 1,
    offerHash: String(input.offerHash).slice(0, 128),
    lenderName: String(input.lenderName || 'Unspecified Lender').slice(0, 120),
    sanctioned: Math.round(Number(input.sanctioned) * 100) / 100,
    promisedNetDisbursal:
      Math.round(Number(input.promisedNetDisbursal) * 100) / 100,
    trueApr: Math.round(Number(input.trueApr) * 100) / 100,
    emi: Math.round(Number(input.emi) * 100) / 100,
    tenureMonths: Math.round(Number(input.tenureMonths)),
    riskLevel:
      input.riskLevel === 'red' ||
      input.riskLevel === 'yellow' ||
      input.riskLevel === 'green'
        ? input.riskLevel
        : 'yellow',
    ts: Math.round(Number(input.ts) || Date.now()),
  };
}

export function signCounterReceipt(
  input: CounterPromiseReceiptPayload,
  secret = serverConfig.hmacSigningSecret
): {
  token: string;
  signedAt: number;
  payload: CounterPromiseReceiptPayload;
} {
  const canonical = canonicalizeReceiptPayload(input);
  const payloadB64 = Buffer.from(JSON.stringify(canonical), 'utf8').toString(
    'base64url'
  );
  const sigB64 = signHmacBase64Url(payloadB64, secret);
  return {
    token: `${payloadB64}.${sigB64}`,
    signedAt: canonical.ts,
    payload: canonical,
  };
}

export function verifyCounterReceipt(
  token: string,
  secret = serverConfig.hmacSigningSecret
): {
  valid: boolean;
  payload?: CounterPromiseReceiptPayload;
  error?: string;
} {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Missing receipt token.' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: 'Malformed receipt token format.' };
  }

  const [payloadB64, sigB64] = parts;
  if (!timingSafeVerify(payloadB64, sigB64, secret)) {
    return {
      valid: false,
      error: 'Signature mismatch — receipt data appears altered.',
    };
  }

  try {
    const raw = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as CounterPromiseReceiptPayload;
    if (raw.v !== 1 || typeof raw.promisedNetDisbursal !== 'number') {
      return { valid: false, error: 'Unsupported receipt schema version.' };
    }
    return { valid: true, payload: canonicalizeReceiptPayload(raw) };
  } catch {
    return { valid: false, error: 'Failed to decode receipt payload.' };
  }
}
