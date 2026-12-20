import { buildDemoSampleAudit } from '../../shared/samplesData';
import type {
  AuditScanResponse,
  CounterPromiseReceiptPayload,
  DisbursalCheckResult,
  DisbursalProofExtraction,
  NumericGuardReport,
  OfferExtraction,
  SupportedLocale,
} from '../../shared/types';

let analyzeInFlight = false;

export async function sha256HexBrowser(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(hashBuffer);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `fallback_${buffer.byteLength}_${Date.now()}`;
}

/**
 * Downscales oversized phone camera photos (12MP+) on HTML5 canvas to max 1600px
 * JPEG (quality 0.85) so uploads stay sharp for OCR and well below the 4 MB cap.
 */
export async function preprocessOfferImage(file: File): Promise<{
  base64DataUrl: string;
  previewObjectUrl: string;
  sha256: string;
}> {
  const previewObjectUrl = URL.createObjectURL(file);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(new Error('Could not decode selected image file.'));
    el.src = previewObjectUrl;
  });

  const maxDim = 1600;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image compression failed.'))),
      'image/jpeg',
      0.85
    );
  });

  const arrayBuf = await blob.arrayBuffer();
  const sha256 = await sha256HexBrowser(arrayBuf);

  const base64DataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed reading compressed image.'));
    reader.readAsDataURL(blob);
  });

  return {
    base64DataUrl,
    previewObjectUrl,
    sha256,
  };
}

export async function analyzeOfferRequest(params: {
  sampleId?: string;
  imageBase64?: string;
  locale: SupportedLocale;
  dailyEarnings: number;
  demoMode?: boolean;
  uid?: string | null;
}): Promise<AuditScanResponse> {
  // Zero-network local execution for the 4 synthetic demo samples
  if (params.sampleId) {
    const localDemo = buildDemoSampleAudit(
      params.sampleId,
      params.locale,
      params.dailyEarnings
    );
    if (localDemo) {
      return localDemo;
    }
  }

  if (analyzeInFlight) {
    throw new Error('An offer scan is already in progress.');
  }

  analyzeInFlight = true;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (params.uid) {
      headers['X-ClearTerms-Uid'] = params.uid;
    }

    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sampleId: params.sampleId,
        imageBase64: params.imageBase64,
        locale: params.locale,
        dailyEarnings: params.dailyEarnings,
        demoMode: params.demoMode,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        (data as { error?: string }).error ||
          `Offer analysis failed (HTTP ${res.status}).`
      );
    }
    return data as AuditScanResponse;
  } finally {
    analyzeInFlight = false;
  }
}

export async function fetchWsSessionTicket(uid?: string | null): Promise<{
  ticket: string;
  expiresAt: number;
  maxSessionSeconds: number;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (uid) headers['X-ClearTerms-Uid'] = uid;

  const res = await fetch('/api/session', {
    method: 'POST',
    headers,
    body: '{}',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || 'Could not obtain Live session ticket.'
    );
  }
  return data as {
    ticket: string;
    expiresAt: number;
    maxSessionSeconds: number;
  };
}

export async function verifyDisbursalRequest(params: {
  expectedNetDisbursal: number;
  actualCreditedManual?: number;
  imageBase64?: string;
  smsText?: string;
  receiptToken?: string;
}): Promise<{
  disbursalProof: DisbursalProofExtraction;
  checkResult: DisbursalCheckResult;
  verifiedReceipt?: CounterPromiseReceiptPayload;
}> {
  const res = await fetch('/api/verify-disbursal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || 'Disbursal verification failed.'
    );
  }
  return data as {
    disbursalProof: DisbursalProofExtraction;
    checkResult: DisbursalCheckResult;
    verifiedReceipt?: CounterPromiseReceiptPayload;
  };
}

export async function sendLiveFallbackRequest(params: {
  audioBase64?: string;
  frameBase64?: string;
  textQuestion?: string;
  activeExtraction?: OfferExtraction | null;
  locale: SupportedLocale;
  dailyEarnings: number;
}): Promise<{
  transcript: string;
  detectedLocale?: SupportedLocale;
  bulletPoints?: string[];
  spokenText?: string;
  answerText: string;
  audioBase64?: string;
  numericGuard?: NumericGuardReport;
  toolCard?: {
    title: string;
    trueApr: string;
    lateOneCost: string;
    prepayCost: string;
  };
}> {
  const res = await fetch('/api/live-fallback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || 'Voice fallback request failed.'
    );
  }
  return data as {
    transcript: string;
    detectedLocale?: SupportedLocale;
    bulletPoints?: string[];
    spokenText?: string;
    answerText: string;
    audioBase64?: string;
    numericGuard?: NumericGuardReport;
    toolCard?: {
      title: string;
      trueApr: string;
      lateOneCost: string;
      prepayCost: string;
    };
  };
}

export async function signCounterReceiptRequest(
  payload: Omit<CounterPromiseReceiptPayload, 'v' | 'ts'>
): Promise<{
  token: string;
  signedAt: number;
  payload: CounterPromiseReceiptPayload;
}> {
  const res = await fetch('/api/receipt/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || 'Failed to sign Counter Receipt.'
    );
  }
  return data as {
    token: string;
    signedAt: number;
    payload: CounterPromiseReceiptPayload;
  };
}

export async function verifyCounterReceiptRequest(token: string): Promise<{
  valid: boolean;
  payload?: CounterPromiseReceiptPayload;
  error?: string;
}> {
  const res = await fetch('/api/receipt/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return (await res.json().catch(() => ({ valid: false }))) as {
    valid: boolean;
    payload?: CounterPromiseReceiptPayload;
    error?: string;
  };
}
