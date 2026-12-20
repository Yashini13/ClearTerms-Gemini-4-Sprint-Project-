import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  PhoneCall,
  Volume2,
} from 'lucide-react';
import {
  HELPLINE_1930,
  RBI_SACHET_PORTAL_URL,
} from '../../../shared/constants';
import type {
  DecisionSummary,
  RuleFlag,
  SupportedLocale,
} from '../../../shared/types';
import { useI18n } from '../../i18n';
import { playSpokenVerdict } from '../../lib/speechPlayer';

export interface AskLenderCardProps {
  flags: readonly RuleFlag[];
  decisionSummary: DecisionSummary;
  questions: readonly string[];
  locale: SupportedLocale;
  demoMode: boolean;
  onHighlightFlag: (flagId: string) => void;
}

export function AskLenderCard({
  flags,
  decisionSummary,
  questions,
  locale,
  demoMode,
  onHighlightFlag,
}: AskLenderCardProps) {
  const { t } = useI18n();
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const show1930Banner =
    flags.some((f) => f.show_helpline_1930) ||
    decisionSummary.gates.requests_sensitive_permissions.answer ||
    decisionSummary.gates.demands_upfront_fee.answer ||
    decisionSummary.gates.repayment_to_personal_account.answer;

  const copyQuestion = async (q: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(q);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* Warning Signs & Calibrated Policy Rubric */}
      <section className="bg-surface border border-subtle rounded-xl divide-y divide-subtle">
        <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-ink">
            {t.warningsSectionTitle}
          </h3>
          <span className="text-xs text-muted tabular-nums">
            Transparency Rubric: {decisionSummary.clarity_score.score}/4
            {decisionSummary.degraded ? ' · Code Rules Active' : ''}
          </span>
        </div>

        {flags.length === 0 ? (
          <div className="p-4 flex items-center gap-2.5 text-sm text-risk-greenFg">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              No high-fee, flat-rate, or foreclosure warning signs triggered.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-subtle">
            {flags.map((flag) => {
              const isRed = flag.severity === 'red';
              return (
                <button
                  key={flag.id}
                  type="button"
                  onClick={() => onHighlightFlag(`flag_${flag.id}`)}
                  className="w-full text-left px-4 py-3.5 hover:bg-canvas transition-opacity flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    {isRed ? (
                      <AlertTriangle
                        className="w-4 h-4 text-risk-redFg shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertCircle
                        className="w-4 h-4 text-risk-yellowFg shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <p className="text-sm text-ink leading-snug">
                        {flag.reason}
                      </p>
                      <p className="text-[11px] text-muted mt-0.5">
                        {isRed ? 'Warning Sign' : 'Check Before Signing'}
                        {flag.source_box ? ' · Tap to highlight on paper' : ''}
                      </p>
                    </div>
                  </div>
                  {flag.metric_value && (
                    <span
                      className={`text-xs font-semibold tabular-nums shrink-0 ${
                        isRed ? 'text-risk-redFg' : 'text-risk-yellowFg'
                      }`}
                    >
                      {flag.metric_value}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {decisionSummary.degraded && decisionSummary.status_note && (
          <p className="px-4 py-2.5 text-xs text-muted bg-canvas">
            {decisionSummary.status_note}
          </p>
        )}
      </section>

      {/* 1930 National Cybercrime Helpline & RBI Verification Banner */}
      {show1930Banner && (
        <section
          role="region"
          aria-label="Borrower safety helpline"
          className="bg-risk-redBg border border-risk-redBorder rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-risk-redFg font-bold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{t.helpline1930Title}</span>
          </div>
          <p className="text-xs sm:text-sm text-ink leading-relaxed">
            {t.helpline1930Body}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href={`tel:${HELPLINE_1930}`}
              className="touch-target inline-flex items-center gap-2 px-4 rounded-lg bg-risk-redFg text-white text-xs font-semibold"
            >
              <PhoneCall className="w-4 h-4" />
              <span>{t.call1930Btn}</span>
            </a>
            <a
              href={RBI_SACHET_PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="touch-target inline-flex items-center gap-1.5 px-3 rounded-lg bg-surface border border-subtle text-xs font-semibold text-ink"
            >
              <span>RBI Sachet Portal</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>
      )}

      {/* 3 Counter-Ready "Ask the Lender" Questions */}
      <section className="bg-surface border border-subtle rounded-xl divide-y divide-subtle">
        <div className="px-4 py-3">
          <h3 className="text-sm font-bold text-ink">{t.askLenderTitle}</h3>
        </div>
        <ol className="divide-y divide-subtle">
          {questions.map((q, idx) => (
            <li
              key={idx}
              className="px-4 py-3.5 flex items-start justify-between gap-3"
            >
              <p className="text-sm text-ink leading-relaxed">
                <span className="font-bold text-primary tabular-nums mr-2">
                  {idx + 1}.
                </span>
                {q}
              </p>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    playSpokenVerdict({
                      text: q,
                      locale,
                      demoMode,
                      onStateChange: () => {},
                    })
                  }
                  aria-label={`Play question ${idx + 1}`}
                  className="touch-target p-2 rounded-lg text-muted hover:text-primary hover:bg-canvas"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => copyQuestion(q, idx)}
                  className="touch-target px-2.5 rounded-lg text-xs font-medium text-muted hover:text-ink hover:bg-canvas inline-flex items-center gap-1"
                >
                  {copiedIdx === idx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-risk-greenFg" />
                      <span>{t.copiedBtn}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.copyBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
