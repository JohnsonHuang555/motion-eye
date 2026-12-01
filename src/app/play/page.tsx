import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GameScreen } from '@/features/game/components/game-screen';
import { getRequestLocale } from '@/i18n/server';
import { getTranslator } from '@/i18n/translate';
import { PlayLoading } from './play-loading';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = getTranslator(await getRequestLocale());
  return { title: t('meta.play') };
}

/** `/play` starts a Number Rush · Classic run directly (kept for links, tests and the harness). */
export default function PlayPage() {
  return (
    <Suspense fallback={<PlayLoading />}>
      <GameScreen />
    </Suspense>
  );
}
