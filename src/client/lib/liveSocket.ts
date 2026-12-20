import type { OfferExtraction, SupportedLocale } from '../../shared/types';
import { fetchWsSessionTicket } from './apiClient';
import { LiveAudioEngine } from './liveAudioEngine';

export interface LiveToolCardEvent {
  id: string;
  toolName: string;
  headline: string;
  formattedValue: string;
  formula: string;
}

export interface LiveSessionCallbacks {
  onStatusChange: (
    status: 'connecting' | 'live' | 'disconnected' | 'error'
  ) => void;
  onUserTranscript: (text: string) => void;
  onAdvisorTranscript: (text: string, mathVerified: boolean) => void;
  onToolCard: (card: LiveToolCardEvent) => void;
  onRmsLevel: (rms: number) => void;
  onError: (message: string, suggestFallback: boolean) => void;
}

export class LiveCounterController {
  private ws: WebSocket | null = null;
  private audio = new LiveAudioEngine();
  private closed = false;

  public async connect(params: {
    locale: SupportedLocale;
    dailyEarnings: number;
    activeExtraction?: OfferExtraction | null;
    uid?: string | null;
    callbacks: LiveSessionCallbacks;
  }): Promise<void> {
    this.closed = false;
    params.callbacks.onStatusChange('connecting');

    const { ticket } = await fetchWsSessionTicket(params.uid);
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/live?ticket=${encodeURIComponent(ticket)}`;

    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = async () => {
      if (this.closed) {
        socket.close();
        return;
      }
      socket.send(
        JSON.stringify({
          type: 'setup',
          locale: params.locale,
          dailyEarnings: params.dailyEarnings,
          activeExtraction: params.activeExtraction ?? undefined,
        })
      );

      try {
        await this.audio.startMicrophone({
          onPcm16Chunk: (pcm16Base64) => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(
                JSON.stringify({ type: 'audio_chunk', pcm16Base64 })
              );
            }
          },
          onRmsLevel: params.callbacks.onRmsLevel,
        });
      } catch {
        params.callbacks.onError(
          'Microphone permission was denied. Please enable microphone access or type/tap below.',
          true
        );
      }
    };

    socket.onmessage = (evt) => {
      if (this.closed) return;
      try {
        const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        const type = String(msg.type || '');

        if (type === 'session_ready') {
          params.callbacks.onStatusChange('live');
        } else if (type === 'audio_out' && typeof msg.pcm24Base64 === 'string') {
          this.audio.enqueuePcm24Playback(msg.pcm24Base64);
        } else if (type === 'interrupted') {
          this.audio.flushPlayback();
        } else if (type === 'transcript_in' && typeof msg.text === 'string') {
          params.callbacks.onUserTranscript(msg.text);
        } else if (type === 'transcript_out' && typeof msg.text === 'string') {
          params.callbacks.onAdvisorTranscript(
            msg.text,
            msg.mathVerified !== false
          );
        } else if (type === 'tool_card') {
          params.callbacks.onToolCard({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            toolName: String(msg.toolName || 'calculator'),
            headline: String(msg.headline || 'Verified Calculation'),
            formattedValue: String(msg.formattedValue || ''),
            formula: String(msg.formula || ''),
          });
        } else if (type === 'error') {
          params.callbacks.onError(
            String(msg.message || 'Live connection interrupted.'),
            Boolean(msg.suggestFallback)
          );
        }
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onerror = () => {
      if (!this.closed) {
        params.callbacks.onStatusChange('error');
        params.callbacks.onError(
          'Live stream connection failed. You can use Tap-to-Record Voice Fallback below.',
          true
        );
      }
    };

    socket.onclose = () => {
      this.audio.stopAll();
      if (!this.closed) {
        params.callbacks.onStatusChange('disconnected');
      }
    };
  }

  public sendGovernedJpegFrame(jpegBase64: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'video_frame', jpegBase64 }));
    }
  }

  public disconnect(): void {
    this.closed = true;
    this.audio.stopAll();
    if (this.ws) {
      try {
        this.ws.close(1000, 'User closed Live session');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}
