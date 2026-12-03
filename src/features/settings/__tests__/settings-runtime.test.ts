/**
 * Phase 2C — settings runtime: store + document attributes, sound (Web Audio) and haptics degrade
 * safely, feedback effects only on non-recognition events.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_SNAPSHOT, type GameSnapshot } from '@/features/game/application/game-controller';
import { feedbackEffects } from '@/features/game/hooks/use-feedback-effects';
import { answer, gameResult, inputQuestion } from '@/testing/fixtures';
import { playSound, resetAudioForTests, unlockAudio } from '@/lib/audio';
import { hapticsSupported, vibrate } from '@/lib/haptics';
import { clearLocalData } from '@/features/data/local-data';
import { DEFAULT_SETTINGS, SETTINGS_KEY } from '../settings-model';
import {
  getSettings,
  prefersReducedMotion,
  reloadSettings,
  updateSettings,
  useSettings,
} from '../settings-store';
import { renderHook } from '@testing-library/react';

const rm = () => window as unknown as { __reducedMotion: boolean };

const snap = (o: Partial<GameSnapshot>): GameSnapshot => ({
  ...EMPTY_SNAPSHOT,
  sessionId: 's',
  ...o,
});

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  resetAudioForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
  rm().__reducedMotion = false;
});

describe('settings store', () => {
  it('P2-02: rapid updates are applied in order; the last one is stored (no older value wins)', async () => {
    const results = await Promise.all([
      updateSettings({ masterVolume: 0.1 }),
      updateSettings({ masterVolume: 0.5 }),
      updateSettings({ masterVolume: 0.9 }),
    ]);
    expect(results).toEqual([true, true, true]);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).masterVolume).toBe(0.9);
    expect(getSettings().masterVolume).toBe(0.9);
  });

  it('P2-02: a field changed by another tab is merged, never overwritten by this tab’s stale copy', () => {
    updateSettings({ soundEnabled: false });
    // another tab turns high contrast on (this tab's in-memory copy still says off)
    const other = JSON.parse(localStorage.getItem(SETTINGS_KEY)!);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...other, highContrast: true }));
    updateSettings({ soundEnabled: true });
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({
      soundEnabled: true,
      highContrast: true,
    });
  });

  it('persists updates and applies UI-only document attributes', () => {
    updateSettings({ reducedMotion: 'reduced', highContrast: true, masterVolume: 0.3 });
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({
      version: 1,
      reducedMotion: 'reduced',
      highContrast: true,
      masterVolume: 0.3,
    });
    expect(document.documentElement.dataset).toMatchObject({ motion: 'reduced', contrast: 'high' });
    updateSettings({ reducedMotion: 'system', highContrast: false });
    expect(document.documentElement.dataset.motion).toBeUndefined();
    expect(document.documentElement.dataset.contrast).toBeUndefined();
  });

  it('reduced motion: setting "reduced" forces it; "system" follows the OS (never overridden)', () => {
    updateSettings({ reducedMotion: 'system' });
    expect(prefersReducedMotion()).toBe(false);
    rm().__reducedMotion = true;
    expect(prefersReducedMotion()).toBe(true);
    rm().__reducedMotion = false;
    updateSettings({ reducedMotion: 'reduced' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('keeps working (in memory) when storage writes fail', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await expect(updateSettings({ soundEnabled: true })).resolves.toBe(false);
    expect(getSettings().soundEnabled).toBe(true);
    spy.mockRestore();
  });

  it('reset settings (scoped clear) restores defaults via the data-changed event', () => {
    renderHook(() => useSettings()); // installs the data-changed subscription
    updateSettings({ soundEnabled: true, highContrast: true });
    clearLocalData(['settings']);
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('sound', () => {
  function fakeAudio() {
    const started: number[] = [];
    class FakeCtx {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      resume = vi.fn(() => Promise.resolve());
      createGain = () => ({
        gain: {
          value: 1,
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: (n: unknown) => n,
      });
      createOscillator = () => ({
        type: 'sine',
        frequency: { value: 0 },
        connect: (n: unknown) => n,
        start: (t: number) => started.push(t),
        stop: vi.fn(),
      });
    }
    const ctor = vi.fn(function () {
      return new FakeCtx();
    });
    vi.stubGlobal('AudioContext', ctor);
    return { ctor, started };
  }

  it('no AudioContext before a gesture; one context reused afterwards', () => {
    const { ctor, started } = fakeAudio();
    expect(playSound('correct', 0.5)).toBe(false); // nothing created outside a gesture
    expect(ctor).not.toHaveBeenCalled();
    expect(unlockAudio()).toBe(true);
    expect(unlockAudio()).toBe(true);
    expect(ctor).toHaveBeenCalledTimes(1);
    expect(playSound('correct', 0.5)).toBe(true);
    expect(started.length).toBe(2);
    expect(playSound('correct', 0)).toBe(false); // volume 0 = silent
  });

  it('initialisation failure never throws and disables audio', () => {
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        throw new Error('blocked');
      }),
    );
    expect(unlockAudio()).toBe(false);
    expect(playSound('wrong', 1)).toBe(false);
  });

  it('unsupported browser: no-op', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(unlockAudio()).toBe(false);
  });
});

describe('haptics', () => {
  it('unsupported: false, no error', () => {
    vi.stubGlobal('navigator', { ...navigator, vibrate: undefined });
    expect(hapticsSupported()).toBe(false);
    expect(vibrate('wrong')).toBe(false);
  });
  it('supported: vibrates; a throwing implementation is swallowed', () => {
    const v = vi.fn(() => true);
    vi.stubGlobal('navigator', { ...navigator, vibrate: v });
    expect(vibrate('correct')).toBe(true);
    vi.stubGlobal('navigator', {
      ...navigator,
      vibrate: () => {
        throw new Error('nope');
      },
    });
    expect(vibrate('correct')).toBe(false);
  });
});

describe('feedback effects (sound / haptics triggers)', () => {
  it('countdown digits, settled answers, level-up and end of run only', () => {
    expect(
      feedbackEffects(
        snap({ phase: 'COUNTDOWN', countdown: 3 }),
        snap({ phase: 'COUNTDOWN', countdown: 2 }),
        null,
      ).sounds,
    ).toEqual(['countdown']);
    const fb = answer({ questionId: 'q2', outcome: 'correct', leveledUp: true });
    expect(
      feedbackEffects(
        snap({ phase: 'ANSWERING' }),
        snap({ phase: 'FEEDBACK', feedback: fb }),
        null,
      ),
    ).toEqual({ sounds: ['correct', 'levelUp'], haptic: 'correct' });
    expect(
      feedbackEffects(
        snap({}),
        snap({ phase: 'FEEDBACK', feedback: answer({ outcome: 'timeout' }) }),
        null,
      ).sounds,
    ).toEqual(['timeout']);
  });

  it('nothing while a target is about to appear or moving', () => {
    const q = inputQuestion(3);
    for (const [a, b] of [
      ['COUNTDOWN', 'READY'],
      ['READY', 'PLAYING'],
      ['PLAYING', 'ANSWERING'],
    ] as const)
      expect(
        feedbackEffects(snap({ phase: a, question: q }), snap({ phase: b, question: q }), 100),
      ).toEqual({ sounds: [], haptic: null });
  });

  it('game over vs new personal best (only when saved)', () => {
    const over = (save: GameSnapshot['save']) =>
      feedbackEffects(
        snap({ phase: 'FEEDBACK' }),
        snap({ phase: 'GAME_OVER', result: gameResult({ finalScore: 900 }), save }),
        500,
      ).sounds;
    expect(over({ status: 'saved' })).toEqual(['newBest']);
    expect(over({ status: 'failed', error: 'quota-exceeded' })).toEqual(['gameOver']);
  });
});
