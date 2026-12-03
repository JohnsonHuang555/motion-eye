/**
 * P2-02 (Phase 2D-1 review): practice setup persistence. No storage write inside a React state updater
 * (Strict Mode double-invokes updaters), rapid changes coalesce into one write, start always uses the
 * latest setup, a clear / another tab's change cancels a pending write, and unavailable storage never
 * blocks play.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_CHANGED_EVENT } from '@/features/data/data-events';
import {
  PRACTICE_CONFIG_KEY,
  resetPracticeConfigMemory,
} from '@/features/game/infrastructure/storage/practice-repository';
import { renderWithI18n } from '@/testing/render';
import { CONFIG_WRITE_DELAY_MS, PracticeSetupPage } from '../practice-setup-page';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/practice',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

const configWrites = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter((c) => c[0] === PRACTICE_CONFIG_KEY).length;
const stored = () => JSON.parse(localStorage.getItem(PRACTICE_CONFIG_KEY) ?? 'null');

function renderSetup() {
  renderWithI18n(
    <StrictMode>
      <PracticeSetupPage />
    </StrictMode>,
  );
  return screen.getByTestId('practice-setup');
}

beforeEach(() => {
  vi.useFakeTimers();
  push.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  resetPracticeConfigMemory();
});

describe('P2-02 — practice setup writes', () => {
  it('Strict Mode + rapid changes → no write per click, one coalesced write of the latest setup', () => {
    renderSetup();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    fireEvent.click(screen.getByTestId('level-preset-6'));
    fireEvent.click(screen.getByTestId('level-preset-10'));
    fireEvent.click(screen.getByTestId('level-preset-21'));
    expect(configWrites(setItem)).toBe(0); // nothing written from the updaters / clicks themselves
    act(() => void vi.advanceTimersByTime(CONFIG_WRITE_DELAY_MS));
    expect(configWrites(setItem)).toBe(1);
    const shown = screen.getByTestId('practice-summary').textContent;
    act(() => void vi.advanceTimersByTime(CONFIG_WRITE_DELAY_MS * 3));
    expect(configWrites(setItem)).toBe(1);
    expect(stored()).not.toBeNull();
    expect(screen.getByTestId('practice-summary').textContent).toBe(shown);
  });

  it('start right after a change (before the delay) plays the latest setup', () => {
    renderSetup();
    fireEvent.click(screen.getByTestId('level-preset-21'));
    expect(stored()).toBeNull(); // still pending
    fireEvent.click(screen.getByTestId('practice-start'));
    expect(push).toHaveBeenCalledWith('/practice/play');
    const saved = stored();
    expect(saved.config?.sourceLevel ?? saved.sourceLevel).toBe(21); // written before navigating
    // no stale pending write lands afterwards
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    act(() => void vi.advanceTimersByTime(CONFIG_WRITE_DELAY_MS * 2));
    expect(configWrites(setItem)).toBe(0);
  });

  it('a clear (this tab) or another tab’s change cancels the pending write (never written back)', () => {
    renderSetup();
    fireEvent.click(screen.getByTestId('level-preset-21'));
    act(() => {
      localStorage.removeItem(PRACTICE_CONFIG_KEY); // the clear
      window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: ['practice'] }));
    });
    act(() => void vi.advanceTimersByTime(CONFIG_WRITE_DELAY_MS * 2));
    expect(localStorage.getItem(PRACTICE_CONFIG_KEY)).toBeNull();

    fireEvent.click(screen.getByTestId('level-preset-10'));
    act(() => {
      localStorage.setItem(PRACTICE_CONFIG_KEY, 'other-tab');
      window.dispatchEvent(new StorageEvent('storage', { key: PRACTICE_CONFIG_KEY }));
    });
    act(() => void vi.advanceTimersByTime(CONFIG_WRITE_DELAY_MS * 2));
    expect(localStorage.getItem(PRACTICE_CONFIG_KEY)).toBe('other-tab'); // newer value kept
  });

  it('unmount / page hide flush the pending change', () => {
    const view = renderWithI18n(<PracticeSetupPage />);
    fireEvent.click(screen.getByTestId('level-preset-21'));
    expect(stored()).toBeNull();
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(stored()).not.toBeNull();
    localStorage.removeItem(PRACTICE_CONFIG_KEY);
    fireEvent.click(screen.getByTestId('level-preset-6'));
    view.unmount();
    expect(stored()).not.toBeNull();
  });

  it('storage unavailable: changes and start still work (practice is playable)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    renderSetup();
    fireEvent.click(screen.getByTestId('level-preset-21'));
    act(() => void vi.advanceTimersByTime(CONFIG_WRITE_DELAY_MS));
    fireEvent.click(screen.getByTestId('practice-start'));
    expect(push).toHaveBeenCalledWith('/practice/play');
  });
});
