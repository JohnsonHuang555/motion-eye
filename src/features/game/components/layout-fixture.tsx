'use client';
/**
 * Layout stress fixture (Phase 2B review P2-02) — test harness builds only.
 *
 * Renders the real play layout (HUD, stage, answer area, result) from a static snapshot built from
 * query parameters, so layout can be checked with extreme values (score 99,999,999, Lv.1000,
 * combo 1999) that a real run cannot reach quickly. There is no controller, engine, repository or
 * storage here: nothing is recorded and no rule runs. Route: /dev/layout-fixture (404 unless the
 * test harness is enabled).
 */
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { choiceQuestion, gameResult, inputQuestion, stats } from '@/testing/fixtures';
import { EMPTY_SNAPSHOT, type GameSnapshot } from '../application/game-controller';
import { INPUT_ANSWER_MS, INPUT_MODE_FROM_LEVEL } from '../domain/difficulty';
import type { GameCommands, GameSessionHandle } from '../hooks/use-game-session';
import { createGameStore } from '../stores/game-store';
import { createPresentationStore } from '../stores/presentation-store';
import { GameContext, PresentationContext } from './game-context';
import { GameLayout } from './game-screen';

const noop = () => undefined;
const fixtureCommands: GameCommands = {
  start: noop,
  submitChoice: noop,
  inputKey: noop,
  submitInput: noop,
  exit: noop,
  pause: noop,
  resume: noop,
  finishPractice: noop,
  attachStage: () => ({ report: noop, detach: noop }),
  now: () => 2000, // a frozen answer clock: 6 s left of 8 s
  debugSettle: noop,
  debugContent: () => null,
  debugInterrupt: noop,
};

export function LayoutFixture() {
  const params = useSearchParams();
  const int = (k: string, d: number) => {
    const raw = params.get(k);
    return raw !== null && /^\d{1,9}$/.test(raw) ? Number(raw) : d;
  };
  const score = int('score', 0);
  const level = Math.max(1, int('level', 1));
  const combo = int('combo', 0);
  const lives = Math.min(3, Math.max(1, int('lives', 3)));
  const digits = Math.min(8, Math.max(2, int('digits', 8)));
  const input = (params.get('input') ?? '').replace(/\D/g, '').slice(0, digits);
  const view = params.get('view') === 'result' ? 'result' : 'answering';

  const handle = useMemo<GameSessionHandle>(() => {
    const store = createGameStore();
    const s = stats({ score, level, combo, lives, maxCombo: combo });
    const question =
      level >= INPUT_MODE_FROM_LEVEL ? inputQuestion(digits, { level }) : choiceQuestion({ level });
    const snapshot: GameSnapshot =
      view === 'result'
        ? {
            ...EMPTY_SNAPSHOT,
            sessionId: 'fixture' as never,
            isDebug: true,
            phase: 'GAME_OVER',
            stats: s,
            result: gameResult({
              finalScore: score,
              reachedLevel: level,
              highestPassedLevel: Math.max(0, level - 1),
              maxCombo: combo,
              isDebug: true,
            }),
          }
        : {
            ...EMPTY_SNAPSHOT,
            sessionId: 'fixture' as never,
            isDebug: true,
            phase: 'ANSWERING',
            question,
            stats: s,
            answerWindow: { openedAt: 0, deadline: INPUT_ANSWER_MS },
            input,
            canSubmitInput: input.length === digits,
          };
    store.getState().setSnapshot(snapshot);
    return { store, commands: fixtureCommands, rendererRef: { current: null } };
  }, [score, level, combo, lives, digits, input, view]);
  const [presentation] = useState(() => {
    const p = createPresentationStore();
    p.beginRun('fixture', score);
    return p;
  });
  const [exitOpen, setExitOpen] = useState(false);

  return (
    <GameContext.Provider value={handle}>
      <PresentationContext.Provider value={presentation}>
        <GameLayout exitOpen={exitOpen} setExitOpen={setExitOpen} />
      </PresentationContext.Provider>
    </GameContext.Provider>
  );
}
