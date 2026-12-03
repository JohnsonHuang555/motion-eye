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
  if (next.phase === 'GAME_OVER' && next.mode === 'classic') {
    const r = next.result;
    const beats = r !== null && previousBest !== null && r.finalScore > previousBest;
    const confirmed = next.save.status === 'saved' || next.save.status === 'duplicate';
    const entering = prev.phase !== 'GAME_OVER';
    // A possible new best waits for the (asynchronous) save: the sound plays once it is settled.
    if (entering && beats && next.save.status === 'pending') return NONE;
    const settledNow =
      !entering && prev.save.status === 'pending' && next.save.status !== 'pending';
    if (entering || (settledNow && beats))
      return { sounds: [beats && confirmed ? 'newBest' : 'gameOver'], haptic: 'gameOver' };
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
