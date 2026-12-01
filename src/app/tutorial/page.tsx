import type { Metadata } from 'next';
import { TutorialScreen } from '@/features/onboarding/tutorial-screen';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.tutorial') };
}

export default function Page() {
  return <TutorialScreen />;
}
