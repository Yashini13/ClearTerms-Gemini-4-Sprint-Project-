import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cloud,
  HardDrive,
  Trash2,
} from 'lucide-react';
import { SEEDED_APR_BENCHMARKS } from '../../../shared/benchmarks';
import type {
  AuditScanResponse,
  RiskSeverity,
  SavedScanRecord,
} from '../../../shared/types';
import { useI18n } from '../../i18n';

export interface HistoryBenchmarksViewProps {
  scans: readonly SavedScanRecord[];
  activeScan: AuditScanResponse | null;
  firebaseEnabled: boolean;
  userEmail?: string | null;
  onSignIn: () => void;
  onReopenScan: (record: SavedScanRecord) => void;
  onDeleteScan: (scanId: string) => Promise<void>;
}

export function HistoryBenchmarksView({
  scans,
  activeScan,
  firebaseEnabled,
  userEmail,
  onSignIn,
  onReopenScan,
  onDeleteScan,
}: HistoryBenchmarksViewProps) {
  const { locale, t, formatRupees, formatPercent } = useI18n();
  const [riskFilter, setRiskFilter] = useState<'all' | RiskSeverity>('all');

  const filteredScans = scans.filter((s) =>
    riskFilter === 'all' ? true : s.overallRisk === riskFilter
  );

  const comparisonApr =
    activeScan?.calculation.true_apr_nominal ?? scans[0]?.trueApr ?? null;
  const comparisonLabel =
    activeScan?.extraction.lender_name ||
    scans[0]?.lenderName ||
    'Selected Offer';

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Storage Sync Status Header */}
      <section className="bg-surface border border-subtle rounded-xl p-5 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-ink">{t.historyTitle}</h1>
          <p className="text-xs text-muted mt-1 inline-flex items-center gap-1.5">
            {userEmail ? (
              <>
                <Cloud className="w-3.5 h-3.5 text-primary" />
                <span>Synced to Cloud Firestore ({userEmail}) · Zero raw images stored</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5 text-primary" />
                <span>Stored privately on this browser · Zero raw images uploaded to DB</span>
              </>
            )}
          </p>
        </div>

        {firebaseEnabled && !userEmail && (
          <button
            type="button"
            onClick={onSignIn}
            className="touch-target px-4 rounded-xl bg-primary text-white text-xs font-semibold"
          >
            Sign in with Google to Sync
          </button>
        )}
      </section>

      {/* Seeded Fair-Rate Benchmark Comparison View */}
      <section className="bg-surface border border-subtle rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-bold text-ink">{t.benchmarkTitle}</h2>
          </div>
          {comparisonApr !== null && (
            <span className="text-xs font-semibold text-primary tabular-nums">
              {comparisonLabel}: {formatPercent(comparisonApr)} True APR
            </span>
          )}
        </div>

        {/* Mandatory Prominent Seeded Illustrative Data Notice */}
        <p className="px-3 py-2 rounded-lg bg-canvas border border-subtle text-xs text-muted">
          {t.benchmarkSeededNotice}
        </p>

        <div className="space-y-3 pt-1">
          {SEEDED_APR_BENCHMARKS.map((band) => {
            const label =
              locale === 'hi-IN'
                ? band.labelHi
                : locale === 'mr-IN'
                  ? band.labelMr
                  : band.labelEn;

            // Scale 0..50% APR across horizontal bar
            const leftPct = Math.min(92, (band.minAprPct / 50) * 100);
            const widthPct = Math.max(
              6,
              Math.min(100 - leftPct, ((band.maxAprPct - band.minAprPct) / 50) * 100)
            );
            const markerPct =
              comparisonApr !== null
                ? Math.min(98, Math.max(2, (comparisonApr / 50) * 100))
                : null;

            return (
              <div key={band.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">{label}</span>
                  <span className="text-muted tabular-nums">
                    {band.minAprPct}% – {band.maxAprPct}% p.a.
                  </span>
                </div>
                <div className="relative h-3 bg-canvas border border-subtle rounded-full overflow-hidden">
                  <div
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className="absolute inset-y-0 bg-primary/30 rounded-full"
                  />
                  {markerPct !== null && (
                    <div
                      title={`Your offer: ${comparisonApr?.toFixed(2)}%`}
                      style={{ left: `${markerPct}%` }}
                      className="absolute inset-y-0 w-1 bg-risk-redFg"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Filterable Saved Scans List */}
      <section className="bg-surface border border-subtle rounded-xl divide-y divide-subtle">
        <div className="px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 'red', 'yellow', 'green'] as const).map((r) => {
              const active = riskFilter === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRiskFilter(r)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border capitalize ${
                    active
                      ? 'bg-primary text-white border-primary'
                      : 'bg-canvas text-muted border-subtle hover:text-ink'
                  }`}
                >
                  {r === 'all' ? t.filterAll : r}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-muted tabular-nums">
            {filteredScans.length} record(s)
          </span>
        </div>

        {filteredScans.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">
            {t.noSavedScans}
          </div>
        ) : (
          <div className="divide-y divide-subtle">
            {filteredScans.map((rec) => {
              const icon =
                rec.overallRisk === 'red' ? (
                  <AlertTriangle className="w-4 h-4 text-risk-redFg shrink-0" />
                ) : rec.overallRisk === 'yellow' ? (
                  <AlertCircle className="w-4 h-4 text-risk-yellowFg shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-risk-greenFg shrink-0" />
                );

              return (
                <div
                  key={rec.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 flex-wrap hover:bg-canvas transition-opacity"
                >
                  <button
                    type="button"
                    onClick={() => onReopenScan(rec)}
                    className="flex-1 min-w-[200px] text-left space-y-1"
                  >
                    <div className="flex items-center gap-2">
                      {icon}
                      <span className="font-semibold text-sm text-ink">
                        {rec.lenderName || 'Loan Offer'}
                      </span>
                    </div>
                    <p className="text-xs text-muted tabular-nums">
                      {rec.statedRate !== null
                        ? `${rec.statedRate}% stated → `
                        : ''}
                      <strong className="text-ink">
                        {formatPercent(rec.trueApr)} True APR
                      </strong>{' '}
                      · Extra {formatRupees(rec.extraCost)} ·{' '}
                      {new Date(rec.createdAt).toLocaleDateString()}
                    </p>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onReopenScan(rec)}
                      className="touch-target px-3 rounded-lg bg-canvas border border-subtle text-xs font-semibold text-primary"
                    >
                      Open Audit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteScan(rec.id)}
                      aria-label="Delete saved scan"
                      className="touch-target p-2.5 rounded-lg text-muted hover:text-risk-redFg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
