import { StrictMode } from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController } from '../../application/game-controller';
import { useGameSession } from '../use-game-session';

describe('useGameSession', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('React Strict Mode creates exactly one session and leaves no duplicate listeners', () => {
    const startSpy = vi.spyOn(GameController.prototype, 'start');
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const { result, unmount } = renderHook(() => useGameSession({}), { wrapper: StrictMode });
    vi.advanceTimersByTime(1);
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(result.current.store.getState().snapshot.phase).toBe('COUNTDOWN');
    const visAdds = add.mock.calls.filter(([t]) => t === 'visibilitychange').length;
    const visRemoves = remove.mock.calls.filter(([t]) => t === 'visibilitychange').length;
    expect(visAdds - visRemoves).toBe(1); // one live listener
    unmount();
    expect(remove.mock.calls.filter(([t]) => t === 'visibilitychange').length).toBe(visAdds);
    expect(result.current.store.getState().snapshot.phase).toBe('INTERRUPTED');
  });

  it('hiding the page interrupts an active run', () => {
    const { result } = renderHook(() => useGameSession({}));
    vi.advanceTimersByTime(1);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(result.current.store.getState().snapshot).toMatchObject({
      phase: 'INTERRUPTED',
      interruption: 'visibility-hidden',
    });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });
});
