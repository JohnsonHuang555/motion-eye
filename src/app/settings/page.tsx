import type { Metadata } from 'next';

import { SettingsPage } from '@/features/settings/settings-page';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.settings') };
}

export default function Page() {
  return <SettingsPage />;
}
