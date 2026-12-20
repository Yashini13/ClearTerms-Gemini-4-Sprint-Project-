import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ImageUp,
  Loader2,
  Mic,
} from 'lucide-react';
import {
  DEMO_SAMPLE_DEFINITIONS,
  type DemoSampleDefinition,
} from '../../../shared/samplesData';
import type { RiskSeverity } from '../../../shared/types';
import { useI18n } from '../../i18n';

export interface ScanCaptureViewProps {
  isAnalyzing: boolean;
  errorMessage: string | null;
  onSelectFile: (file: File) => void;
  onSelectSample: (sample: DemoSampleDefinition) => void;
  onOpenLiveAdvisor: () => void;
}

function RiskSemanticIndicator({ severity }: { severity: RiskSeverity }) {
  if (severity === 'red') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-risk-redFg">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Warning Signs</span>
      </span>
    );
  }
  if (severity === 'yellow') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-risk-yellowFg">
        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Check Terms</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-risk-greenFg">
      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
      <span>Looks Clear</span>
    </span>
  );
}

export function ScanCaptureView({
  isAnalyzing,
  errorMessage,
  onSelectFile,
  onSelectSample,
  onOpenLiveAdvisor,
}: ScanCaptureViewProps) {
  const { locale, t } = useI18n();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [stageIndex, setStageIndex] = useState(0);

  const stages = [
    t.stage1Reading,
    t.stage2Math,
    t.stage3Rules,
    t.stage4Verdict,
  ];

  useEffect(() => {
    if (!isAnalyzing) {
      setStageIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStageIndex((prev) => (prev < 3 ? prev + 1 : prev));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isAnalyzing]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    e.target.value = '';
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-10 space-y-8">
      {/* Hidden File Inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={handleInputChange}
        className="hidden"
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleInputChange}
        className="hidden"
      />

      {/* Hero Capture Surface */}
      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink mb-2">
          {t.heroTitle}
        </h1>
        <p className="text-sm sm:text-base text-muted max-w-2xl mb-6">
          {t.heroSubtitle}
        </p>

        {isAnalyzing ? (
          <div
            role="status"
            aria-live="polite"
            className="border border-subtle rounded-xl p-6 bg-canvas flex flex-col items-center text-center gap-3"
          >
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <p className="font-semibold text-ink text-base">
              {stages[stageIndex]}
            </p>
            <div className="flex items-center gap-2">
              {stages.map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 w-8 rounded-full transition-opacity ${
                    idx <= stageIndex ? 'bg-primary' : 'bg-subtle'
                  }`}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[52px] px-5 rounded-xl bg-primary hover:bg-primary-hover text-white font-semibold text-base flex items-center justify-center gap-2.5 transition-opacity"
            >
              <Camera className="w-5 h-5 shrink-0" />
              <span>{t.ctaPhotographOffer}</span>
            </button>

            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="min-h-[52px] px-5 rounded-xl bg-surface border border-subtle hover:bg-canvas text-ink font-semibold text-base flex items-center justify-center gap-2.5 transition-opacity"
            >
              <ImageUp className="w-5 h-5 text-primary shrink-0" />
              <span>{t.ctaUploadImage}</span>
            </button>

            <button
              type="button"
              onClick={onOpenLiveAdvisor}
              className="sm:col-span-2 min-h-[46px] px-4 rounded-xl bg-primary-light hover:opacity-90 text-primary font-semibold text-sm flex items-center justify-center gap-2 transition-opacity"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>{t.ctaAskLiveAdvisor}</span>
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 p-3.5 rounded-lg bg-risk-redBg border border-risk-redBorder text-risk-redFg text-sm flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}
      </section>

      {/* 4 Synthetic Instant Demo Offers */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-ink">{t.sampleSectionTitle}</h2>
          <p className="text-xs sm:text-sm text-muted">{t.sampleSectionSub}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {DEMO_SAMPLE_DEFINITIONS.map((sample) => {
            const localizedTitle =
              locale === 'hi-IN'
                ? sample.titleHi
                : locale === 'mr-IN'
                  ? sample.titleMr
                  : sample.titleEn;

            return (
              <button
                key={sample.id}
                type="button"
                disabled={isAnalyzing}
                onClick={() => onSelectSample(sample)}
                className="touch-target text-left bg-surface border border-subtle hover:border-primary rounded-xl p-4 flex flex-col justify-between gap-2 transition-opacity disabled:opacity-50"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-sm text-ink leading-snug">
                    {localizedTitle}
                  </span>
                  <RiskSemanticIndicator severity={sample.badgeRisk} />
                </div>
                <p className="text-xs text-muted tabular-nums">
                  {sample.subtitleEn}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
