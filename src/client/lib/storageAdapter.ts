import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  DEFAULT_DAILY_EARNINGS_INR,
  DEFAULT_LOCALE,
} from '../../shared/constants';
import type {
  AuditScanResponse,
  DisbursalCheckResult,
  SavedScanRecord,
  SupportedLocale,
} from '../../shared/types';
import { getFirestoreInstance } from './firebaseClient';

const LOCAL_SCANS_KEY = 'clearterms_scans_v1';
const LOCAL_PREFS_KEY = 'clearterms_prefs_v1';
const MAX_SAVED_SCANS = 25;

export interface UserPreferences {
  preferredLanguage: SupportedLocale;
  defaultDailyEarnings: number;
}

function readLocalScans(): SavedScanRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_SCANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedScanRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalScans(records: SavedScanRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_SCANS_KEY,
      JSON.stringify(records.slice(0, MAX_SAVED_SCANS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Strips any accidental image/blob URLs before persisting to localStorage or Firestore.
 */
export function buildPrivacySafeScanRecord(
  audit: AuditScanResponse,
  locale: SupportedLocale,
  existingId?: string
): SavedScanRecord {
  const id =
    existingId ||
    `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    createdAt: Date.now(),
    offerHash: audit.offerHash.slice(0, 128),
    sampleId: audit.sampleId,
    language: locale,
    lenderName: audit.extraction.lender_name
      ? audit.extraction.lender_name.slice(0, 120)
      : null,
    offerCategory: audit.extraction.offer_category,
    statedRate: audit.extraction.stated_rate,
    rateType: audit.extraction.rate_type,
    trueApr: audit.calculation.true_apr_nominal,
    amountSanctioned: audit.calculation.amount_sanctioned,
    netReceived: audit.calculation.net_disbursed,
    totalRepayment: audit.calculation.total_repayment,
    extraCost: audit.calculation.total_extra_cost,
    overallRisk: audit.overallRisk,
    extraction: audit.extraction,
    calculation: audit.calculation,
    flags: audit.flags,
    decisionSummary: audit.decisionSummary,
    verdictText: audit.verdict.verdict_text.slice(0, 1800),
    lenderQuestions: audit.verdict.ask_lender_questions.slice(0, 3),
    mathVerified: audit.numericGuard.math_verified_badge,
    checks: [],
  };
}

export function getUserPreferences(): UserPreferences {
  if (typeof window === 'undefined') {
    return {
      preferredLanguage: DEFAULT_LOCALE,
      defaultDailyEarnings: DEFAULT_DAILY_EARNINGS_INR,
    };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) {
      return {
        preferredLanguage: DEFAULT_LOCALE,
        defaultDailyEarnings: DEFAULT_DAILY_EARNINGS_INR,
      };
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const lang =
      parsed.preferredLanguage === 'hi-IN' ||
      parsed.preferredLanguage === 'mr-IN' ||
      parsed.preferredLanguage === 'en-IN'
        ? parsed.preferredLanguage
        : DEFAULT_LOCALE;
    const daily =
      typeof parsed.defaultDailyEarnings === 'number' &&
      parsed.defaultDailyEarnings > 0
        ? parsed.defaultDailyEarnings
        : DEFAULT_DAILY_EARNINGS_INR;
    return { preferredLanguage: lang, defaultDailyEarnings: daily };
  } catch {
    return {
      preferredLanguage: DEFAULT_LOCALE,
      defaultDailyEarnings: DEFAULT_DAILY_EARNINGS_INR,
    };
  }
}

export async function saveUserPreferences(
  prefs: UserPreferences,
  uid?: string | null
): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore
    }
  }
  const db = getFirestoreInstance();
  if (db && uid) {
    try {
      await setDoc(
        doc(db, 'users', uid),
        {
          preferredLanguage: prefs.preferredLanguage,
          defaultDailyEarnings: prefs.defaultDailyEarnings,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    } catch {
      // Keep local prefs as fallback
    }
  }
}

export async function listSavedScans(
  uid?: string | null
): Promise<SavedScanRecord[]> {
  const db = getFirestoreInstance();
  if (db && uid) {
    try {
      const q = query(
        collection(db, 'users', uid, 'scans'),
        orderBy('createdAt', 'desc'),
        limit(MAX_SAVED_SCANS)
      );
      const snap = await getDocs(q);
      const docs = snap.docs.map((d) => d.data() as SavedScanRecord);
      if (docs.length > 0) {
        return docs;
      }
    } catch {
      // Fall back to local scans on network/rules error
    }
  }
  return readLocalScans();
}

export async function saveScanRecord(
  audit: AuditScanResponse,
  locale: SupportedLocale,
  uid?: string | null
): Promise<SavedScanRecord> {
  const record = buildPrivacySafeScanRecord(audit, locale);
  const current = readLocalScans().filter((r) => r.offerHash !== record.offerHash);
  writeLocalScans([record, ...current]);

  const db = getFirestoreInstance();
  if (db && uid) {
    try {
      // Compact Firestore document strictly adhering to firestore.rules schema
      await setDoc(doc(db, 'users', uid, 'scans', record.id), {
        id: record.id,
        createdAt: record.createdAt,
        offerHash: record.offerHash,
        sampleId: record.sampleId ?? null,
        language: record.language,
        lenderName: record.lenderName,
        offerCategory: record.offerCategory,
        statedRate: record.statedRate,
        rateType: record.rateType,
        trueApr: record.trueApr,
        amountSanctioned: record.amountSanctioned,
        netReceived: record.netReceived,
        totalRepayment: record.totalRepayment,
        extraCost: record.extraCost,
        overallRisk: record.overallRisk,
        extraction: record.extraction,
        calculation: record.calculation,
        flags: record.flags,
        decisionSummary: record.decisionSummary,
        verdictText: record.verdictText,
        lenderQuestions: record.lenderQuestions,
        mathVerified: record.mathVerified,
      });
    } catch {
      // Saved locally regardless
    }
  }

  return record;
}

export async function deleteSavedScan(
  scanId: string,
  uid?: string | null
): Promise<void> {
  const next = readLocalScans().filter((r) => r.id !== scanId);
  writeLocalScans(next);

  const db = getFirestoreInstance();
  if (db && uid) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'scans', scanId));
    } catch {
      // Ignore
    }
  }
}

export async function attachDisbursalCheckToScan(
  scanId: string,
  check: DisbursalCheckResult,
  uid?: string | null
): Promise<void> {
  const scans = readLocalScans();
  const updated = scans.map((s) =>
    s.id === scanId ? { ...s, checks: [check, ...(s.checks ?? [])] } : s
  );
  writeLocalScans(updated);

  const db = getFirestoreInstance();
  if (db && uid) {
    try {
      const checkId = `chk_${Date.now()}`;
      await setDoc(doc(db, 'users', uid, 'scans', scanId, 'checks', checkId), {
        id: checkId,
        createdAt: Date.now(),
        expectedNet: check.expected_net,
        actualCredited: check.actual_credited,
        undisclosedDeduction: check.undisclosed_deduction,
        variancePercent: check.variance_percent,
        mismatchDetected: check.mismatch_detected,
        creditDate: check.credit_date ?? null,
      });
    } catch {
      // Local update preserved
    }
  }
}
