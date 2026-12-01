import type { Metadata } from 'next';
import { Suspense } from 'react';

import { HistoryPage } from '@/features/profile/history-page';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.history') };
}

export default function Page() {
  return (
    <Suspense>
      <HistoryPage />
    </Suspense>
  );
}
