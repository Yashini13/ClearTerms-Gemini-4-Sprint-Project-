import React, { useMemo } from 'react';
import { AlertCircle, Eye } from 'lucide-react';
import type {
  BoundingBox,
  CalculationResult,
  OfferExtraction,
  RuleFlag,
} from '../../../shared/types';
import { useI18n } from '../../i18n';

export interface HighlightableRegion {
  id: string;
  label: string;
  box: BoundingBox;
  severity?: 'red' | 'yellow' | 'primary';
}

export interface EvidencePhotoBoxProps {
  imageUrl: string | null;
  extraction: OfferExtraction;
  calculation: CalculationResult;
  flags: readonly RuleFlag[];
  highlightedId: string | null;
  onSelectRegion: (id: string) => void;
}

export function EvidencePhotoBox({
  imageUrl,
  extraction,
  calculation,
  flags,
  highlightedId,
  onSelectRegion,
}: EvidencePhotoBoxProps) {
  const { t } = useI18n();

  const regions = useMemo<HighlightableRegion[]>(() => {
    const list: HighlightableRegion[] = [];
    const seen = new Set<string>();

    const pushRegion = (
      id: string,
      label: string,
      box: BoundingBox | null | undefined,
      severity: HighlightableRegion['severity'] = 'primary'
    ) => {
      if (!box || seen.has(id)) return;
      seen.add(id);
      list.push({ id, label, box, severity });
    };

    for (const step of calculation.working_trail) {
      pushRegion(step.id, step.label, step.source_box, 'primary');
    }

    for (const fee of extraction.fees) {
      pushRegion(`fee_${fee.id}`, fee.label, fee.box, 'yellow');
    }

    for (const flag of flags) {
      pushRegion(
        `flag_${flag.id}`,
        flag.id,
        flag.source_box,
        flag.severity === 'red' ? 'red' : 'yellow'
      );
    }

    return list;
  }, [calculation.working_trail, extraction.fees, flags]);

  const showLowConfidence =
    extraction.unreadable_fields.length > 0 || extraction.confidence < 0.65;

  return (
    <section className="bg-surface border border-subtle rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-bold text-ink">{t.evidencePhotoTitle}</h2>
        </div>
        <span className="text-xs text-muted tabular-nums">
          OCR {Math.round(extraction.confidence * 100)}%
        </span>
      </div>

      {showLowConfidence && (
        <div className="px-4 py-2.5 bg-risk-yellowBg border-b border-risk-yellowBorder text-xs text-risk-yellowFg flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.lowConfidencePrompt}</span>
        </div>
      )}

      {imageUrl ? (
        <div className="p-3 bg-canvas flex justify-center">
          <div className="relative inline-block max-w-full">
            <img
              src={imageUrl}
              alt="Scanned loan offer document"
              className="block max-h-[540px] w-auto rounded-lg border border-subtle select-none"
            />

            {/* Normalized 0..1000 [ymin, xmin, ymax, xmax] Overlay Layer */}
            <div className="absolute inset-0 pointer-events-none">
              {regions.map((reg) => {
                const [ymin, xmin, ymax, xmax] = reg.box;
                const isSelected = highlightedId === reg.id;

                const borderClass = isSelected
                  ? reg.severity === 'red'
                    ? 'border-2 border-risk-redFg bg-risk-redFg/15 opacity-100 scale-[1.01]'
                    : 'border-2 border-primary bg-primary/15 opacity-100 scale-[1.01]'
                  : 'border border-primary/40 hover:border-primary hover:bg-primary/10 opacity-75';

                return (
                  <button
                    key={reg.id}
                    type="button"
                    title={reg.label}
                    aria-label={`Highlight ${reg.label}`}
                    onClick={() => onSelectRegion(reg.id)}
                    style={{
                      top: `${ymin / 10}%`,
                      left: `${xmin / 10}%`,
                      height: `${Math.max(2.5, (ymax - ymin) / 10)}%`,
                      width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                    }}
                    className={`pointer-events-auto absolute rounded transition-all duration-150 ${borderClass}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 text-center text-xs text-muted">
          Saved history record (raw document image is never stored in cloud history for borrower privacy).
        </div>
      )}

      <p className="px-4 py-2.5 border-t border-subtle text-xs text-muted">
        {t.tapAnyFigureHint}
      </p>
    </section>
  );
}
