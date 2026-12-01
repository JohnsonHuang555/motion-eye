import type { Metadata } from 'next';
import { SelectionPage } from '@/features/selection/selection-page';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.select') };
}

export default function Page() {
  return <SelectionPage />;
}
