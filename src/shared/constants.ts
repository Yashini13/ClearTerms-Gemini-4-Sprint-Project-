import type { PaymentFrequency, SupportedLocale } from './types';

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = [
  'en-IN',
  'hi-IN',
  'mr-IN',
] as const;

export const DEFAULT_LOCALE: SupportedLocale = 'en-IN';

export const DEFAULT_DAILY_EARNINGS_INR = 800;

export const PAYMENT_PERIODS_PER_YEAR: Record<PaymentFrequency, number> = {
  monthly: 12,
  biweekly: 26,
  weekly: 52,
};

export const BISECTION_CONFIG = {
  minRate: 0,
  maxRate: 10, // up to 1000% per period upper bracket
  tolerance: 1e-9,
  maxIterations: 100,
} as const;

export const HELPLINE_1930 = '1930';

export const RBI_SACHET_PORTAL_URL = 'https://sachet.rbi.org.in';
export const RBI_REGULATED_ENTITIES_INFO_URL =
  'https://www.rbi.org.in/Scripts/BS_ViewListofNBFC.aspx';
