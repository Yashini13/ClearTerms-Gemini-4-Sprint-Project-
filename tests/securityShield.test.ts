import { describe, expect, it } from 'vitest';
import {
  CircuitBreaker,
  CircuitOpenError,
} from '../src/server/security/circuitBreaker';
import { scrubPii, scrubPiiString } from '../src/server/security/piiScrubber';
import { TokenBucketLimiter } from '../src/server/security/rateLimiter';
import {
  consumeWsTicket,
  issueWsTicket,
  signCounterReceipt,
  verifyCounterReceipt,
} from '../src/server/security/sessionTicket';
import {
  UploadValidationError,
  validateAudioPayload,
  validateImagePayload,
} from '../src/server/security/uploadValidator';
import { pcmToWavBuffer } from '../src/server/services/tts';

describe('securityShield.test.ts — Priority #3 & #4 Security Controls', () => {
  it('redacts Indian Aadhaar, PAN, phone numbers, and binary fields while preserving rupee amounts', () => {
    const raw =
      'Borrower Aadhaar 4589 2211 9900, PAN ABCDE1234F, Phone +91 9876543210, Loan ₹1,00,000';
    const scrubbed = scrubPiiString(raw);
    expect(scrubbed).toContain('[REDACTED_AADHAAR]');
    expect(scrubbed).toContain('[REDACTED_PAN]');
    expect(scrubbed).toContain('[REDACTED_PHONE]');
    expect(scrubbed).toContain('₹1,00,000');

    const objJson = scrubPii({
      imageBase64: 'A'.repeat(500),
      geminiApiKey: 'secret-value',
      amount: 50000,
    });
    expect(objJson).toContain('[BINARY_OMITTED:500chars]');
    expect(objJson).toContain('[REDACTED_SECRET]');
    expect(objJson).not.toContain('secret-value');
  });

  it('validates genuine JPEG, PNG, WebP, and WAV magic bytes and rejects fake/oversized files', () => {
    const validJpeg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(20, 0x11),
    ]);
    expect(validateImagePayload(validJpeg.toString('base64')).mimeType).toBe(
      'image/jpeg'
    );

    const validPng = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(20, 0x22),
    ]);
    expect(
      validateImagePayload(`data:image/png;base64,${validPng.toString('base64')}`)
        .mimeType
    ).toBe('image/png');

    const validWebp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.alloc(4, 0),
      Buffer.from('WEBP', 'ascii'),
      Buffer.alloc(12, 0),
    ]);
    expect(validateImagePayload(validWebp).mimeType).toBe('image/webp');

    const fakeHtml = Buffer.from('<html><body>not an image</body></html>', 'utf8');
    expect(() => validateImagePayload(fakeHtml)).toThrow(UploadValidationError);

    const oversized = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(1024, 0),
    ]);
    expect(() => validateImagePayload(oversized, 512)).toThrow(
      UploadValidationError
    );

    const wav = pcmToWavBuffer(Buffer.alloc(480, 0), 24000);
    expect(validateAudioPayload(wav).mimeType).toBe('audio/wav');
  });

  it('enforces HMAC WS session ticket TTL, origin binding, and single-use replay protection', () => {
    const secret = 'test-hmac-secret-at-least-32-characters-long!!';
    const t0 = 1_700_000_000_000;
    const issued = issueWsTicket({
      clientIp: '203.0.113.10',
      origin: 'https://clearterms.run.app',
      nowMs: t0,
      secret,
    });

    // Wrong origin rejected
    const wrongOrigin = consumeWsTicket({
      ticket: issued.ticket,
      clientIp: '203.0.113.10',
      origin: 'https://evil.example.com',
      nowMs: t0 + 1000,
      secret,
    });
    expect(wrongOrigin.valid).toBe(false);

    // Expired ticket rejected
    const expired = consumeWsTicket({
      ticket: issued.ticket,
      clientIp: '203.0.113.10',
      origin: 'https://clearterms.run.app',
      nowMs: t0 + 125_000,
      secret,
    });
    expect(expired.valid).toBe(false);

    // First valid consumption succeeds
    const firstUse = consumeWsTicket({
      ticket: issued.ticket,
      clientIp: '203.0.113.10',
      origin: 'https://clearterms.run.app',
      nowMs: t0 + 5_000,
      secret,
    });
    expect(firstUse.valid).toBe(true);

    // Replay of same ticket fails immediately
    const replay = consumeWsTicket({
      ticket: issued.ticket,
      clientIp: '203.0.113.10',
      origin: 'https://clearterms.run.app',
      nowMs: t0 + 6_000,
      secret,
    });
    expect(replay.valid).toBe(false);
  });

  it('trips CircuitBreaker open after consecutive failures and recovers after cooldown', async () => {
    const breaker = new CircuitBreaker({
      name: 'test-upstream',
      failureThreshold: 3,
      cooldownMs: 10_000,
    });

    for (let i = 0; i < 3; i++) {
      await expect(
        breaker.execute(async () => {
          throw new Error('429 quota');
        })
      ).rejects.toThrow('429 quota');
    }

    expect(breaker.getState()).toBe('OPEN');
    await expect(breaker.execute(async () => 'ok')).rejects.toThrow(
      CircuitOpenError
    );

    // Simulate cooldown elapsed
    const futureMs = Date.now() + 11_000;
    expect(breaker.getState(futureMs)).toBe('HALF_OPEN');
    const recovered = await breaker.execute(async () => 'recovered', futureMs);
    expect(recovered).toBe('recovered');
    expect(breaker.getState()).toBe('CLOSED');
  });

  it('enforces token-bucket rate limiting accurately', () => {
    const limiter = new TokenBucketLimiter({
      bucketName: 'test',
      capacity: 2,
      refillPerMinute: 60,
    });
    expect(limiter.consume('ip1', 1000).allowed).toBe(true);
    expect(limiter.consume('ip1', 1000).allowed).toBe(true);
    const blocked = limiter.consume('ip1', 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    // Refills 1 token after 1000ms
    expect(limiter.consume('ip1', 2100).allowed).toBe(true);
  });

  it('signs Counter Promise receipts and rejects 1-rupee tampering via timingSafeEqual', () => {
    const secret = 'receipt-secret-key-at-least-32-chars-long-1234';
    const signed = signCounterReceipt(
      {
        v: 1,
        offerHash: 'sha256_demo_offer',
        lenderName: 'QuickKhata (Fictional)',
        sanctioned: 100000,
        promisedNetDisbursal: 98000,
        trueApr: 25.43,
        emi: 9333,
        tenureMonths: 12,
        riskLevel: 'red',
        ts: 1700000000000,
      },
      secret
    );

    const verified = verifyCounterReceipt(signed.token, secret);
    expect(verified.valid).toBe(true);
    expect(verified.payload?.promisedNetDisbursal).toBe(98000);

    // Tamper 98000 -> 98001 inside payload while keeping original signature
    const [, origSig] = signed.token.split('.');
    const tamperedPayloadB64 = Buffer.from(
      JSON.stringify({
        ...signed.payload,
        promisedNetDisbursal: 98001,
      }),
      'utf8'
    ).toString('base64url');

    const tamperedCheck = verifyCounterReceipt(
      `${tamperedPayloadB64}.${origSig}`,
      secret
    );
    expect(tamperedCheck.valid).toBe(false);
  });
});
