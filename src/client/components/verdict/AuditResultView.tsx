import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookmarkCheck,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Mic,
  QrCode,
  ShieldCheck,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  AuditScanResponse,
  OfferExtraction,
  SupportedLocale,
} from '../../../shared/types';
import { useI18n } from '../../i18n';
import {
  playSpokenVerdict,
  stopActiveSpeech,
  type SpeechPlayerState,
} from '../../lib/speechPlayer';
import { EvidencePhotoBox } from '../evidence/EvidencePhotoBox';
import { WorkingTrailDrawer } from '../evidence/WorkingTrailDrawer';
import { FormattedBulletText } from '../layout/FormattedBulletText';
import { ShopEarningsBar } from '../simulators/ShopEarningsBar';
import { WhatIfSimulator } from '../simulators/WhatIfSimulator';
import { AskLenderCard } from './AskLenderCard';
import { ReceiptQrModal } from './ReceiptQrModal';

export interface AuditResultViewProps {
  audit: AuditScanResponse;
  imageUrl: string | null;
  locale: SupportedLocale;
  demoMode: boolean;
  dailyEarnings: number;
  onChangeDailyEarnings: (val: number) => void;
  highlightedId: string | null;
  onChangeHighlightedId: (id: string | null) => void;
  isEditedByUser: boolean;
  onUpdateExtraction: (next: OfferExtraction) => void;
  onResetExtraction: () => void;
  onSaveToHistory: () => Promise<void>;
  onScanAnother: () => void;
  onOpenDisbursalCheck: () => void;
  onOpenLiveAdvisorWithContext: () => void;
}

export function AuditResultView({
  audit,
  imageUrl,
  locale,
  demoMode,
  dailyEarnings,
  onChangeDailyEarnings,
  highlightedId,
  onChangeHighlightedId,
  isEditedByUser,
  onUpdateExtraction,
  onResetExtraction,
  onSaveToHistory,
  onScanAnother,
  onOpenDisbursalCheck,
  onOpenLiveAdvisorWithContext,
}: AuditResultViewProps) {
  const { t, formatRupees, formatPercent } = useI18n();
  const [speechState, setSpeechState] = useState<SpeechPlayerState>('idle');
  const [savedToast, setSavedToast] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    return () => {
      stopActiveSpeech();
    };
  }, [audit.offerHash]);

  const { extraction, calculation, flags, overallRisk, numericGuard, verdict } =
    audit;

  const riskConfig =
    overallRisk === 'red'
      ? {
          bg: 'bg-risk-redBg border-risk-redBorder',
          fg: 'text-risk-redFg',
          icon: <AlertTriangle className="w-6 h-6 text-risk-redFg shrink-0" />,
          headline: t.riskRedHeadline,
        }
      : overallRisk === 'yellow'
        ? {
            bg: 'bg-risk-yellowBg border-risk-yellowBorder',
            fg: 'text-risk-yellowFg',
            icon: (
              <AlertCircle className="w-6 h-6 text-risk-yellowFg shrink-0" />
            ),
            headline: t.riskYellowHeadline,
          }
        : {
            bg: 'bg-risk-greenBg border-risk-greenBorder',
            fg: 'text-risk-greenFg',
            icon: (
              <CheckCircle2 className="w-6 h-6 text-risk-greenFg shrink-0" />
            ),
            headline: t.riskGreenHeadline,
          };

  const handleToggleSpeech = () => {
    if (speechState === 'playing' || speechState === 'loading') {
      stopActiveSpeech();
      setSpeechState('idle');
      return;
    }
    playSpokenVerdict({
      text: verdict.verdict_text,
      locale,
      demoMode,
      onStateChange: setSpeechState,
    });
  };

  const handleSave = async () => {
    await onSaveToHistory();
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2000);
  };

  const hasFlatTrap = flags.some((f) => f.id === 'FLAT_RATE_TRAP');
  const hasAprMismatch = flags.some((f) => f.id === 'APR_MISMATCH');

  return (
    <div className="max-w-7xl mx-auto px-4 py-5 sm:py-8">
      {/* Top Action Strip */}
      <div className="flex items-center justify-between gap-2 flex-wrap mb-5">
        <button
          type="button"
          onClick={onScanAnother}
          className="touch-target px-3 rounded-lg bg-surface border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-canvas"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.scanAnotherOffer}</span>
        </button>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSave}
            className="touch-target px-3.5 rounded-lg bg-surface border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-canvas"
          >
            <BookmarkCheck className="w-4 h-4 text-primary" />
            <span>{savedToast ? t.savedToast : t.saveScan}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReceiptModal(true)}
            className="touch-target px-3.5 rounded-lg bg-surface border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-canvas"
          >
            <QrCode className="w-4 h-4 text-primary" />
            <span>{t.saveCounterReceiptQr}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDisbursalCheck}
            className="touch-target px-3.5 rounded-lg bg-surface border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-canvas"
          >
            <FileCheck2 className="w-4 h-4 text-primary" />
            <span>{t.checkDisbursalCta}</span>
          </button>

          <button
            type="button"
            onClick={onOpenLiveAdvisorWithContext}
            className="touch-target px-3.5 rounded-lg bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-primary-hover"
          >
            <Mic className="w-4 h-4" />
            <span>{t.askLiveAboutOfferCta}</span>
          </button>
        </div>
      </div>

      {/* Desktop 2-Column Split / Mobile Single-Scroll */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sticky Column on Desktop: Interactive Offer Evidence */}
        <div className="lg:col-span-5 lg:sticky lg:top-[76px] space-y-4">
          <EvidencePhotoBox
            imageUrl={imageUrl}
            extraction={extraction}
            calculation={calculation}
            flags={flags}
            highlightedId={highlightedId}
            onSelectRegion={(id) => onChangeHighlightedId(id)}
          />
        </div>

        {/* Right Scrollable Column: Verdict, Advertised-vs-Real, Working, Simulators, Questions */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Traffic-Light Verdict Headline + Math-Verified Badge + Spoken Player */}
          <section className={`border rounded-xl p-5 space-y-4 ${riskConfig.bg}`}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-3">
                {riskConfig.icon}
                <div>
                  <h1 className={`text-xl font-bold ${riskConfig.fg}`}>
                    {riskConfig.headline}
                  </h1>
                  <p className="text-xs text-muted mt-0.5">
                    {extraction.lender_name || 'Loan Offer'} ·{' '}
                    {extraction.offer_category.toUpperCase()} ·{' '}
                    {calculation.payment_count} installments · OCR{' '}
                    {Math.round(extraction.confidence * 100)}%
                  </p>
                </div>
              </div>

              {numericGuard.math_verified_badge && (
                <span
                  title={t.mathVerifiedHint}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface border border-subtle text-xs font-semibold text-risk-greenFg"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.mathVerifiedBadge}</span>
                </span>
              )}
            </div>

            <div className="bg-surface/85 rounded-lg p-3.5 border border-subtle">
              <FormattedBulletText
                text={verdict.verdict_text}
                className="sm:text-base"
              />
            </div>

            <div className="flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                onClick={handleToggleSpeech}
                className="min-h-[44px] px-4 rounded-xl bg-primary text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-primary-hover transition-opacity"
              >
                {speechState === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t.loadingAudio}</span>
                  </>
                ) : speechState === 'playing' ? (
                  <>
                    <Square className="w-4 h-4" />
                    <span>{t.stopAudio}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>{t.listenAloud}</span>
                  </>
                )}
              </button>

              <span className="text-xs text-muted">
                {t.mathVerifiedHint}
              </span>
            </div>
          </section>

          {/* 2. Advertised vs. Real APR Comparison Card */}
          <section className="bg-surface border border-subtle rounded-xl divide-y divide-subtle">
            <div className="px-4 py-3">
              <h2 className="text-sm font-bold text-ink">{t.advVsRealTitle}</h2>
            </div>

            <div className="grid grid-cols-2 divide-x divide-subtle">
              <button
                type="button"
                onClick={() => onChangeHighlightedId('true_apr_nominal')}
                className="p-4 sm:p-5 text-left hover:bg-canvas transition-opacity"
              >
                <p className="text-xs text-muted mb-1">{t.theySayLabel}</p>
                <p className="text-2xl sm:text-3xl font-bold text-ink tabular-nums">
                  {extraction.stated_rate !== null
                    ? formatPercent(extraction.stated_rate)
                    : 'Unstated'}
                </p>
                <p className="text-xs text-muted mt-1 capitalize">
                  Rate method: {extraction.rate_type}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChangeHighlightedId('true_apr_nominal')}
                className="p-4 sm:p-5 text-left hover:bg-canvas transition-opacity"
              >
                <p className="text-xs text-muted mb-1">{t.youReallyPayLabel}</p>
                <p
                  className={`text-2xl sm:text-3xl font-bold tabular-nums ${
                    overallRisk === 'red'
                      ? 'text-risk-redFg'
                      : overallRisk === 'yellow'
                        ? 'text-risk-yellowFg'
                        : 'text-risk-greenFg'
                  }`}
                >
                  {formatPercent(calculation.true_apr_nominal)}
                </p>
                <p className="text-xs text-muted mt-1 tabular-nums">
                  EAR: {formatPercent(calculation.effective_annual_rate)}
                </p>
              </button>
            </div>

            {(hasFlatTrap || hasAprMismatch) && (
              <div className="px-4 py-3 bg-risk-redBg text-xs text-risk-redFg space-y-1">
                {hasFlatTrap && <p>• {t.flatTrapCallout}</p>}
                {hasAprMismatch && <p>• {t.aprMismatchCallout}</p>}
              </div>
            )}

            {/* Interactive Rupee Breakdown Ledger */}
            <div className="divide-y divide-subtle text-sm">
              <button
                type="button"
                onClick={() => onChangeHighlightedId('net_disbursed')}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-canvas transition-opacity"
              >
                <span className="text-muted">{t.sanctionedLabel}</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatRupees(calculation.amount_sanctioned)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeHighlightedId('net_disbursed')}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-canvas transition-opacity"
              >
                <span className="text-muted">{t.inHandCashLabel}</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatRupees(calculation.net_disbursed)}
                  {calculation.upfront_deductions > 0 && (
                    <span className="text-xs text-risk-redFg ml-1.5">
                      (−{formatRupees(calculation.upfront_deductions)} upfront)
                    </span>
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeHighlightedId('total_repayment')}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-canvas transition-opacity"
              >
                <span className="text-muted">{t.monthlyEmiLabel}</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatRupees(calculation.periodic_installment)} ×{' '}
                  {calculation.payment_count}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeHighlightedId('total_repayment')}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-canvas transition-opacity"
              >
                <span className="text-muted">{t.totalRepaymentLabel}</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatRupees(calculation.total_repayment)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeHighlightedId('total_extra_cost')}
                className="w-full px-4 py-3.5 flex items-center justify-between bg-canvas/70 hover:bg-canvas transition-opacity"
              >
                <span className="font-semibold text-ink">
                  {t.totalExtraCostLabel}
                </span>
                <span className="text-base font-bold text-risk-redFg tabular-nums">
                  +{formatRupees(calculation.total_extra_cost)}
                </span>
              </button>
            </div>
          </section>

          {/* 3. Mathematical Working Trail & Inline OCR Field Verification */}
          <WorkingTrailDrawer
            extraction={extraction}
            calculation={calculation}
            highlightedId={highlightedId}
            onSelectStep={(stepId) => onChangeHighlightedId(stepId)}
            isEditedByUser={isEditedByUser}
            onUpdateExtraction={onUpdateExtraction}
            onResetExtraction={onResetExtraction}
          />

          {/* 4. Shop-Owner Daily Earnings Translator */}
          <ShopEarningsBar
            calculation={calculation}
            dailyEarnings={dailyEarnings}
            onChangeDailyEarnings={onChangeDailyEarnings}
          />

          {/* 5. Instant Client-Side What-If Simulators */}
          <WhatIfSimulator
            extraction={extraction}
            calculation={calculation}
          />

          {/* 6. Warning Checklist, 1930 Helpline & 3 Questions to Ask */}
          <AskLenderCard
            flags={flags}
            decisionSummary={audit.decisionSummary}
            questions={verdict.ask_lender_questions}
            locale={locale}
            demoMode={demoMode}
            onHighlightFlag={(id) => onChangeHighlightedId(id)}
          />
        </div>
      </div>

      {showReceiptModal && (
        <ReceiptQrModal
          audit={audit}
          onClose={() => setShowReceiptModal(false)}
        />
      )}
    </div>
  );
}
