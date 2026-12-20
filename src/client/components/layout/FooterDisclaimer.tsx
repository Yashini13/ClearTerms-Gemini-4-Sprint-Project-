import React, { useEffect, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useI18n } from '../../i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function FooterDisclaimer() {
  const { t } = useI18n();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
    };
  }, []);

  const triggerInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => null);
    setDeferredPrompt(null);
  };

  return (
    <div className="mt-auto pb-[76px] lg:pb-0">
      {!isOnline && (
        <div
          role="status"
          className="bg-risk-yellowBg border-t border-risk-yellowBorder px-4 py-2.5 text-xs text-risk-yellowFg flex items-center justify-center gap-2"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {deferredPrompt && !installDismissed && (
        <div className="bg-primary-light border-t border-subtle px-4 py-2.5 flex items-center justify-between gap-3 max-w-7xl mx-auto">
          <button
            type="button"
            onClick={triggerInstall}
            className="touch-target inline-flex items-center gap-2 text-xs font-semibold text-primary"
          >
            <Download className="w-4 h-4" />
            <span>{t.installAppBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setInstallDismissed(true)}
            aria-label="Dismiss install banner"
            className="touch-target p-2 text-muted hover:text-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <footer className="border-t border-subtle bg-surface px-4 py-4">
        <p className="max-w-5xl mx-auto text-center text-xs text-muted leading-relaxed">
          {t.footerDisclaimer}
        </p>
      </footer>
    </div>
  );
}
