import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '@/features/game/testing/test-rig';
import { readTutorialProgress, TUTORIAL_KEY, writeTutorialProgress } from '../tutorial-progress';

describe('tutorial progress (separate from game records)', () => {
  it('starts unseen; completed and skipped are stored versioned', () => {
    const s = new MemoryStorage();
    const get = () => s;
    expect(readTutorialProgress(get)).toEqual({ status: null, at: null });
    expect(writeTutorialProgress('skipped', 5, get)).toBe(true);
    expect(readTutorialProgress(get)).toEqual({ status: 'skipped', at: 5 });
    expect(writeTutorialProgress('completed', 9, get)).toBe(true);
    expect(JSON.parse(s.getItem(TUTORIAL_KEY)!)).toEqual({
      version: 1,
      status: 'completed',
      at: 9,
    });
    expect([...s.data.keys()]).toEqual([TUTORIAL_KEY]); // never touches motion-eye:records
  });

  it('never downgrades completed to skipped', () => {
    const s = new MemoryStorage();
    writeTutorialProgress('completed', 1, () => s);
    writeTutorialProgress('skipped', 2, () => s);
    expect(readTutorialProgress(() => s).status).toBe('completed');
  });

  it('leaves unknown newer versions untouched; tolerates bad JSON and missing storage', () => {
    const s = new MemoryStorage();
    s.setItem(TUTORIAL_KEY, JSON.stringify({ version: 9, status: 'completed' }));
    expect(readTutorialProgress(() => s).status).toBeNull();
    expect(writeTutorialProgress('completed', 1, () => s)).toBe(false);
    expect(JSON.parse(s.getItem(TUTORIAL_KEY)!).version).toBe(9);
    s.setItem(TUTORIAL_KEY, '{bad');
    expect(readTutorialProgress(() => s).status).toBeNull();
    expect(readTutorialProgress(() => null).status).toBeNull();
    expect(writeTutorialProgress('completed', 1, () => null)).toBe(false);
  });
});
