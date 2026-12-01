import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GameScreen } from '@/features/game/components/game-screen';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';
import { PlayLoading } from '../../play/play-loading';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.practice') };
}

/** Practice session with the config saved by /practice (never an official Classic run). */
export default function Page() {
  return (
    <Suspense fallback={<PlayLoading />}>
      <GameScreen mode="practice" />
    </Suspense>
  );
}
