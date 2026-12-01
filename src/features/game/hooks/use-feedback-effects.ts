'use client';
/**
 * Sound + haptic feedback for a run (Phase 2C). Decides events from snapshot transitions only:
 * countdown digits, a settled answer, level-up, end of run. Never during READY / PLAYING (no hint of
 * when or where a target appears) and never affects timing.
 */
import { useEffect } from 'react';
import { getSettings } from '@/features/settings/settings-store';
import { playSound, type SoundEvent } from '@/lib/audio';
import { vibrate, type HapticEvent } from '@/lib/haptics';
import type { GameSnapshot } from '../application/game-controller';
import type { GameStore } from '../stores/game-store';
import type { PresentationStore } from '../stores/presentation-store';

export interface FeedbackEffects {
  readonly sounds: readonly SoundEvent[];
  readonly haptic: HapticEvent | null;
}

const NONE: FeedbackEffects = { sounds: [], haptic: null };

/** Pure: which effects a snapshot transition triggers. */
export function feedbackEffects(
  prev: GameSnapshot,
  next: GameSnapshot,
  previousBest: number | null,
): FeedbackEffects {
  if (next.sessionId === null) return NONE;
  if (next.phase === 'COUNTDOWN' && next.countdown !== null && next.countdown !== prev.countdown)
    return { sounds: ['countdown'], haptic: null };
  const fb = next.feedback;
  if (next.phase === 'FEEDBACK' && fb && fb.questionId !== prev.feedback?.questionId) {
    const sounds: SoundEvent[] = [fb.outcome];
    if (fb.leveledUp) sounds.push('levelUp');
    return { sounds, haptic: fb.outcome === 'correct' ? 'correct' : 'wrong' };
  }
  if (next.phase === 'GAME_OVER' && prev.phase !== 'GAME_OVER' && next.mode === 'classic') {
    const r = next.result;
    const best =
      r !== null &&
      previousBest !== null &&
      r.finalScore > previousBest &&
      (next.save.status === 'saved' || next.save.status === 'duplicate');
    return { sounds: [best ? 'newBest' : 'gameOver'], haptic: 'gameOver' };
  }
  return NONE;
}

export function useFeedbackEffects(store: GameStore, presentation: PresentationStore): void {
  useEffect(() => {
    let prev = store.getState().snapshot;
    return store.subscribe((state) => {
      const next = state.snapshot;
      if (next === prev) return;
      const fx = feedbackEffects(prev, next, presentation.getState().previousBest);
      prev = next;
      const s = getSettings();
      if (s.soundEnabled) for (const e of fx.sounds) playSound(e, s.masterVolume);
      if (s.hapticEnabled && fx.haptic) vibrate(fx.haptic);
    });
  }, [store, presentation]);
}
