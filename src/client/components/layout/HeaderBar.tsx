import React from 'react';
import {
  FileCheck2,
  History,
  LogIn,
  LogOut,
  Mic,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import type { SupportedLocale } from '../../../shared/types';
import { useI18n } from '../../i18n';

export type AppTab = 'scan' | 'live' | 'check' | 'history';

export interface HeaderBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  demoMode: boolean;
  onToggleDemoMode: () => void;
  firebaseEnabled: boolean;
  userEmail?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

const LOCALE_OPTIONS: Array<{ id: SupportedLocale; short: string }> = [
  { id: 'en-IN', short: 'EN' },
  { id: 'hi-IN', short: 'हिं' },
  { id: 'mr-IN', short: 'मरा' },
];

export function HeaderBar({
  activeTab,
  onSelectTab,
  demoMode,
  onToggleDemoMode,
  firebaseEnabled,
  userEmail,
  onSignIn,
  onSignOut,
}: HeaderBarProps) {
  const { locale, setLocale, t } = useI18n();

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'scan', label: t.navScan, icon: <ScanLine className="w-4 h-4" /> },
    { id: 'live', label: t.navLive, icon: <Mic className="w-4 h-4" /> },
    { id: 'check', label: t.navCheck, icon: <FileCheck2 className="w-4 h-4" /> },
    {
      id: 'history',
      label: t.navHistory,
      icon: <History className="w-4 h-4" />,
    },
  ];

  return (
    <header className="sticky top-0 z-30 h-[52px] lg:h-[60px] bg-surface border-b border-subtle px-3 sm:px-6">
      <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-2">
        {/* Left: Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('scan')}
          className="flex items-center gap-2 text-left touch-target py-1"
        >
          <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
          <div>
            <span className="font-display font-bold text-base sm:text-lg text-ink tracking-tight block leading-none">
              ClearTerms
            </span>
            <span className="hidden xl:block text-[11px] text-muted leading-tight mt-0.5">
              {t.brandTagline}
            </span>
          </div>
        </button>

        {/* Center: Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-1"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`touch-target px-4 rounded-lg text-sm font-medium flex items-center gap-2 transition-opacity ${
                  active
                    ? 'bg-primary text-white'
                    : 'text-muted hover:text-ink hover:bg-canvas'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Locale Switcher, Demo Toggle & Optional Google Auth */}
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <div
            role="group"
            aria-label="Select language"
            className="flex items-center bg-canvas border border-subtle rounded-lg p-0.5"
          >
            {LOCALE_OPTIONS.map((opt) => {
              const selected = locale === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLocale(opt.id)}
                  className={`min-h-[36px] min-w-[36px] sm:min-w-[40px] px-2 rounded-md text-xs font-semibold transition-opacity ${
                    selected
                      ? 'bg-primary text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {opt.short}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleDemoMode}
            title={t.demoModeActiveHint}
            className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border transition-opacity ${
              demoMode
                ? 'bg-risk-yellowBg text-risk-yellowFg border-risk-yellowBorder'
                : 'bg-surface text-muted border-subtle hover:text-ink'
            }`}
          >
            {t.demoModeLabel}
          </button>

          {firebaseEnabled ? (
            userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                title={userEmail}
                className="inline-flex items-center gap-1 min-h-[36px] px-2 sm:px-2.5 rounded-lg text-xs font-medium border border-subtle text-muted hover:text-ink"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.signOut}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1 min-h-[36px] px-2 sm:px-2.5 rounded-lg text-xs font-medium border border-subtle text-ink hover:bg-canvas"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.signInGoogle}</span>
              </button>
            )
          ) : (
            <span className="hidden md:inline text-xs text-muted">
              {t.savedOnDevice}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
