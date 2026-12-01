import { describe, expect, it } from 'vitest';
import { CHALLENGE_MODES, CONTENT_TYPES, launchHref } from '../modes';

describe('mode catalogue', () => {
  it('Number Rush + Classic → /play and Number Rush + Practice → /practice (Phase 2C); nothing else', () => {
    for (const c of CONTENT_TYPES)
      for (const m of CHALLENGE_MODES)
        expect(launchHref(c.id, m.id)).toBe(
          c.id !== 'number'
            ? null
            : m.id === 'classic'
              ? '/play'
              : m.id === 'practice'
                ? '/practice'
                : null,
        );
  });
  it('lists every prototype content type and challenge mode', () => {
    expect(CONTENT_TYPES.map((c) => c.name)).toEqual([
      'Number Rush',
      'Word Flash',
      'Shape Tracker',
      'Mixed Challenge',
    ]);
    expect(CHALLENGE_MODES.map((m) => m.id)).toEqual([
      'classic',
      'practice',
      'time',
      'survival',
      'daily',
    ]);
    expect(CHALLENGE_MODES.find((m) => m.id === 'practice')?.plannedPhase).toBe('2C');
  });
});
