/**
 * P2-01 (Phase 2B review): tutorial attempt lifecycle — cancellation, errors/retry, stale callbacks,
 * timer cleanup, Strict Mode and isolation. The renderer is a controllable fake injected through the
 * component's test seam (`createRenderer`); fixation uses fake timers.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Playback, PlaybackOutcome, Renderer, TargetSize } from '@/features/game/domain/types';
import { renderWithI18n } from '@/testing/render';
import { readTutorialProgress } from '../tutorial-progress';
import { TutorialScreen } from '../tutorial-screen';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/tutorial',
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

const FIX = 100;

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const COMPLETED: PlaybackOutcome = {
  status: 'completed',
  actualTravelMs: 3000,
  diagnostics: { frames: 180, maxFrameGapMs: 17, meanFrameGapMs: 16.7, font: 'primary' },
};

/** A renderer whose prepare / playback outcomes are driven by the test. */
function fakeRendererFactory() {
  const created: FakeRenderer[] = [];
  const factory = vi.fn(() => {
    const r = new FakeRenderer();
    created.push(r);
    return r;
  });
  return { factory, created, last: () => created[created.length - 1]! };
}
class FakeRenderer implements Renderer {
  prepares: ReturnType<typeof deferred<TargetSize>>[] = [];
  plays: { d: ReturnType<typeof deferred<PlaybackOutcome>>; cancel: ReturnType<typeof vi.fn> }[] =
    [];
  autoPrepare = true;
  disposed = false;
  clear = vi.fn();
  beginSession = vi.fn();
  prepare = vi.fn((): Promise<TargetSize> => {
    const d = deferred<TargetSize>();
    this.prepares.push(d);
    if (this.autoPrepare) d.resolve({ width: 120, height: 90 });
    return d.promise;
  });
  play = vi.fn((): Playback => {
    const d = deferred<PlaybackOutcome>();
    const cancel = vi.fn(() => d.resolve({ status: 'cancelled' }));
    this.plays.push({ d, cancel });
    return { done: d.promise, cancel };
  });
  dispose = vi.fn(() => {
    this.disposed = true;
  });
}

const step = () => screen.getByTestId('tutorial').getAttribute('data-step');
const flush = () => act(async () => {});
const start = async () => {
  fireEvent.click(screen.getByTestId('tutorial-start'));
  await flush();
};
const passFixation = async () => {
  await act(async () => {
    vi.advanceTimersByTime(FIX);
  });
};
const endPlayback = async (r: FakeRenderer, outcome: PlaybackOutcome = COMPLETED, i = -1) => {
  await act(async () => {
    r.plays.at(i)!.d.resolve(outcome);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  push.mockReset();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const mount = (strict = false) => {
  const rig = fakeRendererFactory();
  const ui = <TutorialScreen createRenderer={rig.factory} fixationMs={FIX} />;
  const view = renderWithI18n(strict ? <StrictMode>{ui}</StrictMode> : ui);
  return { ...rig, ...view };
};

describe('tutorial lifecycle', () => {
  it('completes: intro → fixation → moving → answer → feedback → lives → input → finish', async () => {
    const { last } = mount();
    await start();
    expect(step()).toBe('fixation');
    expect(screen.getByTestId('fixation')).toHaveAttribute('data-visible', 'true');
    await passFixation();
    expect(step()).toBe('moving');
    await endPlayback(last());
    expect(step()).toBe('answer');
    fireEvent.click(screen.getAllByRole('button', { name: /選項 1$/ })[0]!);
    expect(step()).toBe('feedback');
    fireEvent.click(screen.getByTestId('tutorial-next'));
    fireEvent.click(screen.getByTestId('tutorial-next'));
    fireEvent.click(screen.getByTestId('tutorial-next'));
    expect(step()).toBe('finish');
    fireEvent.click(screen.getByTestId('tutorial-finish'));
    expect(readTutorialProgress().status).toBe('completed');
    expect(push).toHaveBeenCalledWith('/play');
  });

  it('skip during moving cancels the playback and leaves no timers', async () => {
    const { last } = mount();
    await start();
    await passFixation();
    fireEvent.click(screen.getByTestId('tutorial-skip'));
    expect(last().plays[0]!.cancel).toHaveBeenCalledTimes(1);
    expect(readTutorialProgress().status).toBe('skipped');
    await flush();
    expect(step()).not.toBe('answer');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('replay ("try again") starts a fresh attempt', async () => {
    const { last } = mount();
    await start();
    await passFixation();
    await endPlayback(last());
    fireEvent.click(screen.getAllByRole('button', { name: /選項 2$/ })[0]!);
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId('tutorial-next'));
    fireEvent.click(screen.getByTestId('tutorial-again'));
    await flush();
    expect(step()).toBe('fixation');
    expect(last().prepare).toHaveBeenCalledTimes(2);
    await passFixation();
    await endPlayback(last());
    expect(step()).toBe('answer');
  });

  it('leaving during fixation clears the fixation timer (no late playback)', async () => {
    const { last, unmount } = mount();
    const base = vi.getTimerCount();
    await start();
    const r = last();
    expect(vi.getTimerCount()).toBe(base + 1); // the fixation timer
    unmount();
    expect(vi.getTimerCount()).toBeLessThanOrEqual(base); // fixation timer cleared (React's own scheduler timer may remain)
    await passFixation();
    expect(r.play).not.toHaveBeenCalled();
    expect(r.disposed).toBe(true);
  });

  it('leaving during moving cancels the playback', async () => {
    const { last, unmount } = mount();
    await start();
    await passFixation();
    const r = last();
    unmount();
    expect(r.plays[0]!.cancel).toHaveBeenCalledTimes(1);
    expect(r.disposed).toBe(true);
  });

  it('the exit button cancels the attempt before navigating home', async () => {
    const { last } = mount();
    await start();
    await passFixation();
    fireEvent.click(screen.getByRole('button', { name: '離開教學' }));
    expect(last().plays[0]!.cancel).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/');
  });

  it('a rapid double Start creates exactly one attempt', async () => {
    const { last } = mount();
    const base = vi.getTimerCount();
    const btn = screen.getByTestId('tutorial-start');
    fireEvent.click(btn);
    fireEvent.click(btn);
    await flush();
    expect(last().prepare).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(base + 1); // one fixation timer
  });

  it('a prepare error shows an understandable message with Retry', async () => {
    const { last } = mount();
    last().autoPrepare = false;
    fireEvent.click(screen.getByTestId('tutorial-start'));
    await act(async () => {
      last().prepares[0]!.reject(new Error('font'));
    });
    expect(step()).toBe('error');
    expect(screen.getByRole('alert')).toHaveTextContent('目標動畫沒有順利完成');
    last().autoPrepare = true;
    fireEvent.click(screen.getByTestId('tutorial-retry'));
    await flush();
    expect(step()).toBe('fixation');
    await passFixation();
    await endPlayback(last());
    expect(step()).toBe('answer');
  });

  it('a playback error never leaves the screen stuck in "moving"', async () => {
    const { last } = mount();
    await start();
    await passFixation();
    await endPlayback(last(), { status: 'error', message: 'raf' });
    expect(step()).toBe('error');
    expect(screen.getByTestId('tutorial-retry')).toBeInTheDocument();
  });

  it('retry works after a playback cancelled from outside', async () => {
    const { last } = mount();
    await start();
    await passFixation();
    await endPlayback(last(), { status: 'cancelled' });
    expect(step()).toBe('error');
    fireEvent.click(screen.getByTestId('tutorial-retry'));
    await flush();
    await passFixation();
    await endPlayback(last());
    expect(step()).toBe('answer');
  });

  it('stale callbacks of a cancelled attempt never update the UI', async () => {
    const { last } = mount();
    last().autoPrepare = false;
    fireEvent.click(screen.getByTestId('tutorial-start'));
    await flush();
    fireEvent.click(screen.getByTestId('tutorial-skip')); // cancels attempt 1 (router is mocked)
    await act(async () => {
      last().prepares[0]!.resolve({ width: 120, height: 90 }); // late
    });
    await passFixation();
    expect(last().play).not.toHaveBeenCalled();
    expect(step()).toBe('fixation'); // unchanged — no "moving" from the stale attempt
    expect(vi.getTimerCount()).toBe(0);
  });

  it('works under React Strict Mode (double mount) with one live renderer', async () => {
    const { created, last } = mount(true);
    expect(created.length).toBeGreaterThanOrEqual(1);
    expect(created.slice(0, -1).every((r) => r.disposed)).toBe(true);
    await start();
    await passFixation();
    await endPlayback(last());
    expect(step()).toBe('answer');
    expect(last().prepare).toHaveBeenCalledTimes(1);
  });

  it('stays isolated: only tutorial progress is written', async () => {
    const { last } = mount();
    await start();
    await passFixation();
    await endPlayback(last());
    fireEvent.click(screen.getAllByRole('button', { name: /選項 1$/ })[0]!);
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId('tutorial-next'));
    fireEvent.click(screen.getByTestId('tutorial-finish'));
    expect(Object.keys(localStorage)).toEqual(['motion-eye:tutorial']);
  });
});

describe('tutorial keyboard policy & cancellable wait (Phase 2B debt, Phase 2C)', () => {
  async function toAnswer() {
    const r = mount();
    await start();
    await passFixation();
    await endPlayback(r.last());
    expect(step()).toBe('answer');
    return r;
  }
  const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(e);
    return e;
  };

  it('1–4 picks an option (shared keyboard policy)', async () => {
    await toAnswer();
    act(() => void key({ key: '2' }));
    expect(step()).toBe('feedback');
  });

  it.each([
    ['IME composition', { key: '1', isComposing: true }],
    ['Ctrl', { key: '1', ctrlKey: true }],
    ['Meta', { key: '1', metaKey: true }],
    ['Alt', { key: '1', altKey: true }],
    ['auto-repeat', { key: '1', repeat: true }],
  ] as const)('%s is ignored', async (_name, init) => {
    await toAnswer();
    const e = key(init);
    expect(e.defaultPrevented).toBe(false);
    expect(step()).toBe('answer');
  });

  it('an already handled event is ignored', async () => {
    await toAnswer();
    const e = new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true });
    e.preventDefault();
    document.body.dispatchEvent(e);
    expect(step()).toBe('answer');
  });

  it('Enter on a focused button keeps its native activation (Skip)', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    vi.useRealTimers();
    const user = userEvent.setup();
    mount();
    screen.getByTestId('tutorial-skip').focus();
    await user.keyboard('{Enter}');
    expect(readTutorialProgress().status).toBe('skipped');
  });

  it('cancelling during fixation settles the pending wait (no dangling promise, no late step)', async () => {
    const { last } = mount();
    await start();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('tutorial-skip'));
    await flush(); // the awaited wait resolves immediately on cancel
    expect(last().play).not.toHaveBeenCalled();
    expect(step()).toBe('fixation');
  });
});
