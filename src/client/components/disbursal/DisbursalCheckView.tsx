import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  ImageUp,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { verifyDisbursalDelta } from '../../../shared/calculator';
import type {
  AuditScanResponse,
  CounterPromiseReceiptPayload,
  DisbursalCheckResult,
  SavedScanRecord,
} from '../../../shared/types';
import { useI18n } from '../../i18n';
import {
  preprocessOfferImage,
  verifyCounterReceiptRequest,
  verifyDisbursalRequest,
} from '../../lib/apiClient';

export interface DisbursalCheckViewProps {
  activeScan: AuditScanResponse | null;
  savedScans: readonly SavedScanRecord[];
  onAttachCheckToScan: (
    scanId: string,
    check: DisbursalCheckResult
  ) => Promise<void>;
}

const SAMPLE_MISMATCH_SMS =
  'Dear Customer, Your A/c XX4821 is credited with INR 44,250.00 on 19-Dec-2026 by PRAGATI MICROFINANCE (Ref IMPS635412). Processing/Doc Deducted.';

export function DisbursalCheckView({
  activeScan,
  savedScans,
  onAttachCheckToScan,
}: DisbursalCheckViewProps) {
  const { t, formatRupees } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedScanId, setSelectedScanId] = useState<string>('');
  const [promisedNet, setPromisedNet] = useState<number>(
    activeScan?.calculation.net_disbursed ?? 45750
  );
  const [smsText, setSmsText] = useState('');
  const [imageBase64, setImageBase64] = useState<string | undefined>(undefined);
  const [imageName, setImageName] = useState<string | null>(null);

  const [receiptToken, setReceiptToken] = useState('');
  const [verifiedReceipt, setVerifiedReceipt] =
    useState<CounterPromiseReceiptPayload | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<DisbursalCheckResult | null>(
    null
  );
  const [manualActualOverride, setManualActualOverride] = useState<string>('');
  const [attachedSaved, setAttachedSaved] = useState(false);

  const handleSelectSavedScan = (scanId: string) => {
    setSelectedScanId(scanId);
    const match = savedScans.find((s) => s.id === scanId);
    if (match) {
      setPromisedNet(match.netReceived);
    }
  };

  const handleVerifyReceiptToken = async (rawToken: string) => {
    setReceiptToken(rawToken);
    if (!rawToken.trim()) {
      setVerifiedReceipt(null);
      return;
    }
    const check = await verifyCounterReceiptRequest(rawToken.trim());
    if (check.valid && check.payload) {
      setVerifiedReceipt(check.payload);
      setPromisedNet(check.payload.promisedNetDisbursal);
      setError(null);
    } else {
      setVerifiedReceipt(null);
      setError(check.error || 'Receipt token signature is invalid.');
    }
  };

  const handleScreenshotSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await preprocessOfferImage(file);
      setImageBase64(processed.base64DataUrl);
      setImageName(file.name);
      URL.revokeObjectURL(processed.previewObjectUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not read screenshot.'
      );
    }
    e.target.value = '';
  };

  const handleRunVerification = async () => {
    setLoading(true);
    setError(null);
    setAttachedSaved(false);
    try {
      const res = await verifyDisbursalRequest({
        expectedNetDisbursal: promisedNet,
        imageBase64,
        smsText: smsText.trim() || undefined,
        receiptToken: receiptToken.trim() || undefined,
      });
      setCheckResult(res.checkResult);
      setManualActualOverride(String(res.checkResult.actual_credited));
      if (res.verifiedReceipt) {
        setVerifiedReceipt(res.verifiedReceipt);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSampleSms = () => {
    setPromisedNet(45750);
    setSmsText(SAMPLE_MISMATCH_SMS);
    const instant = verifyDisbursalDelta(45750, 44250, {
      creditDate: '19-Dec-2026',
      referenceText: 'IMPS635412',
    });
    setCheckResult(instant);
    setManualActualOverride('44250');
    setError(null);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleScreenshotSelect}
        className="hidden"
      />

      <section className="bg-surface border border-subtle rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-ink">
            {t.disbursalTitle}
          </h1>
          <p className="text-sm text-muted mt-1">{t.disbursalSubtitle}</p>
        </div>

        {/* Step 1: Select Saved Scan or Promised Net Disbursal */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {savedScans.length > 0 && (
            <label className="block text-xs text-muted">
              {t.selectSavedScanLabel}
              <select
                value={selectedScanId}
                onChange={(e) => handleSelectSavedScan(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 rounded-lg bg-canvas border border-subtle text-sm text-ink"
              >
                <option value="">Manual / Current Offer</option>
                {savedScans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.lenderName || 'Loan'} — {formatRupees(s.netReceived)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block text-xs text-muted">
            {t.promisedNetLabel}
            <input
              type="number"
              min={1}
              value={promisedNet}
              onChange={(e) => setPromisedNet(Math.max(0, Number(e.target.value)))}
              className="mt-1 w-full min-h-[44px] px-3 rounded-lg bg-canvas border border-subtle text-sm font-bold text-ink tabular-nums"
            />
          </label>
        </div>

        {/* Optional Counter Promise Signed Receipt Verifier (Priority #4) */}
        <div className="space-y-1.5">
          <label className="block text-xs text-muted">
            {t.verifyReceiptQrLabel}
            <input
              type="text"
              value={receiptToken}
              onChange={(e) => handleVerifyReceiptToken(e.target.value)}
              placeholder="Paste signed receipt token (<payload>.<hmac>)"
              className="mt-1 w-full min-h-[42px] px-3 rounded-lg bg-canvas border border-subtle text-xs text-ink font-mono"
            />
          </label>

          {verifiedReceipt && (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-risk-greenFg">
              <ShieldCheck className="w-4 h-4" />
              <span>
                Signature Verified: {verifiedReceipt.lenderName} promised{' '}
                {formatRupees(verifiedReceipt.promisedNetDisbursal)}
              </span>
            </div>
          )}
        </div>

        {/* Step 2: Upload Bank SMS / Passbook Screenshot or Paste SMS */}
        <div className="space-y-3 pt-2 border-t border-subtle">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-canvas border border-subtle text-xs font-semibold text-ink inline-flex items-center gap-2 hover:border-primary"
            >
              <ImageUp className="w-4 h-4 text-primary" />
              <span>
                {imageName
                  ? `Selected: ${imageName}`
                  : t.uploadSmsScreenshotBtn}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleSms}
              className="min-h-[44px] px-3.5 rounded-xl bg-primary-light text-primary text-xs font-semibold"
            >
              Try Fictional SMS Shortfall Demo
            </button>
          </div>

          <textarea
            rows={3}
            value={smsText}
            onChange={(e) => setSmsText(e.target.value)}
            placeholder={t.pasteSmsPlaceholder}
            className="w-full p-3 rounded-lg bg-canvas border border-subtle text-sm text-ink"
          />

          <button
            type="button"
            disabled={loading}
            onClick={handleRunVerification}
            className="min-h-[48px] w-full sm:w-auto px-6 rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileCheck2 className="w-4 h-4" />
            )}
            <span>{t.runDisbursalCheckBtn}</span>
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-risk-redBg border border-risk-redBorder text-xs text-risk-redFg flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Step 3: Deterministic Disbursal Shortfall Verdict */}
      {checkResult && (
        <section
          className={`border rounded-xl p-5 space-y-4 ${
            checkResult.mismatch_detected
              ? 'bg-risk-redBg border-risk-redBorder'
              : 'bg-risk-greenBg border-risk-greenBorder'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {checkResult.mismatch_detected ? (
              <AlertTriangle className="w-5 h-5 text-risk-redFg shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-risk-greenFg shrink-0 mt-0.5" />
            )}
            <div>
              <h2
                className={`text-lg font-bold ${
                  checkResult.mismatch_detected
                    ? 'text-risk-redFg'
                    : 'text-risk-greenFg'
                }`}
              >
                {checkResult.mismatch_detected
                  ? t.mismatchFoundHeadline
                  : t.disbursalMatchesHeadline}
              </h2>
              <p className="text-xs text-muted tabular-nums mt-0.5">
                {checkResult.working_step.substituted_equation}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-surface rounded-lg p-4 border border-subtle">
            <div>
              <p className="text-xs text-muted">Promised In-Hand</p>
              <p className="text-lg font-bold text-ink tabular-nums">
                {formatRupees(checkResult.expected_net)}
              </p>
            </div>

            <div>
              <p className="text-xs text-muted">Actual Bank Credit</p>
              <input
                type="number"
                value={manualActualOverride}
                onChange={(e) => {
                  setManualActualOverride(e.target.value);
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0) {
                    setCheckResult(verifyDisbursalDelta(promisedNet, n));
                  }
                }}
                className="mt-0.5 w-full min-h-[38px] px-2.5 rounded border border-subtle text-base font-bold text-ink tabular-nums"
              />
            </div>

            <div>
              <p className="text-xs text-muted">Undisclosed Deduction</p>
              <p
                className={`text-lg font-bold tabular-nums ${
                  checkResult.mismatch_detected
                    ? 'text-risk-redFg'
                    : 'text-risk-greenFg'
                }`}
              >
                {formatRupees(checkResult.undisclosed_deduction)} (
                {checkResult.variance_percent.toFixed(1)}%)
              </p>
            </div>
          </div>

          {selectedScanId && (
            <button
              type="button"
              onClick={async () => {
                await onAttachCheckToScan(selectedScanId, checkResult);
                setAttachedSaved(true);
              }}
              className="touch-target px-4 rounded-lg bg-surface border border-subtle text-xs font-semibold text-ink"
            >
              {attachedSaved
                ? 'Saved to Scan Record'
                : 'Attach Verification to Saved Scan'}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
