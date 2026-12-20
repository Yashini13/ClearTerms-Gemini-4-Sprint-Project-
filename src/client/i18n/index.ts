import React, { createContext, useContext, useMemo } from 'react';
import { formatInr } from '../../shared/calculator';
import { DEFAULT_LOCALE } from '../../shared/constants';
import type { SupportedLocale } from '../../shared/types';
import { EN_IN_COPY, type TranslationDictionary } from './en-IN';
import { HI_IN_COPY } from './hi-IN';
import { MR_IN_COPY } from './mr-IN';

const DICTIONARIES: Record<SupportedLocale, TranslationDictionary> = {
  'en-IN': EN_IN_COPY,
  'hi-IN': HI_IN_COPY,
  'mr-IN': MR_IN_COPY,
};

export interface I18nContextValue {
  locale: SupportedLocale;
  setLocale: (next: SupportedLocale) => void;
  t: TranslationDictionary;
  formatRupees: (amount: number, decimals?: number) => string;
  formatPercent: (rate: number, decimals?: number) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: EN_IN_COPY,
  formatRupees: (n, d = 0) => formatInr(n, d),
  formatPercent: (r, d = 2) => `${r.toFixed(d)}%`,
});

export function I18nProvider({
  locale,
  setLocale,
  children,
}: {
  locale: SupportedLocale;
  setLocale: (next: SupportedLocale) => void;
  children: React.ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: DICTIONARIES[locale] ?? EN_IN_COPY,
      formatRupees: (amount: number, decimals = 0) =>
        formatInr(amount, decimals),
      formatPercent: (rate: number, decimals = 2) =>
        `${Number(rate || 0).toFixed(decimals)}%`,
    }),
    [locale, setLocale]
  );

  return React.createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export type { TranslationDictionary };
