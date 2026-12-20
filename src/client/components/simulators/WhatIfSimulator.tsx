import React, { useMemo, useState } from 'react';
import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import {
  buildCashFlowSchedule,
  simulateLatePayment,
  simulatePrepayment,
} from '../../../shared/calculator';
import type { CalculationResult, OfferExtraction } from '../../../shared/types';
import { useI18n } from '../../i18n';

export interface WhatIfSimulatorProps {
  extraction: OfferExtraction;
  calculation: CalculationResult;
}

export function WhatIfSimulator({
  extraction,
  calculation,
}: WhatIfSimulatorProps) {
  const { t, formatRupees } = useI18n();
  const [activeMode, setActiveMode] = useState<'late' | 'prepay'>('late');
  const [missedCount, setMissedCount] = useState(1);
  const [monthsDelayed, setMonthsDelayed] = useState(1);

  const maxPrepayMonth = Math.max(1, calculation.payment_count - 1);
  const [prepayMonth, setPrepayMonth] = useState(
    Math.max(1, Math.floor(calculation.payment_count / 2))
  );

  const lateResult = useMemo(
    () =>
      simulateLatePayment(
        extraction,
        calculation.periodic_installment,
        missedCount,
        monthsDelayed
      ),
    [extraction, calculation.periodic_installment, missedCount, monthsDelayed]
  );

  const prepayResult = useMemo(() => {
    const schedule = buildCashFlowSchedule(extraction);
    return simulatePrepayment(
      extraction,
      calculation.amount_sanctioned,
      schedule.cashFlows,
      schedule.periodsPerYear,
      Math.min(prepayMonth, maxPrepayMonth)
    );
  }, [
    extraction,
    calculation.amount_sanctioned,
    prepayMonth,
    maxPrepayMonth,
  ]);

  return (
    <section className="bg-surface border border-subtle rounded-xl divide-y divide-subtle">
      <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <SlidersHorizontal
            className="w-4 h-4 text-primary"
            aria-hidden="true"
          />
          <h3 className="text-sm font-bold text-ink">{t.whatIfTitle}</h3>
        </div>

        <div className="flex items-center bg-canvas border border-subtle rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => setActiveMode('late')}
            className={`min-h-[38px] px-3 rounded-md text-xs font-semibold transition-opacity ${
              activeMode === 'late'
                ? 'bg-primary text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            {t.whatIfLateTab}
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('prepay')}
            className={`min-h-[38px] px-3 rounded-md text-xs font-semibold transition-opacity ${
              activeMode === 'prepay'
                ? 'bg-primary text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            {t.whatIfPrepayTab}
          </button>
        </div>
      </div>

      {activeMode === 'late' ? (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-3 py-2">
              <span className="text-xs font-medium text-ink">
                {t.missedEmisLabel}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMissedCount((c) => Math.max(1, c - 1))}
                  className="touch-target px-3 rounded-md bg-surface border border-subtle font-bold"
                >
                  −
                </button>
                <span className="w-6 text-center font-bold tabular-nums">
                  {missedCount}
                </span>
                <button
                  type="button"
                  onClick={() => setMissedCount((c) => Math.min(4, c + 1))}
                  className="touch-target px-3 rounded-md bg-surface border border-subtle font-bold"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-3 py-2">
              <span className="text-xs font-medium text-ink">
                {t.monthsDelayedLabel}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMonthsDelayed((m) => Math.max(1, m - 1))}
                  className="touch-target px-3 rounded-md bg-surface border border-subtle font-bold"
                >
                  −
                </button>
                <span className="w-6 text-center font-bold tabular-nums">
                  {monthsDelayed}
                </span>
                <button
                  type="button"
                  onClick={() => setMonthsDelayed((m) => Math.min(6, m + 1))}
                  className="touch-target px-3 rounded-md bg-surface border border-subtle font-bold"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-subtle">
            <div>
              <p className="text-xs text-muted">Extra Late Penalty</p>
              <p className="text-xl font-bold text-risk-redFg tabular-nums">
                +{formatRupees(lateResult.total_penalty_cost)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Total Payable to Catch Up</p>
              <p className="text-xl font-bold text-ink tabular-nums">
                {formatRupees(lateResult.total_amount_due_for_missed)}
              </p>
            </div>
          </div>

          <p className="text-xs text-muted tabular-nums">
            Formula: {lateResult.formula_summary}
          </p>
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-ink">
                {t.prepayAtMonthLabel}:
              </span>
              <span className="font-bold text-primary tabular-nums">
                Month {prepayResult.prepay_at_month} of{' '}
                {calculation.payment_count}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={maxPrepayMonth}
              value={Math.min(prepayMonth, maxPrepayMonth)}
              onChange={(e) => setPrepayMonth(Number(e.target.value))}
              className="w-full accent-[#1E3A5F] h-2 cursor-pointer"
            />
          </div>

          {prepayResult.within_lock_in && (
            <div className="p-3 rounded-lg bg-risk-redBg border border-risk-redBorder text-xs text-risk-redFg flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {t.lockInWarning} ({prepayResult.lock_in_months}m lock-in)
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-subtle">
            <div>
              <p className="text-xs text-muted">Remaining Principal</p>
              <p className="text-base font-bold text-ink tabular-nums">
                {formatRupees(prepayResult.outstanding_principal)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Foreclosure Penalty</p>
              <p
                className={`text-base font-bold tabular-nums ${
                  prepayResult.foreclosure_fee > 0
                    ? 'text-risk-redFg'
                    : 'text-risk-greenFg'
                }`}
              >
                {formatRupees(prepayResult.foreclosure_fee)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Net Interest Saved</p>
              <p
                className={`text-base font-bold tabular-nums ${
                  prepayResult.net_savings_after_penalty >= 0
                    ? 'text-risk-greenFg'
                    : 'text-risk-redFg'
                }`}
              >
                {formatRupees(prepayResult.net_savings_after_penalty)}
              </p>
            </div>
          </div>

          <p className="text-xs text-muted tabular-nums">
            Formula: {prepayResult.formula_summary}
          </p>
        </div>
      )}
    </section>
  );
}
