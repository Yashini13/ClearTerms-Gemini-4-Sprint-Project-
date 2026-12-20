import { serverConfig } from '../config';

export type VerifiedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type VerifiedAudioMime = 'audio/wav' | 'audio/webm' | 'audio/ogg';

export class UploadValidationError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'UploadValidationError';
    this.statusCode = statusCode;
  }
}

function decodeInputToBuffer(base64OrBuffer: string | Buffer): Buffer {
  if (Buffer.isBuffer(base64OrBuffer)) {
    return base64OrBuffer;
  }
  if (typeof base64OrBuffer !== 'string' || base64OrBuffer.trim() === '') {
    throw new UploadValidationError('Empty upload payload.', 400);
  }
  const stripped = base64OrBuffer.replace(/^data:[^;]+;base64,/i, '').trim();
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(stripped)) {
    throw new UploadValidationError('Malformed base64 encoding.', 400);
  }
  return Buffer.from(stripped, 'base64');
}

export function validateImagePayload(
  base64OrBuffer: string | Buffer,
  maxBytes = serverConfig.maxUploadBytes
): { buffer: Buffer; mimeType: VerifiedImageMime } {
  const buffer = decodeInputToBuffer(base64OrBuffer);

  if (buffer.length === 0) {
    throw new UploadValidationError('Uploaded image is empty.', 400);
  }
  if (buffer.length > maxBytes) {
    throw new UploadValidationError(
      `Image exceeds maximum size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      413
    );
  }
  if (buffer.length < 12) {
    throw new UploadValidationError(
      'File is too small to be a valid JPEG, PNG, or WebP image.',
      400
    );
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { buffer, mimeType: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { buffer, mimeType: 'image/png' };
  }

  // WebP: "RIFF" (52 49 46 46) at 0..3 and "WEBP" (57 45 42 50) at 8..11
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { buffer, mimeType: 'image/webp' };
  }

  throw new UploadValidationError(
    'Unsupported image file signature. Please upload a valid JPEG, PNG, or WebP image.',
    400
  );
}

export function validateAudioPayload(
  base64OrBuffer: string | Buffer,
  maxBytes = serverConfig.maxUploadBytes
): { buffer: Buffer; mimeType: VerifiedAudioMime } {
  const buffer = decodeInputToBuffer(base64OrBuffer);

  if (buffer.length < 12) {
    throw new UploadValidationError('Audio clip is empty or truncated.', 400);
  }
  if (buffer.length > maxBytes) {
    throw new UploadValidationError(
      `Audio clip exceeds maximum size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      413
    );
  }

  // WAV: "RIFF" .... "WAVE"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x41 &&
    buffer[10] === 0x56 &&
    buffer[11] === 0x45
  ) {
    return { buffer, mimeType: 'audio/wav' };
  }

  // WebM / Matroska EBML: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { buffer, mimeType: 'audio/webm' };
  }

  // Ogg: "OggS" (4F 67 67 53)
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return { buffer, mimeType: 'audio/ogg' };
  }

  throw new UploadValidationError(
    'Unsupported audio container. Expected WAV, WebM, or Ogg.',
    400
  );
}
