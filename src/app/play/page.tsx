import { Suspense } from 'react';
import { GameScreen } from '@/features/game/components/game-screen';

export const metadata = { title: '遊戲中 · Motion Eye 極速之眼' };

export default function PlayPage() {
  return (
    <Suspense
      fallback={<main className="text-text-2 grid min-h-dvh place-items-center">載入中…</main>}
    >
      <GameScreen />
    </Suspense>
  );
}
