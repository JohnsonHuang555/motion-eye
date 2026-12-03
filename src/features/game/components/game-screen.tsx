'use client';
/**
 * Play screen. Immersive (no site navigation) while a run is in progress; result / interrupted views
 * use the site header again.
 *
 * Layout contract — the stage's displayed size depends ONLY on the viewport, never on the phase:
 * - desktop/tablet: rows [HUD 56 px | stage (fills, 5:3 inside) | answer area fixed 252 px (220 px on
 *   short screens)];
 * - portrait phones: [HUD 44 px | stage = full width × 0.6 | answer area ≥ 330 px];
 * - short landscape: [HUD] over [stage | answer panel min(340 px, 48 %)].
 * The answer area is a fixed box whose content changes; the stage never moves or resizes with it.
 *
 * Height uses `svh` (small viewport), not `dvh` (P2-03): on landscape phones the stage is
 * height-bound, so a `dvh` layout would resize the stage when the browser toolbar shows/hides —
 * enough to trip the stage-change interruption mid-run. Portrait phones are width-bound and keep
 * `min-h-dvh` (a toolbar change never alters their stage width).
 */
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION } from '@/config/app';
import { isDebugPanelEnabled, isTestHarnessEnabled } from '@/config/features';
import { SiteHeader } from '@/site/site-header';
import { RULESET_VERSION } from '../domain/types';
import { parseHarnessParams } from '../hooks/harness-params';
import { useFeedbackEffects } from '../hooks/use-feedback-effects';
import { useQaRecorder } from '@/features/qa/use-qa-recorder';
import { useGameKeyboard } from '../hooks/use-game-keyboard';
import { useGameSession, type GameSessionHandle } from '../hooks/use-game-session';
import { createLocalStorageRepository } from '../infrastructure/storage/local-storage-repository';
import { createGameDataStore } from '../infrastructure/storage/local-db-repository';
import { createPracticeRepository } from '../infrastructure/storage/practice-repository';
import { mayHandleShortcut } from '../hooks/keyboard-policy';
import { createPresentationStore, type PresentationStore } from '../stores/presentation-store';
import { AnswerArea } from './answer-area';
import { ExitDialog } from './exit-dialog';
import { GameContext, PresentationContext, useGame, useGameSnapshot } from './game-context';
import { GameHud } from './game-hud';
import { GameResult } from './game-result';
import { GameStage } from './game-stage';
import { InterruptedView } from './interrupted-view';
import { PauseDialog } from './pause-dialog';
import { PracticeHud } from './practice-hud';
import { PracticeResult } from './practice-result';

// Statically eliminated from production bundles: isDebugPanelEnabled is a build-time constant.
const DebugPanel = isDebugPanelEnabled
  ? dynamic(() => import('#debug-panel'), { ssr: false })
  : null;

/**
 * `mode="practice"` (Phase 2C) runs the same screen with the practice config the setup page saved:
 * practice HUD, pause dialog and practice result; the Classic parts stay untouched.
 */
export function GameScreen({ mode = 'classic' }: { mode?: 'classic' | 'practice' } = {}) {
  const params = useSearchParams();
  const options = useMemo(
    () =>
      mode === 'practice'
        ? { practice: createPracticeRepository().loadConfig() }
        : parseHarnessParams(new URLSearchParams(params.toString()), isTestHarnessEnabled),
    [params, mode],
  );
  const handle = useGameSession(options);
  const [presentation] = useState(createPresentationStore);
  useRunPresentation(handle, presentation);
  useFeedbackEffects(handle.store, presentation);
  useQaRecorder(handle.store);
  const [exitOpen, setExitOpen] = useState(false);
  const exitOpenRef = useRef(false);
  useEffect(() => {
    exitOpenRef.current = exitOpen;
  }, [exitOpen]);
  const isBlocked = useCallback(
    () => exitOpenRef.current || handle.store.getState().snapshot.phase === 'PAUSED',
    [handle.store],
  );
  useGameKeyboard(handle.store, handle.commands, isBlocked);
  usePracticePauseKey(handle);

  return (
    <GameContext.Provider value={handle}>
      <PresentationContext.Provider value={presentation}>
        <GameLayout exitOpen={exitOpen} setExitOpen={setExitOpen} />
        {DebugPanel && <DebugPanel />}
      </PresentationContext.Provider>
    </GameContext.Provider>
  );
}

/**
 * Keeps presentation-only data in sync with the run: the stored best when a run starts and the visual
 * milestones of each settled answer. Reads storage; never writes.
 */
function useRunPresentation(handle: GameSessionHandle, presentation: PresentationStore) {
  useEffect(() => {
    const sync = () => {
      const s = handle.store.getState().snapshot;
      if (s.sessionId && presentation.getState().sessionId !== s.sessionId) {
        const sessionId = s.sessionId;
        presentation.beginRun(sessionId, null);
        // Practice never compares with (or shows) the Classic personal best. The stored best is read
        // from one database snapshot during the countdown and applied only to this run.
        if (s.mode === 'classic')
          void createGameDataStore()
            .readDocuments()
            .then((r) => {
              if (!r.ok) return;
              const view = {
                getItem: (k: string) => r.docs.get(k) ?? null,
                setItem: () => undefined,
              };
              const best = createLocalStorageRepository({
                getStorage: () => view,
                appVersion: APP_VERSION,
              }).personalBest(RULESET_VERSION).value;
              presentation.setPreviousBest(sessionId, best?.bestScore ?? null);
            });
      }
      if (s.mode === 'classic' && s.phase === 'FEEDBACK' && s.feedback && s.stats)
        presentation.recordAnswer(s.feedback, s.stats.score);
    };
    sync();
    return handle.store.subscribe(sync);
  }, [handle.store, presentation]);
}

/** Practice: Esc or P pauses (same keyboard policy as the game shortcuts). */
function usePracticePauseKey(handle: GameSessionHandle) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'p' && e.key !== 'P') return;
      const s = handle.store.getState().snapshot;
      if (s.mode !== 'practice') return;
      if (!['COUNTDOWN', 'READY', 'PLAYING', 'ANSWERING', 'FEEDBACK'].includes(s.phase)) return;
      if (!mayHandleShortcut(e, 'shortcut')) return;
      e.preventDefault();
      handle.commands.pause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handle]);
}

export function GameLayout({
  exitOpen,
  setExitOpen,
}: {
  exitOpen: boolean;
  setExitOpen: (open: boolean) => void;
}) {
  const { commands } = useGame();
  const phase = useGameSnapshot((s) => s.phase);
  const mode = useGameSnapshot((s) => s.mode);
  const pauseReason = useGameSnapshot((s) => s.practice?.pauseReason ?? null);
  const done = phase === 'GAME_OVER' || phase === 'COMPLETED';
  const interrupted = phase === 'INTERRUPTED';
  const inPlay = !done && !interrupted;

  // The dialog only makes sense while the run is still in progress.
  useEffect(() => {
    if (!inPlay && exitOpen) setExitOpen(false);
  }, [inPlay, exitOpen, setExitOpen]);

  if (!inPlay)
    return (
      <div data-testid="game" data-phase={phase} className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main id="main" className="flex flex-1 flex-col">
          {done ? mode === 'practice' ? <PracticeResult /> : <GameResult /> : <InterruptedView />}
        </main>
      </div>
    );

  return (
    <main
      id="main"
      data-testid="game"
      data-phase={phase}
      className={[
        'mx-auto grid h-svh w-full max-w-[1120px] gap-4 overflow-hidden',
        'px-[calc(max(24px,2.4vw)+var(--safe-left))] pt-[calc(var(--safe-top)+14px)] pb-[calc(var(--safe-bottom)+20px)]',
        'short:grid-rows-[auto_minmax(0,1fr)_220px] short:gap-3 grid-rows-[auto_minmax(0,1fr)_252px]',
        'phone:h-auto phone:min-h-dvh phone:grid-rows-[auto_auto_minmax(330px,1fr)] phone:gap-2 phone:overflow-visible',
        'phone:px-[calc(12px+var(--safe-left))] phone:pt-[calc(var(--safe-top)+8px)] phone:pb-[calc(var(--safe-bottom)+10px)]',
        'land-short:grid-cols-[minmax(0,1fr)_min(340px,48%)] land-short:grid-rows-[auto_minmax(0,1fr)] land-short:gap-x-3.5 land-short:gap-y-2',
        'land-short:pt-[calc(var(--safe-top)+6px)] land-short:pb-[calc(var(--safe-bottom)+6px)]',
      ].join(' ')}
    >
      <div className="land-short:col-span-2">
        {mode === 'practice' ? (
          <PracticeHud onPause={commands.pause} onEnd={commands.finishPractice} />
        ) : (
          <GameHud onExit={() => setExitOpen(true)} />
        )}
      </div>
      <div className="phone:block phone:[container-type:normal] [container-type:size] grid min-h-0 place-items-center">
        <GameStage />
      </div>
      <AnswerArea />
      {mode === 'practice' && (
        <PauseDialog
          reason={phase === 'PAUSED' ? pauseReason : null}
          onResume={commands.resume}
          onEnd={commands.finishPractice}
        />
      )}
      <ExitDialog
        open={exitOpen && mode === 'classic'}
        onStay={() => setExitOpen(false)}
        onQuit={() => {
          setExitOpen(false);
          commands.exit();
        }}
      />
    </main>
  );
}
