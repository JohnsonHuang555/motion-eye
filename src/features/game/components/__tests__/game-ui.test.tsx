import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderGameUi } from '@/testing/render';
import { answer, choiceQuestion, gameResult, inputQuestion, stats } from '@/testing/fixtures';
import { AnswerArea } from '../answer-area';
import { FeedbackOverlay } from '../feedback-overlay';
import { GameHud } from '../game-hud';
import { GameResult } from '../game-result';
import { InterruptedView } from '../interrupted-view';
import { ReadyOverlay } from '../ready-overlay';

const answering = { phase: 'ANSWERING' as const, answerWindow: { openedAt: 0, deadline: 5000 } };

describe('GameHud', () => {
  it('shows lives, level, combo and score; lost lives are outlined, last life is labelled', () => {
    const { set } = renderGameUi(<GameHud onExit={() => undefined} />, {
      phase: 'READY',
      stats: stats({ score: 1250, level: 7, lives: 2, combo: 3 }),
    });
    const lives = screen.getByTestId('lives');
    expect(lives).toHaveAttribute('data-lives', '2');
    expect(lives).toHaveAccessibleName('剩餘生命 2/3');
    expect(screen.getByTestId('level')).toHaveTextContent('Lv.7');
    expect(screen.getByTestId('score')).toHaveTextContent('1,250');
    // Screen-reader text (aria-label is not allowed on a generic element — Phase 2B review).
    expect(screen.getByTestId('combo').querySelector('.sr-only')).toHaveTextContent(
      '連續答對 3，倍率 ×1.10',
    );
    expect(screen.getByTestId('score-full')).toHaveTextContent('分數 1,250');
    act(() => set({ stats: stats({ lives: 1 }) }));
    expect(screen.getByTestId('lives')).toHaveAccessibleName('剩餘生命 1/3，最後一條生命');
    expect(screen.getByText('最後一條')).toBeInTheDocument(); // text, not colour only
  });

  it('personal best indicator compares with the stored best of the current ruleset', () => {
    const { set } = renderGameUi(
      <GameHud onExit={() => undefined} />,
      { stats: stats({ score: 100 }) },
      { previousBest: 500 },
    );
    expect(screen.getByTestId('hud-best')).toHaveTextContent(/^個人最高500500$/); // sr-only + visible
    act(() => set({ stats: stats({ score: 600 }) }));
    expect(screen.getByTestId('hud-best')).toHaveTextContent(/^新紀錄600600$/);
  });

  it('exit button has an accessible name and calls back', () => {
    let exited = false;
    renderGameUi(<GameHud onExit={() => (exited = true)} />, {});
    fireEvent.click(screen.getByRole('button', { name: '退出挑戰' }));
    expect(exited).toBe(true);
  });
});

describe('Answer area', () => {
  it('shows nothing to answer while the target is moving', () => {
    renderGameUi(<AnswerArea />, { phase: 'PLAYING', question: choiceQuestion() });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('注視中央 · 目標完全離開畫面後顯示選項')).toBeInTheDocument();
  });

  it('four options 2×2, submit on click, no correctness marks before settlement', () => {
    const { commands } = renderGameUi(<AnswerArea />, { ...answering, question: choiceQuestion() });
    const group = screen.getByRole('group', { name: '四個選項' });
    expect(within(group).getAllByRole('button')).toHaveLength(4);
    expect(screen.queryByText('正確答案')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '85，8 5，選項 2' }));
    expect(commands.submitChoice).toHaveBeenCalledWith('85');
  });

  it('after settlement the buttons are disabled (no double submit) and marks are shown', () => {
    const { commands } = renderGameUi(<AnswerArea />, {
      phase: 'FEEDBACK',
      question: choiceQuestion(),
      feedback: answer({ outcome: 'wrong', submitted: '85', expected: '58' }),
    });
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button')[0]!);
    expect(commands.submitChoice).not.toHaveBeenCalled();
    expect(screen.getByText('正確答案')).toBeInTheDocument();
    expect(screen.getByText('你的選擇（錯誤）')).toBeInTheDocument();
  });

  it('typed answer: 8 slots, leading zeros kept, confirm disabled until complete', () => {
    const { set, commands } = renderGameUi(<AnswerArea />, {
      ...answering,
      question: inputQuestion(8),
      input: '0042',
    });
    expect(screen.getByTestId('input-panel')).toBeInTheDocument();
    const slots = screen.getByTestId('input-slots');
    expect(slots.children).toHaveLength(8);
    expect(slots).toHaveAccessibleName('答案 0 0 4 2，已輸入 4/8 位');
    expect(screen.getByTestId('confirm')).toBeDisabled();
    act(() => set({ input: '00428100', canSubmitInput: true }));
    expect(screen.getByTestId('confirm')).toBeEnabled();
    fireEvent.click(screen.getByTestId('confirm'));
    expect(commands.submitInput).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    expect(commands.inputKey).toHaveBeenCalledWith({ kind: 'digit', digit: '0' });
    fireEvent.click(screen.getByRole('button', { name: '刪除一位' }));
    expect(commands.inputKey).toHaveBeenLastCalledWith({ kind: 'backspace' });
  });

  it('no native text input exists (the phone keyboard is never opened)', () => {
    renderGameUi(<AnswerArea />, { ...answering, question: inputQuestion(8) });
    expect(document.querySelector('input, textarea, [contenteditable="true"]')).toBeNull();
  });
});

describe('Mode switch notice (Lv.6 → Lv.7)', () => {
  it('appears in READY with the input rule; nothing about the upcoming answer', () => {
    renderGameUi(<ReadyOverlay />, {
      phase: 'READY',
      modeSwitchNotice: true,
      readyStage: 'notice',
      question: inputQuestion(3, { level: 7 }),
    });
    const n = screen.getByTestId('mode-switch-notice');
    expect(n).toHaveTextContent('作答方式切換：改為自行輸入');
    expect(n).toHaveTextContent('3 位數字，作答時間 8 秒');
  });
});

describe('Mode switch notice → fixation (TD-04)', () => {
  it('after the notice, READY shows the ordinary fixation screen (notice gone)', () => {
    renderGameUi(<ReadyOverlay />, {
      phase: 'READY',
      modeSwitchNotice: true,
      readyStage: 'fixation',
      question: inputQuestion(3, { level: 7 }),
    });
    expect(screen.queryByTestId('mode-switch-notice')).toBeNull();
    expect(screen.getByText('輸入作答 · 3 位數')).toBeInTheDocument();
  });
});

describe('Feedback overlay', () => {
  it('correct: icon + text + points; combo milestone and new best chips', () => {
    const fb = answer({
      questionId: 'q9',
      comboAfter: 5,
      pointsAwarded: 125,
      baseDurationMs: 2400,
    });
    const r = renderGameUi(
      <FeedbackOverlay />,
      { phase: 'FEEDBACK', feedback: fb, stats: stats({ score: 600 }) },
      { previousBest: 500 },
    );
    act(() => {
      r.presentation.recordAnswer(fb, 600);
    });
    const el = screen.getByTestId('feedback');
    expect(el).toHaveAttribute('data-outcome', 'correct');
    expect(el).toHaveTextContent('正確');
    expect(el).toHaveTextContent('+125');
    expect(screen.getByTestId('chip-combo')).toHaveTextContent('5 COMBO ×1.20');
    expect(screen.getByTestId('chip-pb')).toHaveTextContent('突破個人紀錄');
  });

  it('wrong shows the answer (raw digits) and life lost; last life and time-out are distinct', () => {
    const { set } = renderGameUi(<FeedbackOverlay />, {
      phase: 'FEEDBACK',
      feedback: answer({ outcome: 'wrong', expected: '00428100', livesAfter: 2 }),
    });
    expect(screen.getByTestId('expected')).toHaveTextContent('00428100');
    expect(screen.getByTestId('chip-life')).toHaveTextContent('生命 −1');
    act(() =>
      set({
        feedback: answer({ questionId: 'q2', outcome: 'timeout', submitted: null, livesAfter: 1 }),
      }),
    );
    expect(screen.getByTestId('feedback')).toHaveAttribute('data-outcome', 'timeout');
    expect(screen.getByTestId('feedback')).toHaveTextContent('超時');
    expect(screen.getByTestId('chip-last')).toHaveTextContent('最後一條生命');
  });

  it('level up chip shows the next level spec', () => {
    renderGameUi(<FeedbackOverlay />, {
      phase: 'FEEDBACK',
      feedback: answer({ leveledUp: true, levelBefore: 6, levelAfter: 7 }),
    });
    expect(screen.getByTestId('chip-up')).toHaveTextContent('LEVEL UP Lv.7 · 3 位');
  });
});

describe('Game result', () => {
  const done = (o = {}) => ({
    phase: 'GAME_OVER' as const,
    result: gameResult(),
    answerLog: [answer(), answer({ questionId: 'q2', outcome: 'wrong', pointsAwarded: 0 })],
    save: { status: 'saved' as const },
    ...o,
  });

  it('shows real statistics', () => {
    renderGameUi(<GameResult />, done());
    expect(screen.getByTestId('final-score')).toHaveTextContent('1,250');
    expect(screen.getByTestId('result-accuracy')).toHaveTextContent('70%');
    expect(screen.getByTestId('result-correct')).toHaveTextContent('7');
    expect(screen.getByTestId('result-wrong')).toHaveTextContent('2'); // wrong excluding time-outs
    expect(screen.getByTestId('result-timeouts')).toHaveTextContent('1');
    expect(screen.getByTestId('result-highest-level')).toHaveTextContent('Lv.4');
    expect(screen.getByTestId('result-fastest')).toHaveTextContent('1.53 秒');
    expect(screen.getByTestId('result-combo')).toHaveTextContent('5');
    expect(screen.getByTestId('result-duration')).toHaveTextContent('1 分 23 秒');
    expect(screen.getByTestId('score-chart')).toHaveAccessibleName(
      '本場分數變化：共 2 題，最終 100 分',
    );
  });

  it('no success → fastest is "—" (never 0 or Infinity)', () => {
    renderGameUi(
      <GameResult />,
      done({
        result: gameResult({
          correctCount: 0,
          accuracy: 0,
          fastestSuccessfulBaseDurationMs: null,
          highestPassedLevel: 0,
          maxCombo: 0,
        }),
      }),
    );
    expect(screen.getByTestId('result-fastest')).toHaveTextContent('—');
    expect(screen.getByTestId('result-highest-level')).toHaveTextContent('—');
  });

  it('save failed: result still shown, clear message, no "new best saved" claim, retry works', () => {
    const { commands } = renderGameUi(
      <GameResult />,
      done({ save: { status: 'failed', error: 'quota-exceeded' } }),
      { previousBest: 100 },
    );
    expect(screen.getByTestId('save-status')).toHaveAttribute('data-status', 'failed');
    expect(screen.getByTestId('save-status')).toHaveTextContent('成績未能保存：本機儲存空間已滿');
    expect(screen.getByTestId('new-best')).toHaveAttribute('data-saved', 'false');
    expect(screen.getByTestId('new-best')).toHaveTextContent('但成績未能保存');
    fireEvent.click(screen.getByTestId('retry'));
    expect(commands.start).toHaveBeenCalled();
  });

  it('uncertain save: says it could not be confirmed — never "not saved", never a new best', () => {
    renderGameUi(<GameResult />, done({ save: { status: 'failed', error: 'uncertain' } }), {
      previousBest: 100,
    });
    const line = screen.getByTestId('save-status');
    expect(line).toHaveTextContent('無法確認本場成績是否已保存');
    expect(line).not.toHaveTextContent('成績未能保存');
    expect(screen.getByTestId('new-best')).toHaveAttribute('data-saved', 'false');
    expect(screen.getByTestId('new-best')).toHaveTextContent('無法確認成績是否已保存');
  });

  it('saved new best shows the improvement', () => {
    renderGameUi(<GameResult />, done(), { previousBest: 1000 });
    expect(screen.getByTestId('new-best')).toHaveAttribute('data-saved', 'true');
    expect(screen.getByTestId('new-best')).toHaveTextContent('比前紀錄 1,000 高出 250 分');
  });

  it('below the best shows the remaining gap', () => {
    renderGameUi(<GameResult />, done(), { previousBest: 2000 });
    expect(screen.getByTestId('best-gap')).toHaveTextContent('還差 750 分就能突破');
  });

  it.each([
    ['saved', '已保存到本機紀錄'],
    ['duplicate', '此場成績先前已保存'],
    ['skipped-debug', 'Debug 場次 — 未寫入正式紀錄'],
  ] as const)('save status %s is labelled', (status, text) => {
    renderGameUi(<GameResult />, done({ save: { status } }));
    expect(screen.getByTestId('save-status')).toHaveTextContent(text);
  });

  it('"R" retries from the keyboard', () => {
    const { commands } = renderGameUi(<GameResult />, done());
    fireEvent.keyDown(window, { key: 'r' });
    expect(commands.start).toHaveBeenCalledTimes(1);
  });
});

describe('Interrupted view', () => {
  it.each([
    'user-exit',
    'visibility-hidden',
    'stage-resized',
    'orientation-change',
    'route-change',
    'renderer-error',
  ] as const)('%s: reason, "not recorded" note, retry and home', (reason) => {
    const { commands } = renderGameUi(<InterruptedView />, {
      phase: 'INTERRUPTED',
      interruption: reason,
      stats: stats({ score: 300 }),
    });
    expect(screen.getByTestId('interrupted')).toHaveAttribute('data-reason', reason);
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toMatch(/intr\./);
    expect(screen.getByTestId('interrupted')).toHaveTextContent('本局（300 分）未計入正式紀錄');
    fireEvent.click(screen.getByTestId('retry'));
    expect(commands.start).toHaveBeenCalled();
    expect(screen.getByTestId('home-link')).toHaveAttribute('href', '/');
  });
});

describe('English UI', () => {
  it('renders the same components in English', () => {
    renderGameUi(
      <GameResult />,
      { phase: 'GAME_OVER', result: gameResult(), answerLog: [], save: { status: 'saved' } },
      { locale: 'en' },
    );
    expect(screen.getByTestId('result-duration')).toHaveTextContent('1 min 23 s');
    expect(screen.getByTestId('save-status')).toHaveTextContent('Saved to local records');
    expect(screen.getByRole('button', { name: /Play again/ })).toBeInTheDocument();
  });
});
