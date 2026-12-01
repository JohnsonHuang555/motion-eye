/**
 * P1-01 (Phase 2B review): keyboard event policy. Real components + real DOM focus + user-event, so
 * native button activation (Enter / Space → click) is exercised exactly as in a browser.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { renderGameUi } from '@/testing/render';
import { choiceQuestion, inputQuestion } from '@/testing/fixtures';
import { AnswerArea } from '../../components/answer-area';
import { ExitDialog } from '../../components/exit-dialog';
import { useGame } from '../../components/game-context';
import { GameHud } from '../../components/game-hud';
import { useGameKeyboard } from '../use-game-keyboard';

/** Minimal play screen: HUD (exit) + answer area + exit dialog + the keyboard hook. */
function PlayHarness({ onExit }: { onExit?: () => void }) {
  const { store, commands } = useGame();
  const [open, setOpen] = useState(false);
  useGameKeyboard(store, commands, () => open);
  return (
    <>
      <GameHud
        onExit={() => {
          onExit?.();
          setOpen(true);
        }}
      />
      <AnswerArea />
      <ExitDialog open={open} onStay={() => setOpen(false)} onQuit={() => setOpen(false)} />
    </>
  );
}

const answeringInput = (input = '', complete = false) => ({
  phase: 'ANSWERING' as const,
  answerWindow: { openedAt: 0, deadline: 8000 },
  question: inputQuestion(3, { level: 7 }),
  input,
  canSubmitInput: complete,
});
const answeringChoice = {
  phase: 'ANSWERING' as const,
  answerWindow: { openedAt: 0, deadline: 5000 },
  question: choiceQuestion(),
};

const key = (init: KeyboardEventInit & { target?: Element }) => {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  (init.target ?? document.body).dispatchEvent(e);
  return e;
};

describe('keyboard policy — typed answers', () => {
  it('Enter (focus outside interactive elements) submits a complete answer', async () => {
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    (document.activeElement as HTMLElement | null)?.blur();
    const e = key({ key: 'Enter' });
    expect(commands.submitInput).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('Enter with an incomplete answer does nothing (and is not swallowed)', () => {
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('02', false));
    const e = key({ key: 'Enter' });
    expect(commands.submitInput).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('Enter on the exit button opens the exit dialog (native activation kept)', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    screen.getByTestId('exit').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('exit-dialog')).toBeInTheDocument();
    expect(commands.submitInput).not.toHaveBeenCalled();
  });

  it('Enter on Clear clears — it is not read as "submit"', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    // Both the action-row Clear and the keypad Clear key.
    for (const clear of screen.getAllByRole('button', { name: '清除' })) {
      clear.focus();
      await user.keyboard('{Enter}');
    }
    expect(commands.inputKey.mock.calls).toEqual([[{ kind: 'clear' }], [{ kind: 'clear' }]]);
    expect(commands.submitInput).not.toHaveBeenCalled();
  });

  it('Enter and Space on a keypad key press that key', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('0', false));
    screen.getByRole('button', { name: '5' }).focus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(commands.inputKey).toHaveBeenNthCalledWith(1, { kind: 'digit', digit: '5' });
    expect(commands.inputKey).toHaveBeenNthCalledWith(2, { kind: 'digit', digit: '5' });
    expect(commands.submitInput).not.toHaveBeenCalled();
  });

  it('Enter on the confirm button submits exactly once', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    screen.getByTestId('confirm').focus();
    await user.keyboard('{Enter}');
    expect(commands.submitInput).toHaveBeenCalledTimes(1);
  });

  it('after tapping the keypad, the physical keyboard keeps working', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('', false));
    await user.click(screen.getByRole('button', { name: '1' })); // focus stays on the keypad
    await user.keyboard('2{Backspace}{Delete}');
    expect(commands.inputKey.mock.calls.map((c) => c[0])).toEqual([
      { kind: 'digit', digit: '1' },
      { kind: 'digit', digit: '2' },
      { kind: 'backspace' },
      { kind: 'clear' },
    ]);
  });

  it('Tab / Shift+Tab move focus normally (never intercepted)', async () => {
    const user = userEvent.setup();
    renderGameUi(<PlayHarness />, answeringInput('0', false));
    screen.getByTestId('exit').focus();
    await user.tab();
    expect(document.activeElement).not.toBe(screen.getByTestId('exit'));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByTestId('exit'));
    expect(key({ key: 'Tab' }).defaultPrevented).toBe(false);
  });

  it('a held Enter (repeat) never submits — no auto-submit of the next question', () => {
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    key({ key: 'Enter', repeat: true });
    expect(commands.submitInput).not.toHaveBeenCalled();
  });

  it('IME composition and already-handled events are left alone', () => {
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    expect(key({ key: 'Enter', isComposing: true }).defaultPrevented).toBe(false);
    expect(key({ key: '5', keyCode: 229 }).defaultPrevented).toBe(false);
    const handled = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    handled.preventDefault();
    document.body.dispatchEvent(handled);
    expect(commands.submitInput).not.toHaveBeenCalled();
    expect(commands.inputKey).not.toHaveBeenCalled();
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)(
    '%s combinations are never intercepted',
    (mod) => {
      const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
      expect(key({ key: 'Enter', [mod]: true }).defaultPrevented).toBe(false);
      expect(key({ key: '5', [mod]: true }).defaultPrevented).toBe(false);
      expect(commands.submitInput).not.toHaveBeenCalled();
      expect(commands.inputKey).not.toHaveBeenCalled();
    },
  );

  it('keys typed into an editable field are not captured', () => {
    const { commands } = renderGameUi(
      <>
        <PlayHarness />
        <input aria-label="other" />
        <div contentEditable aria-label="note" suppressContentEditableWarning />
      </>,
      answeringInput('02', false),
    );
    const input = screen.getByRole('textbox', { name: 'other' });
    expect(key({ key: '5', target: input }).defaultPrevented).toBe(false);
    expect(key({ key: '5', target: screen.getByLabelText('note') }).defaultPrevented).toBe(false);
    expect(commands.inputKey).not.toHaveBeenCalled();
  });
});

describe('keyboard policy — choice & modal', () => {
  it('1–4 pick an option, also while focus is on an option button', () => {
    const { commands } = renderGameUi(<PlayHarness />, answeringChoice);
    key({ key: '2' });
    screen.getByRole('button', { name: '58，5 8，選項 1' }).focus();
    key({ key: '4', target: document.activeElement! });
    expect(commands.submitChoice.mock.calls).toEqual([['85'], ['88']]);
  });

  it('while the exit dialog is open, game shortcuts are disabled (Esc closes it)', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringChoice);
    await user.click(screen.getByTestId('exit'));
    expect(screen.getByTestId('exit-dialog')).toBeInTheDocument();
    const e = key({ key: '1' });
    expect(e.defaultPrevented).toBe(false);
    expect(commands.submitChoice).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('exit-dialog')).toBeNull();
    act(() => void key({ key: '1' }));
    expect(commands.submitChoice).toHaveBeenCalledWith('58');
  });

  it('the dialog does not pause anything: no command is issued while it is open', async () => {
    const user = userEvent.setup();
    const { commands } = renderGameUi(<PlayHarness />, answeringInput('028', true));
    await user.click(screen.getByTestId('exit'));
    // The hook never calls anything that could stop the clock; the engine deadline keeps running
    // (covered end-to-end by "exit dialog never pauses the run").
    for (const c of Object.values(commands))
      if (c !== commands.now && c !== commands.attachStage) expect(c).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(commands.submitInput).not.toHaveBeenCalled();
  });
});
