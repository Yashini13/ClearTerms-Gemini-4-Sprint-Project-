import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { calculateLoanAudit } from '../shared/calculator';
import {
  buildCalculatorAllowlist,
  buildDeterministicFallbackVerdict,
  enforceNumericGuard,
} from '../shared/numericGuard';
import { evaluateOfferRules } from '../shared/rulesEngine';
import type { DemoSampleDefinition } from '../shared/samplesData';
import type {
  AuditScanResponse,
  DisbursalCheckResult,
  OfferExtraction,
  SavedScanRecord,
  SupportedLocale,
} from '../shared/types';
import { DisbursalCheckView } from './components/disbursal/DisbursalCheckView';
import { HistoryBenchmarksView } from './components/history/HistoryBenchmarksView';
import { BottomNav } from './components/layout/BottomNav';
import { FooterDisclaimer } from './components/layout/FooterDisclaimer';
import { HeaderBar, type AppTab } from './components/layout/HeaderBar';
import { LiveAdvisorView } from './components/live/LiveAdvisorView';
import { ScanCaptureView } from './components/scan/ScanCaptureView';
import { AuditResultView } from './components/verdict/AuditResultView';
import { I18nProvider } from './i18n';
import { analyzeOfferRequest, preprocessOfferImage } from './lib/apiClient';
import {
  initFirebaseRuntime,
  isFirebaseReady,
  signInWithGooglePopup,
  signOutFirebaseUser,
  subscribeAuthUser,
} from './lib/firebaseClient';
import {
  attachDisbursalCheckToScan,
  deleteSavedScan,
  getUserPreferences,
  listSavedScans,
  saveScanRecord,
  saveUserPreferences,
} from './lib/storageAdapter';

export function App() {
  const initialPrefs = getUserPreferences();
  const [locale, setLocaleState] = useState<SupportedLocale>(
    initialPrefs.preferredLanguage
  );
  const [dailyEarnings, setDailyEarningsState] = useState<number>(
    initialPrefs.defaultDailyEarnings
  );
  const [demoMode, setDemoMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('demo') === '1';
  });

  const [activeTab, setActiveTab] = useState<AppTab>('scan');
  const [firebaseReady, setFirebaseReady] = useState<boolean>(() =>
    isFirebaseReady()
  );
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [activeScan, setActiveScan] = useState<AuditScanResponse | null>(null);
  const [originalExtraction, setOriginalExtraction] =
    useState<OfferExtraction | null>(null);
  const [isEditedByUser, setIsEditedByUser] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [savedScans, setSavedScans] = useState<SavedScanRecord[]>([]);

  // Check server health for default Demo Mode flag
  useEffect(() => {
    fetch('/api/healthz')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { demoModeDefault?: boolean; hasGeminiKey?: boolean } | null) => {
        if (data?.demoModeDefault) {
          setDemoMode(true);
        }
      })
      .catch(() => null);
  }, []);

  // Initialize Firebase runtime config (Cloud Run serves public config via /api/firebase-config)
  useEffect(() => {
    let active = true;
    initFirebaseRuntime().then((ready) => {
      if (active && ready) {
        setFirebaseReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Optional Firebase Auth subscription once Firebase is initialized
  useEffect(() => {
    if (!firebaseReady) return;
    const unsub = subscribeAuthUser((u) => {
      setAuthUser(u);
    });
    return unsub;
  }, [firebaseReady]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google Sign-In failed. Check popup permissions and authorized domains.';
      setAuthError(msg);
    }
  }, []);

  // Load saved history
  const refreshHistory = useCallback(async () => {
    const list = await listSavedScans(authUser?.uid);
    setSavedScans(list);
  }, [authUser?.uid]);

  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  // Revoke ephemeral blob URL on cleanup
  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const handleSetLocale = useCallback(
    (nextLocale: SupportedLocale) => {
      setLocaleState(nextLocale);
      saveUserPreferences(
        { preferredLanguage: nextLocale, defaultDailyEarnings: dailyEarnings },
        authUser?.uid
      );

      // Re-localize active demo/edited scan verdict deterministically when switching language
      setActiveScan((prev) => {
        if (!prev) return null;
        if (prev.sampleId || isEditedByUser || demoMode) {
          const fallback = buildDeterministicFallbackVerdict(
            prev.extraction,
            prev.calculation,
            prev.overallRisk,
            nextLocale
          );
          return {
            ...prev,
            verdict: {
              locale: nextLocale,
              verdict_text: fallback.verdictText,
              ask_lender_questions: fallback.questions,
            },
          };
        }
        return prev;
      });
    },
    [dailyEarnings, authUser?.uid, isEditedByUser, demoMode]
  );

  const handleSetDailyEarnings = useCallback(
    (nextDaily: number) => {
      setDailyEarningsState(nextDaily);
      saveUserPreferences(
        { preferredLanguage: locale, defaultDailyEarnings: nextDaily },
        authUser?.uid
      );
    },
    [locale, authUser?.uid]
  );

  const clearPreviewUrl = () => {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(null);
  };

  const handleSelectSample = async (sample: DemoSampleDefinition) => {
    setScanError(null);
    clearPreviewUrl();
    setIsAnalyzing(true);
    try {
      const targetLocale = sample.defaultLocale || locale;
      if (targetLocale !== locale) {
        setLocaleState(targetLocale);
      }
      const res = await analyzeOfferRequest({
        sampleId: sample.id,
        locale: targetLocale,
        dailyEarnings,
        demoMode: true,
        uid: authUser?.uid,
      });
      setImagePreviewUrl(sample.imageUrl);
      setActiveScan(res);
      setOriginalExtraction(res.extraction);
      setIsEditedByUser(false);
      setHighlightedId('true_apr_nominal');
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to load sample offer.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectFile = async (file: File) => {
    setScanError(null);
    clearPreviewUrl();
    setIsAnalyzing(true);
    try {
      const { base64DataUrl, previewObjectUrl } =
        await preprocessOfferImage(file);
      setImagePreviewUrl(previewObjectUrl);

      const res = await analyzeOfferRequest({
        imageBase64: base64DataUrl,
        locale,
        dailyEarnings,
        demoMode,
        uid: authUser?.uid,
      });
      setActiveScan(res);
      setOriginalExtraction(res.extraction);
      setIsEditedByUser(false);
      setHighlightedId('true_apr_nominal');
    } catch (err) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'Could not read this loan image. Please try a clearer photo.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Instant <5ms client-side recalculation when user edits OCR fields
  const recomputeFromEditedExtraction = (
    nextExtraction: OfferExtraction,
    editedFlag: boolean
  ) => {
    if (!activeScan) return;
    const calculation = calculateLoanAudit(nextExtraction, { dailyEarnings });
    const { flags, overallRisk } = evaluateOfferRules(
      nextExtraction,
      calculation
    );
    const allowlist = buildCalculatorAllowlist(
      nextExtraction,
      calculation,
      flags
    );
    const det = buildDeterministicFallbackVerdict(
      nextExtraction,
      calculation,
      overallRisk,
      locale
    );
    const numericGuard = enforceNumericGuard({
      verdictText: det.verdictText,
      questions: det.questions,
      allowlist,
      offer: nextExtraction,
      calculation,
      overallRisk,
      locale,
    });

    setIsEditedByUser(editedFlag);
    setActiveScan({
      ...activeScan,
      extraction: nextExtraction,
      calculation,
      flags,
      overallRisk,
      verdict: {
        locale,
        verdict_text: numericGuard.sanitized_verdict,
        ask_lender_questions: numericGuard.sanitized_questions,
      },
      numericGuard: {
        ...numericGuard,
        used_deterministic_fallback: false,
      },
    });
  };

  const handleSaveCurrentScan = async () => {
    if (!activeScan) return;
    await saveScanRecord(activeScan, locale, authUser?.uid);
    await refreshHistory();
  };

  const handleReopenSavedScan = (rec: SavedScanRecord) => {
    clearPreviewUrl();
    if (rec.sampleId) {
      setImagePreviewUrl(`/samples/${rec.sampleId}.svg`);
    }
    setActiveScan({
      offerHash: rec.offerHash,
      sampleId: rec.sampleId,
      extraction: rec.extraction,
      calculation: rec.calculation,
      flags: rec.flags,
      overallRisk: rec.overallRisk,
      decisionSummary: rec.decisionSummary,
      verdict: {
        locale: rec.language,
        verdict_text: rec.verdictText,
        ask_lender_questions: rec.lenderQuestions,
      },
      numericGuard: {
        verified: true,
        math_verified_badge: rec.mathVerified,
        flagged_tokens: [],
        used_deterministic_fallback: false,
        sanitized_verdict: rec.verdictText,
        sanitized_questions: rec.lenderQuestions,
      },
      cached: true,
    });
    setOriginalExtraction(rec.extraction);
    setIsEditedByUser(false);
    setActiveTab('scan');
  };

  return (
    <I18nProvider locale={locale} setLocale={handleSetLocale}>
      <div className="min-h-screen bg-canvas text-ink flex flex-col">
        <HeaderBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          demoMode={demoMode}
          onToggleDemoMode={() => setDemoMode((d) => !d)}
          firebaseEnabled={firebaseReady}
          userEmail={authUser?.email ?? null}
          onSignIn={handleGoogleSignIn}
          onSignOut={() => {
            setAuthError(null);
            signOutFirebaseUser().catch(() => null);
          }}
        />

        {authError && (
          <div
            role="alert"
            className="bg-risk-redBg border-b border-risk-redBorder px-4 py-2.5 text-xs text-risk-redFg flex items-center justify-between gap-3 max-w-full"
          >
            <span className="max-w-5xl mx-auto flex-1">{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              aria-label="Dismiss sign-in error"
              className="font-bold px-2 py-0.5 hover:opacity-75"
            >
              ×
            </button>
          </div>
        )}

        <main className="flex-1">
          {activeTab === 'scan' &&
            (activeScan ? (
              <AuditResultView
                audit={activeScan}
                imageUrl={imagePreviewUrl}
                locale={locale}
                demoMode={demoMode}
                dailyEarnings={dailyEarnings}
                onChangeDailyEarnings={handleSetDailyEarnings}
                highlightedId={highlightedId}
                onChangeHighlightedId={setHighlightedId}
                isEditedByUser={isEditedByUser}
                onUpdateExtraction={(next) =>
                  recomputeFromEditedExtraction(next, true)
                }
                onResetExtraction={() => {
                  if (originalExtraction) {
                    recomputeFromEditedExtraction(originalExtraction, false);
                  }
                }}
                onSaveToHistory={handleSaveCurrentScan}
                onScanAnother={() => {
                  clearPreviewUrl();
                  setActiveScan(null);
                  setOriginalExtraction(null);
                  setIsEditedByUser(false);
                }}
                onOpenDisbursalCheck={() => setActiveTab('check')}
                onOpenLiveAdvisorWithContext={() => setActiveTab('live')}
              />
            ) : (
              <ScanCaptureView
                isAnalyzing={isAnalyzing}
                errorMessage={scanError}
                onSelectFile={handleSelectFile}
                onSelectSample={handleSelectSample}
                onOpenLiveAdvisor={() => setActiveTab('live')}
              />
            ))}

          {activeTab === 'live' && (
            <LiveAdvisorView
              activeScan={activeScan}
              locale={locale}
              dailyEarnings={dailyEarnings}
              demoMode={demoMode}
              uid={authUser?.uid}
            />
          )}

          {activeTab === 'check' && (
            <DisbursalCheckView
              activeScan={activeScan}
              savedScans={savedScans}
              onAttachCheckToScan={async (
                scanId: string,
                check: DisbursalCheckResult
              ) => {
                await attachDisbursalCheckToScan(scanId, check, authUser?.uid);
                await refreshHistory();
              }}
            />
          )}

          {activeTab === 'history' && (
            <HistoryBenchmarksView
              scans={savedScans}
              activeScan={activeScan}
              firebaseEnabled={firebaseReady}
              userEmail={authUser?.email ?? null}
              onSignIn={handleGoogleSignIn}
              onReopenScan={handleReopenSavedScan}
              onDeleteScan={async (id) => {
                await deleteSavedScan(id, authUser?.uid);
                await refreshHistory();
              }}
            />
          )}
        </main>

        <FooterDisclaimer />
        <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
      </div>
    </I18nProvider>
  );
}

export default App;
