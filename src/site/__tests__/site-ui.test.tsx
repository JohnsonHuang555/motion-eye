import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HomePage } from '@/features/home/home-page';
import { SpeedTrack } from '@/features/home/speed-track';
import { readTutorialProgress } from '@/features/onboarding/tutorial-progress';
import { TutorialScreen } from '@/features/onboarding/tutorial-screen';
import { SelectionPage } from '@/features/selection/selection-page';
import { renderWithData } from '@/testing/render';
import { ComingSoon } from '@/ui/coming-soon';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

beforeEach(() => {
  push.mockReset();
  document.cookie = 'motion-eye-locale=; max-age=0; path=/';
});

describe('Coming Soon', () => {
  it('renders a visible, non-interactive marker', async () => {
    await renderWithData(<ComingSoon />);
    expect(screen.getByTestId('coming-soon')).toHaveTextContent('Coming Soon');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Language switch', () => {
  it('switches zh-TW ⇄ en, re-renders text, sets <html lang> and remembers the choice', async () => {
    await renderWithData(<SelectionPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('選擇挑戰');
    fireEvent.click(screen.getByTestId('language-switcher'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Choose your challenge');
    expect(document.documentElement.lang).toBe('en');
    expect(document.cookie).toContain('motion-eye-locale=en');
    fireEvent.click(screen.getByTestId('language-switcher'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('選擇挑戰');
    expect(document.documentElement.lang).toBe('zh-Hant-TW');
  });
});

describe('Game selection', () => {
  it('Number Rush + Classic launches /play, + Practice opens /practice; others cannot start', async () => {
    await renderWithData(<SelectionPage />);
    expect(screen.getByTestId('launch')).toHaveAttribute('href', '/play');
    fireEvent.click(screen.getByTestId('mode-practice'));
    expect(screen.getByTestId('launch')).toHaveAttribute('href', '/practice');
    fireEvent.click(screen.getByTestId('mode-time'));
    expect(screen.getByTestId('launch').tagName).toBe('BUTTON');
    expect(screen.getByTestId('launch')).toBeDisabled();
    expect(screen.getByTestId('launch-bar')).toHaveTextContent('此模式尚未開放');
    fireEvent.click(screen.getByTestId('mode-classic'));
    fireEvent.click(screen.getByTestId('content-word'));
    expect(screen.getByTestId('launch')).toBeDisabled();
    expect(screen.getByTestId('launch-bar')).toHaveTextContent('此辨識類型尚未開放');
    // Every unavailable item is marked Coming Soon.
    expect(
      within(screen.getByTestId('content-word')).getByTestId('coming-soon'),
    ).toBeInTheDocument();
    for (const m of ['time', 'survival', 'daily'])
      expect(
        within(screen.getByTestId(`mode-${m}`)).getByTestId('coming-soon'),
      ).toBeInTheDocument();
  });

  it('radio groups expose the selection to assistive tech', async () => {
    await renderWithData(<SelectionPage />);
    expect(screen.getByTestId('content-number')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByTestId('content-shape'));
    expect(screen.getByTestId('content-shape')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('content-number')).toHaveAttribute('aria-checked', 'false');
  });
});

describe('Home personal best', () => {
  it('shows "no record" for the current ruleset even when other rulesets have records', async () => {
    localStorage.setItem(
      'motion-eye:records',
      JSON.stringify({
        version: 1,
        records: [
          {
            sessionId: 'old',
            rulesetVersion: 'gbs-0.0',
            contentType: 'number',
            mode: 'classic',
            seed: 1,
            isDebug: false,
            finalScore: 9999,
            correctCount: 1,
            wrongCount: 0,
            timeoutCount: 0,
            totalAnswered: 1,
            accuracy: 1,
            highestPassedLevel: 1,
            reachedLevel: 1,
            maxCombo: 1,
            fastestSuccessfulBaseDurationMs: 2400,
            actualTravelDurationMs: 2600,
            gameDurationMs: 1000,
            startedAt: 1,
            completedAt: 1001,
          },
        ],
      }),
    );
    await renderWithData(<HomePage />);
    expect(screen.getByTestId('best-score-value')).toHaveTextContent('尚無紀錄');
    expect(screen.getByTestId('start')).toHaveAttribute('href', '/play');
    // Phase 2C: Practice left "Coming Soon" and became a live entry.
    expect(screen.getAllByTestId('future-feature')).toHaveLength(3);
    expect(screen.getByTestId('home-practice')).toHaveAttribute('href', '/practice');
  });

  it('shows a valid 0-point record as 0 (not "no record")', async () => {
    localStorage.setItem(
      'motion-eye:records',
      JSON.stringify({
        version: 1,
        records: [
          {
            sessionId: 'z',
            rulesetVersion: 'gbs-0.1',
            contentType: 'number',
            mode: 'classic',
            seed: 1,
            isDebug: false,
            finalScore: 0,
            correctCount: 0,
            wrongCount: 3,
            timeoutCount: 3,
            totalAnswered: 3,
            accuracy: 0,
            highestPassedLevel: 0,
            reachedLevel: 1,
            maxCombo: 0,
            fastestSuccessfulBaseDurationMs: null,
            actualTravelDurationMs: null,
            gameDurationMs: 20000,
            startedAt: 1,
            completedAt: 20001,
          },
        ],
      }),
    );
    await renderWithData(<HomePage />);
    expect(screen.getByTestId('best-score-value')).toHaveTextContent(/^0$/);
  });
});

describe('Reduced motion', () => {
  it('the hero speed track does not animate: numbers are shown statically', async () => {
    (window as unknown as { __reducedMotion: boolean }).__reducedMotion = true;
    let frames = 0;
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      if (frames++ === 0) cb(performance.now()); // run exactly one frame
      return frames;
    });
    await renderWithData(<SpeedTrack />);
    const nums = document.querySelectorAll<HTMLElement>('[data-num]');
    expect(nums).toHaveLength(3);
    for (const n of nums) {
      expect(n.style.visibility).toBe('visible');
      expect(n.style.transform).toMatch(/^translate3d\(/);
    }
    raf.mockRestore();
  });
});

describe('Tutorial (isolated)', () => {
  it('starts at the intro, can be skipped, and only writes tutorial progress', async () => {
    await renderWithData(<TutorialScreen />);
    expect(screen.getByTestId('tutorial')).toHaveAttribute('data-step', 'intro');
    expect(screen.getByTestId('tutorial-card-intro')).toHaveTextContent('目標只會出現一次');
    fireEvent.click(screen.getByTestId('tutorial-skip'));
    expect(readTutorialProgress().status).toBe('skipped');
    expect(push).toHaveBeenCalledWith('/play');
    expect(localStorage.getItem('motion-eye:records')).toBeNull();
  });

  it('starting the tutorial leaves the intro and creates no game records', async () => {
    // jsdom has no layout: give the target a measurable size.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(160);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(124);
    await renderWithData(<TutorialScreen />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('tutorial-start'));
    });
    expect(screen.getByTestId('tutorial').getAttribute('data-step')).not.toBe('intro');
    expect(localStorage.getItem('motion-eye:records')).toBeNull();
  });
});
