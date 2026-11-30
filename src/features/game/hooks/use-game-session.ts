'use client';
/**
 * Owns one GameController for the lifetime of the play screen.
 * Strict-Mode safe: the session starts on a 0 ms timer that the first (discarded) effect pass
 * cancels, so React's mount → unmount → mount never creates two sessions or duplicate listeners.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { GameController } from '../application/game-controller';
import type { StartOptions } from '../application/game-controller';
import type { InputKey } from '../domain/answer-validator';
import type { Renderer } from '../domain/types';
import { createBrowserClock } from '../infrastructure/clock/browser-clock';
import { createLocalStorageRepository } from '../infrastructure/storage/local-storage-repository';
import { APP_VERSION } from '@/config/app';
import { createGameStore } from '../stores/game-store';
import type { GameStore } from '../stores/game-store';
import type { StageObservation } from '../application/stage-policy';
import { createSessionId, randomUint32 } from '@/lib/ids';

export interface GameCommands {
  start(options?: StartOptions): void;
  submitChoice(value: string): void;
  inputKey(key: InputKey): void;
  submitInput(): void;
  exit(): void;
  reportStage(o: StageObservation): void;
  now(): number;
  debugSettle(kind: 'correct' | 'wrong' | 'timeout'): void;
  debugContent(): string | null;
}

export interface GameSessionHandle {
  readonly store: GameStore;
  readonly commands: GameCommands;
  /** The stage registers its renderer here; the controller looks it up lazily. */
  readonly rendererRef: RefObject<Renderer | null>;
}

export function useGameSession(initialOptions: StartOptions): GameSessionHandle {
  const [store] = useState(createGameStore);
  const controllerRef = useRef<GameController | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const optionsRef = useRef(initialOptions);
  const lastOptionsRef = useRef<StartOptions>(initialOptions);

  useEffect(() => {
    const clock = createBrowserClock();
    const controller = new GameController({
      clock,
      repository: createLocalStorageRepository({ appVersion: APP_VERSION }),
      getRenderer: () => rendererRef.current,
      createSessionId,
      createSeed: randomUint32,
    });
    controllerRef.current = controller;
    const unsubscribe = controller.subscribe((s) => store.getState().setSnapshot(s));
    const startTimer = window.setTimeout(() => controller.start(optionsRef.current), 0);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') controller.interrupt('visibility-hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    const onPageHide = () => controller.interrupt('route-change');
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearTimeout(startTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      controller.dispose('unmount');
      unsubscribe();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [store]);

  const commands = useMemo<GameCommands>(
    () => ({
      start: (options) => {
        const opts = options ?? lastOptionsRef.current;
        lastOptionsRef.current = opts;
        controllerRef.current?.start(opts);
      },
      submitChoice: (v) => controllerRef.current?.submitChoice(v),
      inputKey: (k) => controllerRef.current?.inputKey(k),
      submitInput: () => controllerRef.current?.submitInput(),
      exit: () => controllerRef.current?.exit(),
      reportStage: (o) => controllerRef.current?.reportStage(o),
      now: () => performance.now(),
      debugSettle: (k) => {
        controllerRef.current?.debugSettle(k);
      },
      debugContent: () => controllerRef.current?.debugContent() ?? null,
    }),
    [],
  );

  return { store, commands, rendererRef };
}
