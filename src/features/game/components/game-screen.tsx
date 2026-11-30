'use client';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { isDebugPanelEnabled, isTestHarnessEnabled } from '@/config/features';
import { parseHarnessParams } from '../hooks/harness-params';
import { useGameKeyboard } from '../hooks/use-game-keyboard';
import { useGameSession } from '../hooks/use-game-session';
import { AnswerPanel } from './answer-panel';
import { GameContext, useGameSnapshot } from './game-context';
import { GameStage } from './game-stage';
import { Hud } from './hud';
import { InterruptedView, ResultView } from './result-view';

// Statically eliminated from production bundles: isDebugPanelEnabled is a build-time constant.
const DebugPanel = isDebugPanelEnabled
  ? dynamic(() => import('#debug-panel'), { ssr: false })
  : null;

export function GameScreen() {
  const params = useSearchParams();
  const options = useMemo(
    () => parseHarnessParams(new URLSearchParams(params.toString()), isTestHarnessEnabled),
    [params],
  );
  const handle = useGameSession(options);
  useGameKeyboard(handle.store, handle.commands);
  return (
    <GameContext.Provider value={handle}>
      <GameLayout />
      {DebugPanel && <DebugPanel />}
    </GameContext.Provider>
  );
}

function GameLayout() {
  const phase = useGameSnapshot((s) => s.phase);
  const done = phase === 'GAME_OVER' || phase === 'COMPLETED';
  const interrupted = phase === 'INTERRUPTED';
  return (
    <main
      data-testid="game"
      data-phase={phase}
      className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-4 px-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6"
    >
      {done ? (
        <div className="grid flex-1 place-items-center">
          <ResultView />
        </div>
      ) : interrupted ? (
        <div className="grid flex-1 place-items-center">
          <InterruptedView />
        </div>
      ) : (
        <>
          <Hud />
          <GameStage />
          <section className="min-h-[21rem] sm:min-h-[15rem]" aria-live="polite">
            <AnswerPanel />
          </section>
        </>
      )}
    </main>
  );
}
