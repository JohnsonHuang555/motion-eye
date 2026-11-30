// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseHarnessParams } from '../harness-params';

describe('harness params', () => {
  it('ignored entirely when the harness is disabled (production)', () => {
    expect(parseHarnessParams(new URLSearchParams('level=21&seed=5'), false)).toEqual({});
  });
  it('accepted params always create a debug session', () => {
    expect(
      parseHarnessParams(
        new URLSearchParams('level=21&seed=5&lives=1&content=0281,12,abc,123456789'),
        true,
      ),
    ).toEqual({
      startLevel: 21,
      seed: 5,
      startLives: 1,
      forcedContents: ['0281', '12'],
      isDebug: true,
    });
  });
  it('invalid values are dropped', () => {
    expect(parseHarnessParams(new URLSearchParams('level=0&lives=7&seed=-1'), true)).toEqual({});
  });
});
