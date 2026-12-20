import React from 'react';
import { Store } from 'lucide-react';
import { calculateShopOwnerUnits } from '../../../shared/calculator';
import type { CalculationResult } from '../../../shared/types';
import { useI18n } from '../../i18n';

export interface ShopEarningsBarProps {
  calculation: CalculationResult;
  dailyEarnings: number;
  onChangeDailyEarnings: (next: number) => void;
}

const PRESETS = [500, 800, 1200, 2000];

export function ShopEarningsBar({
  calculation,
  dailyEarnings,
  onChangeDailyEarnings,
}: ShopEarningsBarProps) {
  const { t, formatRupees } = useI18n();

  const units = calculateShopOwnerUnits(
    calculation.periodic_installment,
    calculation.upfront_deductions,
    calculation.total_extra_cost,
    dailyEarnings
  );

  return (
    <section className="bg-surface border border-subtle rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Store className="w-4 h-4 text-primary" aria-hidden="true" />
          <h3 className="text-sm font-bold text-ink">{t.shopUnitsTitle}</h3>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {PRESETS.map((val) => {
            const active = Math.round(dailyEarnings) === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => onChangeDailyEarnings(val)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs tabular-nums font-medium border ${
                  active
                    ? 'bg-primary text-white border-primary'
                    : 'bg-canvas text-muted border-subtle hover:text-ink'
                }`}
              >
                {formatRupees(val)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor="daily-earnings-input" className="text-xs text-muted">
          {t.dailyEarningsLabel}:
        </label>
        <input
          id="daily-earnings-input"
          type="number"
          min={100}
          step={50}
          value={dailyEarnings}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && val > 0) {
              onChangeDailyEarnings(val);
            }
          }}
          className="w-28 min-h-[42px] px-3 rounded-lg bg-canvas border border-subtle text-sm font-semibold text-ink tabular-nums"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-subtle">
        <div className="py-1">
          <p className="text-xl font-bold text-ink tabular-nums">
            {units.emi_in_days.toFixed(1)}
          </p>
          <p className="text-xs text-muted">{t.emiTakesDays}</p>
        </div>

        <div className="py-1">
          <p className="text-xl font-bold text-ink tabular-nums">
            {units.upfront_fees_in_days.toFixed(1)}
          </p>
          <p className="text-xs text-muted">{t.upfrontTakesDays}</p>
        </div>

        <div className="py-1">
          <p className="text-xl font-bold text-ink tabular-nums">
            {units.total_extra_cost_in_days.toFixed(1)}
          </p>
          <p className="text-xs text-muted">{t.extraTakesDays}</p>
        </div>
      </div>
    </section>
  );
}
