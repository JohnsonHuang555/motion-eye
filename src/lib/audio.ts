'use client';
/**
 * Sound effects (Phase 2C) — original tones synthesised with the Web Audio API (no audio files).
 *
 * Rules:
 * - Off by default; nothing plays until the player enables sound.
 * - The AudioContext is created / resumed only inside a user gesture (browser autoplay policy).
 * - One context for the whole app; never created during React render.
 * - Never played while a target moves, never before a target appears (no timing hints): callers only
 *   use countdown digits, settled answers and end-of-run events.
 * - Never changes game timing; every failure is swallowed (the game never depends on audio).
 */
export type SoundEvent =
  'countdown' | 'correct' | 'wrong' | 'timeout' | 'levelUp' | 'gameOver' | 'newBest' | 'test';

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let failed = false;

/** Tone recipes: [frequency Hz, start s, duration s, wave][] — original, short and quiet. */
const RECIPES: Record<SoundEvent, readonly [number, number, number, OscillatorType][]> = {
  countdown: [[660, 0, 0.09, 'sine']],
  correct: [
    [880, 0, 0.08, 'triangle'],
    [1320, 0.07, 0.12, 'triangle'],
  ],
  wrong: [
    [220, 0, 0.16, 'square'],
    [180, 0.12, 0.18, 'square'],
  ],
  timeout: [
    [330, 0, 0.12, 'sawtooth'],
    [262, 0.12, 0.2, 'sawtooth'],
  ],
  levelUp: [
    [660, 0, 0.08, 'triangle'],
    [880, 0.08, 0.08, 'triangle'],
    [1175, 0.16, 0.14, 'triangle'],
  ],
  gameOver: [
    [392, 0, 0.18, 'triangle'],
    [330, 0.16, 0.18, 'triangle'],
    [262, 0.32, 0.3, 'triangle'],
  ],
  newBest: [
    [784, 0, 0.1, 'sine'],
    [988, 0.1, 0.1, 'sine'],
    [1319, 0.2, 0.22, 'sine'],
  ],
  test: [
    [740, 0, 0.1, 'sine'],
    [988, 0.1, 0.14, 'sine'],
  ],
};

type AudioCtor = new () => AudioContext;

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function audioSupported(): boolean {
  return audioCtor() !== null;
}

/** Call from a user gesture (click / key / pointer). Safe to call repeatedly. */
export function unlockAudio(): boolean {
  if (failed) return false;
  try {
    if (!ctx) {
      const C = audioCtor();
      if (!C) {
        failed = true;
        return false;
      }
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return true;
  } catch {
    failed = true;
    ctx = null;
    return false;
  }
}

/** Plays an event if a context exists (never creates one outside a gesture). Returns false on failure. */
export function playSound(event: SoundEvent, volume: number): boolean {
  if (!ctx || failed || volume <= 0) return false;
  try {
    const t0 = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = Math.min(1, Math.max(0, volume)) * 0.25;
    master.connect(ctx.destination);
    for (const [freq, start, dur, type] of RECIPES[event]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0, t0 + start);
      g.gain.linearRampToValueAtTime(1, t0 + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
      osc.connect(g).connect(master);
      osc.start(t0 + start);
      osc.stop(t0 + start + dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}

/** Test helper. */
export function resetAudioForTests(): void {
  ctx = null;
  failed = false;
}
