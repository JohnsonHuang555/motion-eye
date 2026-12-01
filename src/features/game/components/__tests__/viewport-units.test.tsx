/**
 * P2-03 (Phase 2B review): the play and tutorial layouts take their height from the SMALL viewport
 * (svh), so a mobile toolbar show/hide cannot resize a height-bound (landscape) stage mid-run.
 * This only guards the CSS contract; real iOS / Android toolbar behaviour is NOT verified here
 * (see docs/TECHNICAL_DEBT.md, TD-06).
 */
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TutorialScreen } from '@/features/onboarding/tutorial-screen';
import { choiceQuestion } from '@/testing/fixtures';
import { renderGameUi, renderWithI18n } from '@/testing/render';
import { GameLayout } from '../game-screen';

vi.mock('next/navigation', () => ({
  usePathname: () => '/play',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

const heightClasses = (el: HTMLElement) =>
  [...el.classList].filter((c) => /(^|:)(min-)?h-(dvh|svh|lvh|screen)$/.test(c));

describe('viewport height units', () => {
  it('play layout: h-svh (landscape/desktop), min-h-dvh only for width-bound portrait phones', () => {
    renderGameUi(<GameLayout exitOpen={false} setExitOpen={() => undefined} />, {
      phase: 'ANSWERING',
      question: choiceQuestion(),
      answerWindow: { openedAt: 0, deadline: 5000 },
    });
    expect(heightClasses(screen.getByTestId('game')).sort()).toEqual(['h-svh', 'phone:min-h-dvh']);
  });

  it('tutorial layout uses the same contract', () => {
    renderWithI18n(<TutorialScreen />);
    expect(heightClasses(screen.getByTestId('tutorial')).sort()).toEqual([
      'h-svh',
      'phone:min-h-dvh',
    ]);
  });
});
