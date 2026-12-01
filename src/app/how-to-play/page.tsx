import type { Metadata } from 'next';

import { HowToPlayPage } from '@/features/help/how-to-play-page';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.howTo') };
}

export default function Page() {
  return <HowToPlayPage />;
}
