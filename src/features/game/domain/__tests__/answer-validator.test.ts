// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { applyInputKey, inputKeyFromKeyboard, validateAnswer } from '../answer-validator';
import type { InputQuestion, ChoiceQuestion } from '../types';

const base = {
  id: 'q',
  index: 0,
  level: 8,
  contentType: 'number' as const,
  digits: 4,
  motion: {
    kind: 'horizontal' as const,
    direction: 'ltr' as const,
    baseDurationMs: 970,
    yRatio: 0.5,
  },
  answerTimeMs: 8000,
};
const input: InputQuestion = { ...base, content: '0281', answerMode: 'input' };
const choice: ChoiceQuestion = {
  ...base,
  level: 1,
  digits: 2,
  content: '58',
  answerMode: 'choice',
  options: ['58', '85', '38', '56'],
};

describe('answer validator', () => {
  it('input: exact length, ASCII digits only', () => {
    expect(validateAnswer(input, '0281')).toEqual({ valid: true });
    expect(validateAnswer(input, '281')).toEqual({ valid: false, reason: 'wrong-length' });
    expect(validateAnswer(input, '02811')).toEqual({ valid: false, reason: 'wrong-length' });
    expect(validateAnswer(input, '02a1')).toEqual({ valid: false, reason: 'not-digits' });
    expect(validateAnswer(input, '０２８１')).toEqual({ valid: false, reason: 'not-digits' });
  });
  it('choice: must be one of the options', () => {
    expect(validateAnswer(choice, '85')).toEqual({ valid: true });
    expect(validateAnswer(choice, '99')).toEqual({ valid: false, reason: 'not-an-option' });
  });
  it('input buffer: digits only, max length, backspace, clear', () => {
    let v = '';
    for (const k of ['0', 'a', '2', '8', '1', '9']) {
      const key = inputKeyFromKeyboard(k);
      if (key) v = applyInputKey(v, key, 4);
    }
    expect(v).toBe('0281');
    v = applyInputKey(v, { kind: 'backspace' }, 4);
    expect(v).toBe('028');
    v = applyInputKey(v, { kind: 'clear' }, 4);
    expect(v).toBe('');
    expect(applyInputKey('', { kind: 'backspace' }, 4)).toBe('');
    expect(applyInputKey('1', { kind: 'digit', digit: '12' }, 4)).toBe('1');
    expect(inputKeyFromKeyboard('Enter')).toBeNull();
  });
});
