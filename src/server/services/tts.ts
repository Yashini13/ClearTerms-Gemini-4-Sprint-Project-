import { Modality } from '@google/genai';
import type { SupportedLocale } from '../../shared/types';
import { serverConfig } from '../config';
import { ttsCircuitBreaker } from '../security/circuitBreaker';
import { sha256Hex, ttsCache } from './cache';
import { getGenAiBeta, withExponentialBackoff } from './geminiClient';

/**
 * Prepends a standard 44-byte RIFF/WAVE header around raw linear PCM bytes
 * (24kHz, 16-bit signed little-endian mono by default) so all browsers play
 * Gemini TTS audio natively via <audio> / AudioContext.
 */
export function pcmToWavBuffer(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  // If already RIFF....WAVE, return verbatim
  if (
    pcmBuffer.length >= 12 &&
    pcmBuffer[0] === 0x52 &&
    pcmBuffer[1] === 0x49 &&
    pcmBuffer[2] === 0x46 &&
    pcmBuffer[3] === 0x46 &&
    pcmBuffer[8] === 0x57 &&
    pcmBuffer[9] === 0x41 &&
    pcmBuffer[10] === 0x56 &&
    pcmBuffer[11] === 0x45
  ) {
    return pcmBuffer;
  }

  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (Linear PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

const VOICE_BY_LOCALE: Record<SupportedLocale, string> = {
  'en-IN': 'Kore',
  'hi-IN': 'Aoede',
  'mr-IN': 'Aoede',
};

export async function synthesizeVerdictSpeech(
  text: string,
  locale: SupportedLocale
): Promise<{ wavBuffer: Buffer; cached: boolean }> {
  const normalizedText = text.trim().replace(/\s+/g, ' ');
  const cacheKey = sha256Hex(`${locale}:${normalizedText}`);

  const hit = ttsCache.get(cacheKey);
  if (hit) {
    return { wavBuffer: hit, cached: true };
  }

  const wavBuffer = await ttsCircuitBreaker.execute(async () => {
    const ai = getGenAiBeta();
    const voiceName = VOICE_BY_LOCALE[locale] || 'Kore';

    const response = await withExponentialBackoff(
      () =>
        ai.models.generateContent({
          model: serverConfig.models.tts,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Read this loan audit summary aloud clearly, calmly, and naturally in ${locale}:\n${normalizedText}`,
                },
              ],
            },
          ],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
          },
        }),
      { operationName: 'synthesizeVerdictSpeech', maxRetries: 1 }
    );

    const inlineData =
      response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)
        ?.inlineData;

    if (!inlineData?.data) {
      throw new Error('TTS model returned no audio bytes.');
    }

    const rawBytes = Buffer.from(inlineData.data, 'base64');
    // Parse rate=NNNNN if specified in mimeType (defaults to 24000 Hz)
    const rateMatch = /rate=(\d+)/i.exec(inlineData.mimeType || '');
    const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;

    return pcmToWavBuffer(rawBytes, sampleRate, 1, 16);
  });

  ttsCache.set(cacheKey, wavBuffer);
  return { wavBuffer, cached: false };
}
