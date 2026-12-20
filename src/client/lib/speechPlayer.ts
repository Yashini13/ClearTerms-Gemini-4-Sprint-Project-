import type { SupportedLocale } from '../../shared/types';
import { stripMarkdownForSpeech } from '../components/layout/FormattedBulletText';

export type SpeechPlayerState = 'idle' | 'loading' | 'playing' | 'error';

const clientAudioBlobCache = new Map<string, string>();

let currentAudioElement: HTMLAudioElement | null = null;

function stopBrowserSpeechSynthesis(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}

export function stopActiveSpeech(): void {
  if (currentAudioElement) {
    currentAudioElement.pause();
    currentAudioElement.currentTime = 0;
    currentAudioElement = null;
  }
  stopBrowserSpeechSynthesis();
}

function playViaBrowserSpeechSynthesis(
  text: string,
  locale: SupportedLocale,
  onStateChange: (state: SpeechPlayerState) => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onStateChange('error');
    return;
  }

  stopBrowserSpeechSynthesis();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = locale;
  utterance.rate = 0.96;

  const voices = window.speechSynthesis.getVoices();
  const langPrefix = locale.split('-')[0].toLowerCase();
  const exactVoice =
    voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
    (locale === 'mr-IN'
      ? voices.find((v) => v.lang.toLowerCase().startsWith('hi'))
      : undefined);

  if (exactVoice) {
    utterance.voice = exactVoice;
  }

  utterance.onstart = () => onStateChange('playing');
  utterance.onend = () => onStateChange('idle');
  utterance.onerror = () => onStateChange('idle');

  onStateChange('playing');
  window.speechSynthesis.speak(utterance);
}

export async function playSpokenVerdict(params: {
  text: string;
  locale: SupportedLocale;
  demoMode?: boolean;
  onStateChange: (state: SpeechPlayerState) => void;
}): Promise<void> {
  const { text, locale, demoMode, onStateChange } = params;
  const cleanText = stripMarkdownForSpeech(text);
  if (!cleanText) return;

  stopActiveSpeech();

  const cacheKey = `${locale}:${cleanText}`;
  const cachedUrl = clientAudioBlobCache.get(cacheKey);
  if (cachedUrl) {
    const audio = new Audio(cachedUrl);
    currentAudioElement = audio;
    audio.onended = () => onStateChange('idle');
    audio.onerror = () =>
      playViaBrowserSpeechSynthesis(cleanText, locale, onStateChange);
    onStateChange('playing');
    await audio.play().catch(() => {
      playViaBrowserSpeechSynthesis(cleanText, locale, onStateChange);
    });
    return;
  }

  if (demoMode || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    playViaBrowserSpeechSynthesis(cleanText, locale, onStateChange);
    return;
  }

  onStateChange('loading');

  try {
    const res = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText, locale }),
    });

    if (
      !res.ok ||
      !(res.headers.get('content-type') || '').includes('audio/')
    ) {
      playViaBrowserSpeechSynthesis(cleanText, locale, onStateChange);
      return;
    }

    const wavBlob = await res.blob();
    const objectUrl = URL.createObjectURL(wavBlob);
    clientAudioBlobCache.set(cacheKey, objectUrl);

    const audio = new Audio(objectUrl);
    currentAudioElement = audio;
    audio.onended = () => onStateChange('idle');
    audio.onerror = () =>
      playViaBrowserSpeechSynthesis(cleanText, locale, onStateChange);

    onStateChange('playing');
    await audio.play();
  } catch {
    playViaBrowserSpeechSynthesis(cleanText, locale, onStateChange);
  }
}
