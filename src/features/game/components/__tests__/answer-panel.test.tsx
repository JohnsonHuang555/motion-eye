import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { AnswerPanel } from '../answer-panel';
import { GameContext } from '../game-context';
import { createGameStore } from '../../stores/game-store';
import { EMPTY_SNAPSHOT } from '../../application/game-controller';
import type { GameSnapshot } from '../../application/game-controller';
import type { GameCommands } from '../../hooks/use-game-session';
import { useGameKeyboard } from '../../hooks/use-game-keyboard';
import type { Renderer } from '../../domain/types';

function setup(patch: Partial<GameSnapshot>) {
  const store = createGameStore();
  store.getState().setSnapshot({ ...EMPTY_SNAPSHOT, ...patch });
  const commands: GameCommands = {
    start: vi.fn(),
    submitChoice: vi.fn(),
    inputKey: vi.fn(),
    submitInput: vi.fn(),
    exit: vi.fn(),
    attachStage: vi.fn(() => ({ report: vi.fn(), detach: vi.fn() })),
    now: () => 0,
    debugSettle: vi.fn(),
    debugContent: () => null,
  };
  function Harness() {
    useGameKeyboard(store, commands);
    return <AnswerPanel />;
  }
  render(
    <GameContext.Provider value={{ store, commands, rendererRef: createRef<Renderer | null>() }}>
      <Harness />
    </GameContext.Provider>,
  );
  return { store, commands };
}

const choiceQ = {
  id: 'q1',
  index: 0,
  level: 1,
  answerMode: 'choice' as const,
  digits: 2,
  options: ['58', '85', '38', '56'],
  baseDurationMs: 2400,
  answerTimeMs: 5000,
};
const inputQ = {
  id: 'q2',
  index: 0,
  level: 8,
  answerMode: 'input' as const,
  digits: 4,
  options: null,
  baseDurationMs: 970,
  answerTimeMs: 8000,
};
const win = { openedAt: 0, deadline: 5000 };

describe('AnswerPanel', () => {
  it('shows no answer controls while the target is playing', () => {
    setup({ phase: 'PLAYING', question: choiceQ });
    expect(screen.queryByTestId('choice-panel')).toBeNull();
    expect(screen.getByTestId('answer-idle')).toHaveTextContent('完全離開畫面後才可作答');
  });

  it('choice: click and keys 1–4 submit the option', () => {
    const { commands } = setup({ phase: 'ANSWERING', question: choiceQ, answerWindow: win });
    fireEvent.click(document.querySelector('[data-option="85"]')!);
    expect(commands.submitChoice).toHaveBeenCalledWith('85');
    fireEvent.keyDown(window, { key: '4' });
    expect(commands.submitChoice).toHaveBeenLastCalledWith('56');
  });

  it('input: confirm is disabled until the answer is complete; Enter uses the same path', () => {
    const { store, commands } = setup({
      phase: 'ANSWERING',
      question: inputQ,
      answerWindow: win,
      input: '028',
      canSubmitInput: false,
    });
    expect(screen.getByTestId('confirm')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    expect(commands.inputKey).toHaveBeenCalledWith({ kind: 'digit', digit: '1' });
    fireEvent.click(screen.getByRole('button', { name: '刪除' }));
    expect(commands.inputKey).toHaveBeenLastCalledWith({ kind: 'backspace' });
    fireEvent.click(screen.getByRole('button', { name: '清除' }));
    expect(commands.inputKey).toHaveBeenLastCalledWith({ kind: 'clear' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(commands.submitInput).toHaveBeenCalledTimes(1); // the controller validates (and refuses) — same path as the button
    act(() =>
      store
        .getState()
        .setSnapshot({ ...store.getState().snapshot, input: '0281', canSubmitInput: true }),
    );
    expect(screen.getByTestId('confirm')).toBeEnabled();
    expect(screen.getByTestId('input-slots')).toHaveTextContent('0281');
    fireEvent.click(screen.getByTestId('confirm'));
    expect(commands.submitInput).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 'a' });
    expect(commands.inputKey).toHaveBeenCalledTimes(3);
  });

  it('number pad keys are at least 44×44 CSS px (h-12 / min-w-11)', () => {
    setup({ phase: 'ANSWERING', question: inputQ, answerWindow: win });
    for (const b of screen.getByRole('group', { name: '數字鍵盤' }).querySelectorAll('button')) {
      expect(b.className).toMatch(/\bh-12\b/);
      expect(b.className).toMatch(/\bmin-w-11\b/);
    }
  });
});
