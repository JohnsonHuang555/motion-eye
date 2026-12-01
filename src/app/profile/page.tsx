import type { Metadata } from 'next';

import { ProfilePage } from '@/features/profile/profile-page';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.profile') };
}

export default function Page() {
  return <ProfilePage />;
}
