'use client';
/**
 * Client-side i18n context. The initial locale comes from the server (cookie), so the first paint is
 * already in the right language. Switching language only re-renders text: it never navigates, never
 * restarts a game session and never touches game records.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { htmlLang, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type Locale } from './config';
import { getTranslator, type Translator } from './translate';

interface I18nValue extends Translator {
  setLocale(locale: Locale): void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    document.documentElement.lang = htmlLang(next);
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
  }, []);
  const value = useMemo<I18nValue>(
    () => ({ ...getTranslator(locale), setLocale }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
