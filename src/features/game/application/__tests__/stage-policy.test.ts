// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isEffectiveStageChange } from '../stage-policy';

describe('stage change policy', () => {
  const base = { width: 390, height: 234, orientation: 'portrait' as const };
  it('mobile address bar (height-only change) is not an effective change', () => {
    expect(isEffectiveStageChange(base, { ...base, height: 300 })).toBe(false);
  });
  it('sub-pixel / scrollbar jitter is ignored', () => {
    expect(isEffectiveStageChange(base, { ...base, width: 374 })).toBe(false);
  });
  it('real width change or orientation flip is effective', () => {
    expect(isEffectiveStageChange(base, { ...base, width: 300 })).toBe(true);
    expect(isEffectiveStageChange(base, { ...base, orientation: 'landscape' })).toBe(true);
  });
});
