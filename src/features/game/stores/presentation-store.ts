/**
 * Presentation-only state of the play screen (no game rules): the stored personal best at the start
 * of the run and the visual milestones already shown. Mirrors data; the engine stays the single source
 * of truth for score, lives, level and combo.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { AnswerResult } from '../domain/types';
import {
  INITIAL_MILESTONES,
  trackMilestones,
  type MilestoneEvents,
  type MilestoneState,
} from '../presentation/milestones';

export interface PresentationState {
  readonly sessionId: string | null;
  /** Stored best of the current ruleset when the run started (null = none yet). */
  readonly previousBest: number | null;
  readonly milestones: MilestoneState;
  /** Development preview only (debug sessions): show the result as if saving had failed. */
  readonly previewSaveFailed: boolean;
}

export interface PresentationStore extends StoreApi<PresentationState> {
  beginRun(sessionId: string, previousBest: number | null): void;
  /** The stored best arrives asynchronously (database read): applied only to the same run. */
  setPreviousBest(sessionId: string, previousBest: number | null): void;
  recordAnswer(answer: AnswerResult, scoreAfter: number): MilestoneEvents;
  setPreviewSaveFailed(on: boolean): void;
}

export function createPresentationStore(): PresentationStore {
  const store = createStore<PresentationState>(() => ({
    sessionId: null,
    previousBest: null,
    milestones: INITIAL_MILESTONES,
    previewSaveFailed: false,
  }));
  return {
    ...store,
    beginRun(sessionId, previousBest) {
      if (store.getState().sessionId === sessionId) return;
      store.setState({ sessionId, previousBest, milestones: INITIAL_MILESTONES });
    },
    setPreviousBest(sessionId, previousBest) {
      if (store.getState().sessionId === sessionId) store.setState({ previousBest });
    },
    recordAnswer(answer, scoreAfter) {
      const s = store.getState();
      const r = trackMilestones(s.milestones, answer, scoreAfter, s.previousBest);
      if (r.state !== s.milestones) store.setState({ milestones: r.state });
      return r.events;
    },
    setPreviewSaveFailed(on) {
      store.setState({ previewSaveFailed: on });
    },
  };
}
