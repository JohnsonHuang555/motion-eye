import { StrictMode, useEffect } from 'react';
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController } from '../../application/game-controller';
import { useGameSession } from '../use-game-session';
import type { GameSessionHandle, StageHandle } from '../use-game-session';

const portrait = (width: number) => ({
  width,
  height: (width * 3) / 5,
  orientation: 'portrait' as const,
});

/** Minimal stand-in for <GameStage>: attaches on mount, reports its width, detaches on unmount. */
function FakeStage({
  h,
  width,
  onHandle,
}: {
  h: GameSessionHandle;
  width: number;
  onHandle?: ((s: StageHandle) => void) | undefined;
}) {
  useEffect(() => {
    const stage = h.commands.attachStage();
    onHandle?.(stage);
    stage.report(portrait(width));
    return () => stage.detach();
  }, [h, width, onHandle]);
  return null;
}

function Screen({
  stageWidth,
  stageKey = 'a',
  onHandle,
  onSession,
}: {
  stageWidth: number | null;
  stageKey?: string;
  onHandle?: ((s: StageHandle) => void) | undefined;
  onSession: (h: GameSessionHandle) => void;
}) {
  const h = useGameSession({});
  onSession(h);
  return stageWidth === null ? null : (
    <FakeStage key={stageKey} h={h} width={stageWidth} onHandle={onHandle} />
  );
}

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

  describe('stage observation lifecycle (P1-03)', () => {
    const phase = (h: GameSessionHandle) => h.store.getState().snapshot;

    it.each([false, true])(
      'stage mounted before the controller (strict mode: %s): first effective resize interrupts',
      (strict) => {
        let h!: GameSessionHandle;
        let stage!: StageHandle;
        const ui = (
          <Screen stageWidth={390} onSession={(x) => (h = x)} onHandle={(s) => (stage = s)} />
        );
        render(strict ? <StrictMode>{ui}</StrictMode> : ui);
        act(() => vi.advanceTimersByTime(1));
        expect(phase(h).phase).toBe('COUNTDOWN');
        act(() => stage.report(portrait(370))); // 20 px from the mount-time size: tolerated
        expect(phase(h).phase).toBe('COUNTDOWN');
        // 40 px from the mount-time size. Only detected if the observation made before the
        // controller existed became the baseline (it is not repeated by ResizeObserver).
        act(() => stage.report(portrait(350)));
        expect(phase(h)).toMatchObject({ phase: 'INTERRUPTED', interruption: 'stage-resized' });
      },
    );

    it('a remounted stage replaces the old one; stale callbacks of the old stage are ignored', () => {
      let h!: GameSessionHandle;
      const handles: StageHandle[] = [];
      const onHandle = (s: StageHandle) => handles.push(s);
      const { rerender } = render(
        <Screen stageWidth={390} onSession={(x) => (h = x)} onHandle={onHandle} />,
      );
      act(() => vi.advanceTimersByTime(1));
      const oldStage = handles.at(-1)!;
      // stage remounts (e.g. layout change) with the same size during the run
      rerender(
        <Screen stageWidth={390} stageKey="b" onSession={(x) => (h = x)} onHandle={onHandle} />,
      );
      act(() => oldStage.report(portrait(200))); // stale callback from the unmounted stage
      expect(phase(h).phase).toBe('COUNTDOWN');
      act(() => handles.at(-1)!.report(portrait(300)));
      expect(phase(h)).toMatchObject({ phase: 'INTERRUPTED', interruption: 'stage-resized' });
      // retry with the new stage size as baseline
      act(() => h.commands.start());
      act(() => handles.at(-1)!.report(portrait(300)));
      expect(phase(h).phase).toBe('COUNTDOWN');
      act(() => handles.at(-1)!.report(portrait(390)));
      expect(phase(h).phase).toBe('INTERRUPTED');
    });

    it('route change (unmount) releases the stage; nothing fires afterwards', () => {
      let h!: GameSessionHandle;
      let stage!: StageHandle;
      const { unmount } = render(
        <Screen stageWidth={390} onSession={(x) => (h = x)} onHandle={(s) => (stage = s)} />,
      );
      act(() => vi.advanceTimersByTime(1));
      unmount();
      expect(phase(h).phase).toBe('INTERRUPTED');
      expect(() => stage.report(portrait(100))).not.toThrow();
      expect(phase(h).interruption).toBe('unmount');
    });
  });
});
