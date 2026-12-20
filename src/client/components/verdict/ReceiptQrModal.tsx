import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { AuditScanResponse } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { signCounterReceiptRequest } from '../../lib/apiClient';

export interface ReceiptQrModalProps {
  audit: AuditScanResponse;
  onClose: () => void;
}

export function ReceiptQrModal({ audit, onClose }: ReceiptQrModalProps) {
  const { formatRupees, formatPercent } = useI18n();
  const [token, setToken] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    signCounterReceiptRequest({
      offerHash: audit.offerHash,
      lenderName: audit.extraction.lender_name || 'Counter Loan Offer',
      sanctioned: audit.calculation.amount_sanctioned,
      promisedNetDisbursal: audit.calculation.net_disbursed,
      trueApr: audit.calculation.true_apr_nominal,
      emi: audit.calculation.periodic_installment,
      tenureMonths: audit.calculation.payment_count,
      riskLevel: audit.overallRisk,
    })
      .then(async (res) => {
        if (cancelled) return;
        setToken(res.token);
        const dataUrl = await QRCode.toDataURL(res.token, {
          width: 240,
          margin: 2,
          color: { dark: '#0F172A', light: '#FFFFFF' },
        });
        if (!cancelled) {
          setQrDataUrl(dataUrl);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not sign Counter Promise receipt.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [audit]);

  const copyToken = async () => {
    if (!token) return;
    await navigator.clipboard.writeText(token).catch(() => null);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Counter Promise Signed Receipt"
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
    >
      <div className="bg-surface border border-subtle rounded-xl max-w-md w-full overflow-hidden">
        <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-ink">
              Signed Counter Promise Receipt
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="touch-target p-2 text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error ? (
            <p className="text-sm text-risk-redFg">{error}</p>
          ) : !qrDataUrl ? (
            <div className="py-8 flex flex-col items-center gap-2 text-muted text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span>Signing HMAC-SHA256 Counter Receipt...</span>
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center bg-canvas border border-subtle rounded-xl p-4 gap-2">
                <img
                  src={qrDataUrl}
                  alt="Signed Counter Promise QR code"
                  className="w-48 h-48 rounded border border-subtle bg-white"
                />
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-risk-greenFg">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>HMAC-SHA256 Signed · Zero Raw Images Stored</span>
                </span>
              </div>

              <div className="text-xs space-y-1.5 border-t border-subtle pt-3 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-muted">Lender:</span>
                  <span className="font-semibold text-ink">
                    {audit.extraction.lender_name || 'Unspecified'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Promised In-Hand Cash:</span>
                  <span className="font-bold text-ink">
                    {formatRupees(audit.calculation.net_disbursed)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Verified True APR:</span>
                  <span className="font-bold text-ink">
                    {formatPercent(audit.calculation.true_apr_nominal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <a
                  href={qrDataUrl}
                  download={`clearterms-receipt-${Date.now()}.png`}
                  className="touch-target rounded-lg bg-primary text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download QR</span>
                </a>
                <button
                  type="button"
                  onClick={copyToken}
                  className="touch-target rounded-lg bg-canvas border border-subtle text-ink text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-risk-greenFg" />
                      <span>Copied Token</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Token</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
