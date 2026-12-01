/** Review regression check: the resume countdown of a practice session never says "Classic · Lv". */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderGameUi } from '@/testing/render';
import { CountdownOverlay } from '../countdown-overlay';

describe('Countdown overlay mode label', () => {
  it('Classic: mode + level', () => {
    renderGameUi(<CountdownOverlay />, { phase: 'COUNTDOWN', countdown: 3, mode: 'classic' });
    expect(screen.getByTestId('countdown-mode').textContent).toBe('Number Rush · 經典模式');
    expect(screen.getByText('Lv.1')).toBeTruthy();
  });

  it('Practice: practice label, no level', () => {
    renderGameUi(<CountdownOverlay />, { phase: 'COUNTDOWN', countdown: 2, mode: 'practice' });
    expect(screen.getByTestId('countdown-mode').textContent).toBe('Number Rush · 練習模式');
    expect(screen.queryByText(/^Lv\./)).toBeNull();
  });
});
