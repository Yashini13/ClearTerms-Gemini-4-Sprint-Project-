import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Loader2,
  Mic,
  PhoneOff,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AuditScanResponse,
  SupportedLocale,
} from '../../../shared/types';
import { useI18n } from '../../i18n';
import { sendLiveFallbackRequest } from '../../lib/apiClient';
import {
  LiveCounterController,
  type LiveToolCardEvent,
} from '../../lib/liveSocket';
import {
  LiveVisionGovernor,
  captureGovernedVideoFrame,
  type VisionGovernorTelemetry,
} from '../../lib/liveVisionGovernor';
import {
  playSpokenVerdict,
  stopActiveSpeech,
} from '../../lib/speechPlayer';
import { FormattedBulletText } from '../layout/FormattedBulletText';

export interface LiveAdvisorViewProps {
  activeScan: AuditScanResponse | null;
  locale: SupportedLocale;
  dailyEarnings: number;
  demoMode: boolean;
  uid?: string | null;
}

export function LiveAdvisorView({
  activeScan,
  locale,
  dailyEarnings,
  demoMode,
  uid,
}: LiveAdvisorViewProps) {
  const { t, formatPercent } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const controllerRef = useRef<LiveCounterController | null>(null);
  const governorRef = useRef(new LiveVisionGovernor());
  const smallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const inlineAudioRef = useRef<HTMLAudioElement | null>(null);

  const [status, setStatus] = useState<
    'idle' | 'connecting' | 'live' | 'disconnected' | 'error'
  >('idle');
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [rmsLevel, setRmsLevel] = useState(0);
  const [userCaption, setUserCaption] = useState('');
  const [advisorCaption, setAdvisorCaption] = useState('');
  const [advisorBullets, setAdvisorBullets] = useState<string[]>([]);
  const [mathVerified, setMathVerified] = useState(true);
  const [toolCards, setToolCards] = useState<LiveToolCardEvent[]>([]);
  const [visionStats, setVisionStats] =
    useState<VisionGovernorTelemetry | null>(null);
  const [blurHint, setBlurHint] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fallback recorder / text question state
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [fallbackTextQuestion, setFallbackTextQuestion] = useState('');

  const stopCameraTracks = () => {
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) {
        track.stop();
      }
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    smallCanvasRef.current = document.createElement('canvas');
    fullCanvasRef.current = document.createElement('canvas');

    return () => {
      controllerRef.current?.disconnect();
      stopCameraTracks();
      if (inlineAudioRef.current) {
        inlineAudioRef.current.pause();
        inlineAudioRef.current = null;
      }
      stopActiveSpeech();
    };
  }, []);

  // Periodic <= 1 FPS governed frame sampling while live & camera enabled
  useEffect(() => {
    if (status !== 'live' || !cameraEnabled) return;

    const interval = window.setInterval(() => {
      if (
        !videoRef.current ||
        !smallCanvasRef.current ||
        !fullCanvasRef.current ||
        !controllerRef.current
      ) {
        return;
      }

      const { decision, jpegBase64, telemetry } = captureGovernedVideoFrame(
        videoRef.current,
        governorRef.current,
        smallCanvasRef.current,
        fullCanvasRef.current,
        false
      );

      setVisionStats(telemetry);
      setBlurHint(decision.reason === 'blurry');

      if (decision.shouldSend && jpegBase64) {
        controllerRef.current.sendGovernedJpegFrame(jpegBase64);
      }
    }, 1050);

    return () => window.clearInterval(interval);
  }, [status, cameraEnabled]);

  const startLiveSession = async () => {
    setErrorMsg(null);
    governorRef.current.reset();

    if (cameraEnabled) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 } },
          audio: false,
        });
        cameraStreamRef.current = camStream;
        if (videoRef.current) {
          videoRef.current.srcObject = camStream;
        }
      } catch {
        setCameraEnabled(false);
      }
    }

    const ctrl = new LiveCounterController();
    controllerRef.current = ctrl;

    try {
      await ctrl.connect({
        locale,
        dailyEarnings,
        activeExtraction: activeScan?.extraction ?? null,
        uid,
        callbacks: {
          onStatusChange: (next) => setStatus(next),
          onUserTranscript: (txt) => setUserCaption(txt),
          onAdvisorTranscript: (txt, verified) => {
            setAdvisorCaption(txt);
            setAdvisorBullets([]);
            setMathVerified(verified);
          },
          onToolCard: (card) =>
            setToolCards((prev) => [card, ...prev].slice(0, 4)),
          onRmsLevel: (rms) => setRmsLevel(rms),
          onError: (msg) => setErrorMsg(msg),
        },
      });
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not start Live session. Use Tap-to-Record below.'
      );
    }
  };

  const stopLiveSession = () => {
    controllerRef.current?.disconnect();
    controllerRef.current = null;
    stopCameraTracks();
    setStatus('idle');
    setRmsLevel(0);
  };

  const handleManualSnapPage = () => {
    if (
      !videoRef.current ||
      !smallCanvasRef.current ||
      !fullCanvasRef.current ||
      !controllerRef.current
    ) {
      return;
    }
    const { decision, jpegBase64, telemetry } = captureGovernedVideoFrame(
      videoRef.current,
      governorRef.current,
      smallCanvasRef.current,
      fullCanvasRef.current,
      true
    );
    setVisionStats(telemetry);
    setBlurHint(decision.reason === 'blurry');
    if (decision.shouldSend && jpegBase64) {
      controllerRef.current.sendGovernedJpegFrame(jpegBase64);
    }
  };

  // --- Tap-to-Record / Instant Question HTTP Fallback ---
  const startFallbackAudioRecord = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/ogg';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        for (const tr of stream.getTracks()) tr.stop();
        const blob = new Blob(chunks, { type: mimeType });
        const reader = new FileReader();
        reader.onload = async () => {
          const audioBase64 = String(reader.result);
          await submitFallbackTurn({ audioBase64 });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingFallback(true);
    } catch {
      setErrorMsg(
        'Microphone permission unavailable. Type any counter question below instead.'
      );
    }
  };

  const stopFallbackAudioRecord = () => {
    mediaRecorderRef.current?.stop();
    setIsRecordingFallback(false);
  };

  const submitFallbackTurn = async (opts: {
    audioBase64?: string;
    textQuestion?: string;
  }) => {
    setFallbackLoading(true);
    setErrorMsg(null);
    try {
      const res = await sendLiveFallbackRequest({
        audioBase64: opts.audioBase64,
        textQuestion: opts.textQuestion,
        activeExtraction: activeScan?.extraction ?? null,
        locale,
        dailyEarnings,
      });
      if (res.transcript) setUserCaption(res.transcript);
      setAdvisorCaption(res.answerText);
      setAdvisorBullets(res.bulletPoints ?? []);
      setMathVerified(res.numericGuard?.math_verified_badge ?? true);

      if (res.toolCard) {
        setToolCards((prev) =>
          [
            {
              id: `fb_${Date.now()}`,
              toolName: 'deterministic_calc',
              headline: res.toolCard!.title,
              formattedValue: `APR ${res.toolCard!.trueApr} · 1 Late EMI ${res.toolCard!.lateOneCost}`,
              formula: `Prepay Fee: ${res.toolCard!.prepayCost}`,
            },
            ...prev,
          ].slice(0, 4)
        );
      }

      const replyLocale = res.detectedLocale || locale;
      const speechCopy = res.spokenText || res.answerText;

      if (inlineAudioRef.current) {
        inlineAudioRef.current.pause();
        inlineAudioRef.current = null;
      }
      stopActiveSpeech();

      if (res.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${res.audioBase64}`);
        inlineAudioRef.current = audio;
        audio.play().catch(() => {
          if (speechCopy) {
            playSpokenVerdict({
              text: speechCopy,
              locale: replyLocale,
              demoMode,
              onStateChange: () => {},
            });
          }
        });
      } else if (speechCopy) {
        playSpokenVerdict({
          text: speechCopy,
          locale: replyLocale,
          demoMode,
          onStateChange: () => {},
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Voice fallback question failed.'
      );
    } finally {
      setFallbackLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Header & Context Seed Strip */}
      <section className="bg-surface border border-subtle rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-ink">
              {t.liveTitle}
            </h1>
            <p className="text-sm text-muted mt-1">{t.liveSubtitle}</p>
          </div>

          {visionStats && status === 'live' && (
            <div className="px-3 py-1.5 rounded-lg bg-canvas border border-subtle text-xs text-ink tabular-nums">
              {t.visionGovStatsLabel}:{' '}
              <span className="font-bold text-primary">
                {visionStats.tokenSavingsPercent}%
              </span>{' '}
              ({visionStats.framesSent}/{visionStats.framesEvaluated} frames)
            </div>
          )}
        </div>

        {activeScan && (
          <div className="px-3.5 py-2.5 rounded-lg bg-primary-light border border-subtle text-xs text-primary flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {t.contextSeededBanner}:{' '}
              <strong>
                {activeScan.extraction.lender_name || 'Scanned Offer'}
              </strong>{' '}
              (True APR {formatPercent(activeScan.calculation.true_apr_nominal)})
            </span>
          </div>
        )}

        {/* Camera Preview & Live Session Controls */}
        <div className="relative rounded-xl overflow-hidden bg-ink min-h-[240px] sm:min-h-[320px] flex items-center justify-center border border-subtle">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full max-h-[380px] object-cover ${
              status === 'live' && cameraEnabled ? 'block' : 'hidden'
            }`}
          />

          {(status !== 'live' || !cameraEnabled) && (
            <div className="p-6 text-center text-white/80 text-sm space-y-2">
              <Camera className="w-8 h-8 mx-auto opacity-75" />
              <p>
                {status === 'live'
                  ? 'Voice-only mode active (camera paused)'
                  : 'Camera preview activates only during an active Live session'}
              </p>
            </div>
          )}

          {blurHint && status === 'live' && (
            <div className="absolute top-3 left-3 px-3 py-1.5 rounded-md bg-risk-yellowBg text-risk-yellowFg text-xs font-semibold">
              Hold paper steady for sharper reading...
            </div>
          )}

          {/* Voice RMS Activity Bar */}
          {status === 'live' && (
            <div className="absolute bottom-3 inset-x-3 bg-ink/75 backdrop-blur-sm rounded-lg px-3 py-2 flex items-center justify-between gap-3 text-white text-xs">
              <div className="flex items-center gap-2 flex-1">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                <span>Listening ({locale})</span>
                <div className="h-1.5 flex-1 max-w-[140px] bg-white/20 rounded-full overflow-hidden">
                  <div
                    style={{
                      transform: `scaleX(${Math.max(0.08, rmsLevel)})`,
                      transformOrigin: 'left',
                    }}
                    className="h-full w-full bg-emerald-400 transition-transform duration-75"
                  />
                </div>
              </div>

              {cameraEnabled && (
                <button
                  type="button"
                  onClick={handleManualSnapPage}
                  className="min-h-[36px] px-3 rounded-md bg-white text-ink font-semibold"
                >
                  {t.snapPageBtn}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Start / Stop / Camera Toggle */}
        <div className="flex flex-wrap items-center gap-3">
          {status === 'live' || status === 'connecting' ? (
            <button
              type="button"
              onClick={stopLiveSession}
              className="min-h-[48px] px-5 rounded-xl bg-risk-redFg text-white font-semibold text-sm inline-flex items-center gap-2"
            >
              <PhoneOff className="w-4 h-4" />
              <span>{t.stopLiveBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={startLiveSession}
              className="min-h-[48px] px-5 rounded-xl bg-primary hover:bg-primary-hover text-white font-semibold text-sm inline-flex items-center gap-2"
            >
              <Mic className="w-4 h-4" />
              <span>{t.startLiveBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCameraEnabled((v) => !v)}
            disabled={status === 'live'}
            className="min-h-[48px] px-4 rounded-xl bg-canvas border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-2 disabled:opacity-50"
          >
            {cameraEnabled ? (
              <>
                <Camera className="w-4 h-4 text-primary" />
                <span>Camera On</span>
              </>
            ) : (
              <>
                <CameraOff className="w-4 h-4 text-muted" />
                <span>Voice Only</span>
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-risk-yellowBg border border-risk-yellowBorder text-xs text-risk-yellowFg flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Live Captions & Deterministic Tool Callout Cards */}
      {(userCaption || advisorCaption || toolCards.length > 0) && (
        <section className="bg-surface border border-subtle rounded-xl p-5 space-y-4">
          {userCaption && (
            <p className="text-xs text-muted">
              <strong className="text-ink">You:</strong> {userCaption}
            </p>
          )}

          {advisorCaption && (
            <div className="p-3.5 rounded-lg bg-canvas border border-subtle space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-primary">
                  ClearTerms Counter Advisor
                </span>
                {mathVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-risk-greenFg">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t.mathVerifiedBadge}</span>
                  </span>
                )}
              </div>
              <FormattedBulletText
                text={advisorCaption}
                bullets={advisorBullets}
              />
            </div>
          )}

          {toolCards.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {toolCards.map((card) => (
                <div
                  key={card.id}
                  className="p-3.5 rounded-lg bg-canvas border border-subtle space-y-1"
                >
                  <p className="text-xs font-semibold text-muted">
                    {card.headline}
                  </p>
                  <p className="text-base font-bold text-ink tabular-nums">
                    {card.formattedValue}
                  </p>
                  <p className="text-[11px] text-muted tabular-nums">
                    {card.formula}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Always-Ready Tap-to-Record / Quick Counter Question HTTP Fallback */}
      <section className="bg-surface border border-subtle rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-ink">{t.fallbackRecordTitle}</h2>

        <div className="flex flex-wrap items-center gap-3">
          {isRecordingFallback ? (
            <button
              type="button"
              onClick={stopFallbackAudioRecord}
              className="min-h-[44px] px-4 rounded-xl bg-risk-redFg text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Mic className="w-4 h-4 animate-pulse" />
              <span>{t.stopAndAskBtn}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={fallbackLoading}
              onClick={startFallbackAudioRecord}
              className="min-h-[44px] px-4 rounded-xl bg-canvas border border-subtle text-ink text-xs font-semibold inline-flex items-center gap-2 hover:border-primary disabled:opacity-50"
            >
              {fallbackLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
              ) : (
                <Mic className="w-4 h-4 text-primary" />
              )}
              <span>{t.holdOrTapRecordBtn}</span>
            </button>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!fallbackTextQuestion.trim()) return;
              submitFallbackTurn({ textQuestion: fallbackTextQuestion.trim() });
              setFallbackTextQuestion('');
            }}
            className="flex-1 min-w-[220px] flex items-center gap-2"
          >
            <input
              type="text"
              value={fallbackTextQuestion}
              onChange={(e) => setFallbackTextQuestion(e.target.value)}
              placeholder='e.g. "What if I am late once?"'
              className="flex-1 min-h-[44px] px-3 rounded-lg bg-canvas border border-subtle text-sm text-ink"
            />
            <button
              type="submit"
              disabled={fallbackLoading || !fallbackTextQuestion.trim()}
              aria-label="Ask counter question"
              className="min-h-[44px] px-3.5 rounded-lg bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
