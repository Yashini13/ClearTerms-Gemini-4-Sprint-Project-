import React, { useState } from 'react';
import { Calculator, Edit3, RotateCcw } from 'lucide-react';
import type {
  CalculationResult,
  OfferExtraction,
  RateType,
} from '../../../shared/types';
import { useI18n } from '../../i18n';

export interface WorkingTrailDrawerProps {
  extraction: OfferExtraction;
  calculation: CalculationResult;
  highlightedId: string | null;
  onSelectStep: (stepId: string) => void;
  isEditedByUser: boolean;
  onUpdateExtraction: (next: OfferExtraction) => void;
  onResetExtraction: () => void;
}

export function WorkingTrailDrawer({
  extraction,
  calculation,
  highlightedId,
  onSelectStep,
  isEditedByUser,
  onUpdateExtraction,
  onResetExtraction,
}: WorkingTrailDrawerProps) {
  const { t } = useI18n();
  const [editorOpen, setEditorOpen] = useState(false);

  const selectedStep =
    calculation.working_trail.find((s) => s.id === highlightedId) ??
    calculation.working_trail[3] ?? // Default to True APR step
    calculation.working_trail[0];

  const handleNumberEdit = (
    field:
      | 'amount_sanctioned'
      | 'amount_received'
      | 'emi_amount'
      | 'tenure_months'
      | 'stated_rate',
    rawVal: string
  ) => {
    const parsed = rawVal === '' ? null : Math.max(0, Number(rawVal));
    onUpdateExtraction({
      ...extraction,
      [field]: parsed !== null && Number.isFinite(parsed) ? parsed : null,
    });
  };

  return (
    <section className="bg-surface border border-subtle rounded-xl divide-y divide-subtle">
      <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-primary" aria-hidden="true" />
          <h3 className="text-sm font-bold text-ink">{t.workingTrailTitle}</h3>
          {isEditedByUser && (
            <span className="text-xs font-semibold text-primary">
              · {t.editedByYouBadge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isEditedByUser && (
            <button
              type="button"
              onClick={onResetExtraction}
              className="min-h-[38px] px-2.5 rounded-lg border border-subtle text-xs font-medium text-muted hover:text-ink inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.resetScannedValues}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditorOpen((v) => !v)}
            className="min-h-[38px] px-3 rounded-lg bg-canvas border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5 text-primary" />
            <span>{t.editScannedValues}</span>
          </button>
        </div>
      </div>

      {/* Formula Step Selector & Active Substituted Equation */}
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {calculation.working_trail.map((step) => {
            const active = selectedStep?.id === step.id;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => onSelectStep(step.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border transition-opacity ${
                  active
                    ? 'bg-primary text-white border-primary'
                    : 'bg-canvas text-ink border-subtle hover:border-primary'
                }`}
              >
                <span>{step.label}: </span>
                <span className="tabular-nums font-semibold">
                  {step.formatted_value}
                </span>
              </button>
            );
          })}
        </div>

        {selectedStep && (
          <div className="p-3.5 rounded-lg bg-canvas border border-subtle space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>{selectedStep.label}</span>
              <span className="tabular-nums">
                Solver: {calculation.solver_method} ({calculation.solver_iterations}{' '}
                steps · 1e-9 tol)
              </span>
            </div>
            <p className="text-xs text-muted">{selectedStep.formula_display}</p>
            <p className="text-sm font-semibold text-ink tabular-nums break-words">
              {selectedStep.substituted_equation}
            </p>
          </div>
        )}
      </div>

      {/* Inline User OCR Correction Panel (Instant <5ms Local Recalculation) */}
      {editorOpen && (
        <div className="p-4 bg-canvas space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block text-xs text-muted">
              Sanctioned (₹)
              <input
                type="number"
                min={0}
                value={extraction.amount_sanctioned ?? ''}
                onChange={(e) =>
                  handleNumberEdit('amount_sanctioned', e.target.value)
                }
                className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-surface border border-subtle text-sm text-ink tabular-nums"
              />
            </label>

            <label className="block text-xs text-muted">
              In-Hand Cash (₹)
              <input
                type="number"
                min={0}
                value={extraction.amount_received ?? ''}
                onChange={(e) =>
                  handleNumberEdit('amount_received', e.target.value)
                }
                className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-surface border border-subtle text-sm text-ink tabular-nums"
              />
            </label>

            <label className="block text-xs text-muted">
              Installment / EMI (₹)
              <input
                type="number"
                min={0}
                value={extraction.emi_amount ?? ''}
                onChange={(e) => handleNumberEdit('emi_amount', e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-surface border border-subtle text-sm text-ink tabular-nums"
              />
            </label>

            <label className="block text-xs text-muted">
              Tenure (Months)
              <input
                type="number"
                min={1}
                value={extraction.tenure_months ?? ''}
                onChange={(e) =>
                  handleNumberEdit('tenure_months', e.target.value)
                }
                className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-surface border border-subtle text-sm text-ink tabular-nums"
              />
            </label>

            <label className="block text-xs text-muted">
              Stated Rate (% p.a.)
              <input
                type="number"
                step="0.1"
                min={0}
                value={extraction.stated_rate ?? ''}
                onChange={(e) =>
                  handleNumberEdit('stated_rate', e.target.value)
                }
                className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-surface border border-subtle text-sm text-ink tabular-nums"
              />
            </label>

            <label className="block text-xs text-muted">
              Rate Type
              <select
                value={extraction.rate_type}
                onChange={(e) =>
                  onUpdateExtraction({
                    ...extraction,
                    rate_type: e.target.value as RateType,
                  })
                }
                className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-surface border border-subtle text-sm text-ink"
              >
                <option value="flat">Flat Rate</option>
                <option value="reducing">Reducing Balance</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
          </div>
        </div>
      )}
    </section>
  );
}
