const AADHAAR_REGEX = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const PAN_REGEX = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g;
const INDIAN_PHONE_REGEX = /(?:\+91[\s-]?)?(?<![0-9])[6-9]\d{9}\b/g;

const BINARY_FIELD_NAMES = new Set([
  'imageBase64',
  'audioBase64',
  'frameBase64',
  'rawImage',
]);

export function scrubPiiString(value: string): string {
  return value
    .replace(AADHAAR_REGEX, '[REDACTED_AADHAAR]')
    .replace(PAN_REGEX, '[REDACTED_PAN]')
    .replace(INDIAN_PHONE_REGEX, '[REDACTED_PHONE]');
}

export function scrubPiiValue(input: unknown, depth = 0): unknown {
  if (depth > 5) {
    return '[MAX_DEPTH]';
  }
  if (typeof input === 'string') {
    if (input.startsWith('data:image/') || input.startsWith('data:audio/')) {
      return `[BINARY_OMITTED:${input.length}chars]`;
    }
    return scrubPiiString(input);
  }
  if (Array.isArray(input)) {
    return input.map((item) => scrubPiiValue(item, depth + 1));
  }
  if (input !== null && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (BINARY_FIELD_NAMES.has(key) && typeof val === 'string') {
        out[key] = `[BINARY_OMITTED:${val.length}chars]`;
      } else if (
        key.toLowerCase().includes('apikey') ||
        key.toLowerCase().includes('secret')
      ) {
        out[key] = '[REDACTED_SECRET]';
      } else {
        out[key] = scrubPiiValue(val, depth + 1);
      }
    }
    return out;
  }
  return input;
}

export function scrubPii(input: unknown): string {
  if (typeof input === 'string') {
    return scrubPiiString(input);
  }
  try {
    return JSON.stringify(scrubPiiValue(input));
  } catch {
    return '[UNSERIALIZABLE_LOG_PAYLOAD]';
  }
}

export const safeLog = {
  info(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      severity: 'INFO',
      message: scrubPiiString(message),
      ...(meta ? { meta: scrubPiiValue(meta) } : {}),
      ts: new Date().toISOString(),
    };
    console.log(JSON.stringify(entry));
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      severity: 'WARNING',
      message: scrubPiiString(message),
      ...(meta ? { meta: scrubPiiValue(meta) } : {}),
      ts: new Date().toISOString(),
    };
    console.warn(JSON.stringify(entry));
  },
  error(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      severity: 'ERROR',
      message: scrubPiiString(message),
      ...(meta ? { meta: scrubPiiValue(meta) } : {}),
      ts: new Date().toISOString(),
    };
    console.error(JSON.stringify(entry));
  },
};
