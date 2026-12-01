import type { Metadata } from 'next';

import { PracticeSetupPage } from '@/features/practice/practice-setup-page';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.practice') };
}

export default function Page() {
  return <PracticeSetupPage />;
}
