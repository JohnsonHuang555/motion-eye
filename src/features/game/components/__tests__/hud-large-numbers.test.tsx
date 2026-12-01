/**
 * P2-02 (Phase 2B review): large-number policy. HUD shows the full number up to 999,999 and a
 * compact (never rounded-up) form from 1,000,000; the full value stays in the accessible label. The
 * result screen always shows the full score. No rule / score change.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COMPACT_FROM, COMPACT_FROM_NARROW, getTranslator } from '@/i18n/translate';
import { gameResult, stats } from '@/testing/fixtures';
import { renderGameUi } from '@/testing/render';
import { GameHud } from '../game-hud';
import { GameResult } from '../game-result';

/** Stress data from the review: score / level / combo. */
const STRESS = [
  [0, 1, 0],
  [8450, 7, 12],
  [999_999, 100, 199],
  [9_999_999, 300, 599],
  [99_999_999, 1000, 1999],
] as const;

describe('compact number policy', () => {
  it('full below 1,000,000; compact (truncated, never rounded up) from there', () => {
    const zh = getTranslator('zh-TW');
    const en = getTranslator('en');
    expect(COMPACT_FROM).toBe(1_000_000);
    expect(en.compact(999_999)).toBe('999,999');
    expect(en.compact(1_000_000)).toBe('1M');
    expect(en.compact(1_259_999)).toBe('1.25M');
    expect(en.compact(9_999_999)).toBe('9.99M');
    expect(en.compact(99_999_999)).toBe('99.9M');
    expect(zh.compact(999_999)).toBe('999,999');
    expect(zh.compact(1_250_000)).toBe('125萬');
    expect(zh.compact(99_999_999)).toBe('9990萬');
    // Narrow HUDs (portrait phone / short landscape) switch from 100,000.
    expect(COMPACT_FROM_NARROW).toBe(100_000);
    expect(en.compact(99_999, COMPACT_FROM_NARROW)).toBe('99,999');
    expect(en.compact(999_999, COMPACT_FROM_NARROW)).toBe('999K');
    expect(zh.compact(999_999, COMPACT_FROM_NARROW)).toBe('99.9萬');
  });
});

describe.each(['zh-TW', 'en'] as const)('HUD with stress values (%s)', (locale) => {
  it.each(STRESS)(
    'score %i · Lv.%i · combo %i: values shown, full score in the label',
    (score, level, combo) => {
      renderGameUi(
        <GameHud onExit={() => undefined} />,
        { phase: 'ANSWERING', stats: stats({ score, level, combo }) },
        { locale, previousBest: score },
      );
      const t = getTranslator(locale);
      const el = screen.getByTestId('score');
      expect(el.textContent).toBe(t.compact(score)); // wide HUD (jsdom matches no media query)
      expect(screen.getByTestId('score-full')).toHaveTextContent(
        t.t('hud.scoreAria', { score: t.num(score) }),
      );
      expect(screen.getByTestId('level')).toHaveTextContent(`Lv.${level}`);
      expect(screen.getByTestId('combo')).toHaveTextContent(String(combo));
      expect(screen.getByTestId('lives')).toBeInTheDocument();
    },
  );
});

describe('result keeps the full score', () => {
  it.each(['zh-TW', 'en'] as const)('%s: 99,999,999 is shown in full, sized to fit', (locale) => {
    renderGameUi(
      <GameResult />,
      { phase: 'GAME_OVER', result: gameResult({ finalScore: 99_999_999 }) },
      { locale },
    );
    const el = screen.getByTestId('final-score');
    expect(el).toHaveTextContent('99,999,999');
    expect(screen.getByTestId('final-score-full')).toHaveTextContent('99,999,999');
    expect(el.style.fontSize).toMatch(/cqi/); // shrinks with the column width, never compacts
  });
});

describe('narrow HUD (portrait phone / short landscape)', () => {
  it('switches to the compact form from 100,000', () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...mm(q), matches: true })) as typeof window.matchMedia;
    try {
      renderGameUi(<GameHud onExit={() => undefined} />, {
        phase: 'ANSWERING',
        stats: stats({ score: 999_999 }),
      });
      expect(screen.getByTestId('score')).toHaveTextContent(/^99\.9萬$/);
      expect(screen.getByTestId('score-full')).toHaveTextContent('999,999');
    } finally {
      window.matchMedia = mm;
    }
    expect(getTranslator('en').compact(99_999, COMPACT_FROM_NARROW)).toBe('99,999');
  });
});
