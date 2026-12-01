import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { htmlLang } from '@/i18n/config';
import { SettingsRuntime } from '@/features/settings/settings-runtime';
import { SETTINGS_BOOT_SCRIPT } from '@/features/settings/settings-store';
import { I18nProvider } from '@/i18n/i18n-provider';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';
import '@/styles/globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return {
    title: { default: t('meta.title'), template: `%s · ${t('meta.title')}` },
    description: t('meta.description'),
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B1120',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getRequestLocale();
  return (
    <html lang={htmlLang(locale)} suppressHydrationWarning>
      <head>
        {/* Applies stored UI settings (reduced motion / high contrast) before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: SETTINGS_BOOT_SCRIPT }} />
      </head>
      <body>
        <SettingsRuntime />
        <I18nProvider initialLocale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
