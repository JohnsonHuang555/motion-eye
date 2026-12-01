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
import type { InterruptionReason, Renderer } from '../domain/types';
import { createBrowserClock } from '../infrastructure/clock/browser-clock';
import { createLocalStorageRepository } from '../infrastructure/storage/local-storage-repository';
import { createPracticeRepository } from '../infrastructure/storage/practice-repository';
import {
  coordinatedClassicSink,
  coordinatedPracticeSink,
} from '../infrastructure/storage/coordinated-sinks';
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
  /** Practice only. */
  pause(): void;
  resume(): void;
  finishPractice(): void;
  /**
   * Registers a mounted stage. Only the most recently attached stage may report; a detached (or
   * superseded) stage's callbacks are ignored, and its last size is never reused.
   */
  attachStage(): StageHandle;
  now(): number;
  debugSettle(kind: 'correct' | 'wrong' | 'timeout'): void;
  debugContent(): string | null;
  /** Debug sessions only (UI acceptance): simulate an interruption. */
  debugInterrupt(reason: InterruptionReason): void;
}

export interface StageHandle {
  report(o: StageObservation): void;
  detach(): void;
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
  /** Stage mount identity + its latest observation (the stage may mount before the controller). */
  const stageRef = useRef<{ mount: number; latest: StageObservation | null } | null>(null);
  const stageSeqRef = useRef(0);

  useEffect(() => {
    const clock = createBrowserClock();
    const controller = new GameController({
      clock,
      // Phase 2D-1: saves run under the cross-tab storage lock and respect data epochs.
      repository: coordinatedClassicSink(createLocalStorageRepository({ appVersion: APP_VERSION })),
      practiceRepository: coordinatedPracticeSink(createPracticeRepository()),
      getRenderer: () => rendererRef.current,
      createSessionId,
      createSeed: randomUint32,
    });
    controllerRef.current = controller;
    // Child effects (the stage) run before this one: hand over an observation made in the meantime.
    const pending = stageRef.current?.latest;
    if (pending) controller.reportStage(pending);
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
      pause: () => controllerRef.current?.pause('user'),
      resume: () => controllerRef.current?.resume(),
      finishPractice: () => controllerRef.current?.finishPractice(),
      attachStage: () => {
        const mount = ++stageSeqRef.current;
        stageRef.current = { mount, latest: null };
        controllerRef.current?.stageDetached(); // a previous stage's size is stale now
        return {
          report: (o) => {
            const current = stageRef.current;
            if (current?.mount !== mount) return; // superseded stage
            current.latest = o;
            controllerRef.current?.reportStage(o);
          },
          detach: () => {
            if (stageRef.current?.mount !== mount) return;
            stageRef.current = null;
            controllerRef.current?.stageDetached();
          },
        };
      },
      now: () => performance.now(),
      debugSettle: (k) => {
        controllerRef.current?.debugSettle(k);
      },
      debugContent: () => controllerRef.current?.debugContent() ?? null,
      debugInterrupt: (reason) => {
        const c = controllerRef.current;
        if (c && c.getSnapshot().isDebug) c.interrupt(reason);
      },
    }),
    [],
  );

  return { store, commands, rendererRef };
}
