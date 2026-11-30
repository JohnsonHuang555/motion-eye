// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../game-engine';
import { createRandom } from '../random';
import { ManualClock } from '../../testing/manual-clock';
import type { GameConfig, Question } from '../types';
import { CHOICE_ANSWER_MS, INPUT_ANSWER_MS } from '../difficulty';

const config = (over: Partial<GameConfig> = {}): GameConfig => ({
  mode: 'classic',
  contentType: 'number',
  seed: 1234,
  startLevel: 1,
  startLives: 3,
  isDebug: false,
  ...over,
});

function setup(over: Partial<GameConfig> = {}, sessionId = 's1') {
  const clock = new ManualClock();
  const c = config(over);
  const engine = new GameEngine({ sessionId, config: c, clock, random: createRandom(c.seed) });
  return { engine, clock };
}

function current(engine: GameEngine): Question {
  const p = engine.phase;
  if (!('question' in p)) throw new Error(`no question in phase ${p.name}`);
  return p.question;
}

/** Drives the engine to ANSWERING for the next question. */
function toAnswering(engine: GameEngine, clock: ManualClock): Question {
  if (engine.phase.name === 'IDLE') {
    engine.startCountdown();
    for (let i = 0; i < 3; i++) {
      clock.advance(1000);
      engine.tickCountdown();
    }
  } else if (engine.phase.name === 'FEEDBACK') {
    clock.advance(800);
    expect(engine.advance(current(engine).id).ok).toBe(true);
  }
  const q = current(engine);
  expect(engine.beginPlaying(q.id).ok).toBe(true);
  clock.advance(2000);
  expect(engine.openAnswer(q.id, 2100).ok).toBe(true);
  return q;
}

const wrongValue = (q: Question): string =>
  q.answerMode === 'choice'
    ? q.options.find((o) => o !== q.content)!
    : (q.content[0] === '9' ? '0' : '9') + q.content.slice(1);

function answer(engine: GameEngine, clock: ManualClock, correct: boolean) {
  const q = toAnswering(engine, clock);
  clock.advance(300);
  const r = engine.submit({ questionId: q.id, value: correct ? q.content : wrongValue(q) });
  expect(r.ok).toBe(true);
  return { q, r: r.ok ? r.value : null };
}

describe('GameEngine — classic rules', () => {
  it('starts with Lv.1, 3 lives, 0 score, 0 combo', () => {
    const { engine } = setup();
    expect(engine.phase.name).toBe('IDLE');
    expect(engine.statistics).toMatchObject({ level: 1, lives: 3, score: 0, combo: 0 });
  });

  it('countdown 3 → 2 → 1 → READY with a question', () => {
    const { engine } = setup();
    expect(engine.startCountdown()).toEqual({ ok: true, value: 3 });
    expect(engine.tickCountdown().ok && engine.phase).toEqual({ name: 'COUNTDOWN', remaining: 2 });
    engine.tickCountdown();
    engine.tickCountdown();
    expect(engine.phase.name).toBe('READY');
    expect(current(engine).id).toBe('s1:q1');
  });

  it('levels up every two cumulative correct answers; wrong answers never lower the level', () => {
    const { engine, clock } = setup();
    const levels: number[] = [];
    for (let i = 0; i < 4; i++) {
      answer(engine, clock, true);
      levels.push(engine.statistics.level);
    }
    answer(engine, clock, false);
    levels.push(engine.statistics.level);
    answer(engine, clock, true);
    levels.push(engine.statistics.level);
    expect(levels).toEqual([1, 2, 2, 3, 3, 3]);
  });

  it('twelve correct answers in a row reach Lv.7 and switch to input with a notice', () => {
    const { engine, clock } = setup();
    for (let i = 0; i < 12; i++) {
      const { q } = answer(engine, clock, true);
      expect(q.answerMode).toBe('choice');
    }
    expect(engine.statistics.level).toBe(7);
    clock.advance(800);
    engine.advance(current(engine).id);
    const p = engine.phase;
    expect(p.name === 'READY' && p.modeSwitchNotice).toBe(true);
    const q = current(engine);
    expect(q.answerMode).toBe('input');
    expect(q.answerTimeMs).toBe(INPUT_ANSWER_MS);
  });

  it('scores with the level of the answered question before levelling up', () => {
    const { engine, clock } = setup();
    answer(engine, clock, true); // Lv1 combo1 → 100
    const { r } = answer(engine, clock, true); // Lv1 combo2 → 105, then level → 2
    expect(r).toMatchObject({ pointsAwarded: 105, levelBefore: 1, levelAfter: 2, leveledUp: true });
    const third = answer(engine, clock, true).r; // Lv2 combo3 → round(200 × 1.10) = 220
    expect(third?.pointsAwarded).toBe(220);
    expect(engine.statistics.score).toBe(425);
  });

  it('wrong answer: no points removed, combo reset, wrong+1, life −1', () => {
    const { engine, clock } = setup();
    answer(engine, clock, true);
    answer(engine, clock, true);
    const before = engine.statistics.score;
    answer(engine, clock, false);
    expect(engine.statistics).toMatchObject({
      score: before,
      combo: 0,
      wrongCount: 1,
      lives: 2,
      totalAnswered: 3,
    });
  });

  it('three wrong answers complete the game and lock an immutable result', () => {
    const { engine, clock } = setup();
    answer(engine, clock, true);
    answer(engine, clock, false);
    answer(engine, clock, false);
    const { r } = answer(engine, clock, false);
    expect(r?.final).toBe(true);
    const result = engine.result!;
    expect(result).toMatchObject({
      finalScore: 100,
      correctCount: 1,
      wrongCount: 3,
      timeoutCount: 0,
      totalAnswered: 4,
      accuracy: 0.25,
      highestPassedLevel: 1,
      maxCombo: 1,
      isDebug: false,
      rulesetVersion: 'gbs-0.1',
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(engine.advance(current(engine).id).ok).toBe(true);
    expect(engine.phase.name).toBe('COMPLETED');
    expect(engine.interrupt('visibility-hidden')).toEqual({ ok: false, reason: 'completed' });
    expect(engine.markPresented().ok).toBe(true);
    expect(engine.phase.name).toBe('GAME_OVER');
    expect(engine.result).toBe(result);
  });

  it('time-outs are wrong answers counted once (not double counted in totals)', () => {
    const { engine, clock } = setup();
    const q = toAnswering(engine, clock);
    clock.advance(CHOICE_ANSWER_MS);
    const r = engine.timeout(q.id);
    expect(r.ok && r.value.outcome).toBe('timeout');
    expect(engine.statistics).toMatchObject({
      wrongCount: 1,
      timeoutCount: 1,
      totalAnswered: 1,
      lives: 2,
    });
  });
});

describe('GameEngine — phase guards & single settlement', () => {
  it('answers are rejected while PLAYING (target still on screen)', () => {
    const { engine, clock } = setup();
    engine.startCountdown();
    for (let i = 0; i < 3; i++) engine.tickCountdown();
    const q = current(engine);
    engine.beginPlaying(q.id);
    clock.advance(100);
    expect(engine.submit({ questionId: q.id, value: q.content })).toEqual({
      ok: false,
      reason: 'invalid-phase',
    });
    expect(engine.statistics.totalAnswered).toBe(0);
  });

  it('a question settles only once (repeat submit / timeout after submit)', () => {
    const { engine, clock } = setup();
    const q = toAnswering(engine, clock);
    expect(engine.submit({ questionId: q.id, value: q.content }).ok).toBe(true);
    expect(engine.submit({ questionId: q.id, value: q.content })).toEqual({
      ok: false,
      reason: 'already-settled',
    });
    clock.advance(CHOICE_ANSWER_MS);
    expect(engine.timeout(q.id)).toEqual({ ok: false, reason: 'already-settled' });
    expect(engine.statistics).toMatchObject({ correctCount: 1, totalAnswered: 1, score: 100 });
    expect(engine.answerLog).toHaveLength(1);
  });

  it('incomplete or non-digit input cannot be submitted', () => {
    const { engine, clock } = setup({ startLevel: 7 });
    const q = toAnswering(engine, clock);
    expect(q.answerMode).toBe('input');
    for (const bad of [
      q.content.slice(1),
      q.content + '1',
      'ab' + q.content.slice(2),
      '',
      ' '.repeat(q.digits),
      '١٢٣',
    ])
      expect(engine.submit({ questionId: q.id, value: bad })).toEqual({
        ok: false,
        reason: 'invalid-answer',
      });
    expect(engine.phase.name).toBe('ANSWERING');
  });

  it('leading-zero answers are judged as strings', () => {
    const { engine, clock } = setup({ startLevel: 8, isDebug: true, forcedContents: ['0281'] });
    const q = toAnswering(engine, clock);
    expect(q.content).toBe('0281');
    expect(engine.submit({ questionId: q.id, value: '281' })).toEqual({
      ok: false,
      reason: 'invalid-answer',
    });
    const r = engine.submit({ questionId: q.id, value: '0281' });
    expect(r.ok && r.value.outcome).toBe('correct');
  });

  it('deadline boundaries: before → accepted; exactly at → time-out; after → time-out', () => {
    const cases: [number, string][] = [
      [CHOICE_ANSWER_MS - 1, 'correct'],
      [CHOICE_ANSWER_MS, 'timeout'],
      [CHOICE_ANSWER_MS + 25, 'timeout'],
    ];
    for (const [delay, expected] of cases) {
      const { engine, clock } = setup();
      const q = toAnswering(engine, clock);
      clock.advance(delay);
      const r = engine.submit({ questionId: q.id, value: q.content });
      expect(r.ok && r.value.outcome, `delay ${delay}`).toBe(expected);
    }
  });

  it('a timer firing early never costs a life early', () => {
    const { engine, clock } = setup();
    const q = toAnswering(engine, clock);
    clock.advance(CHOICE_ANSWER_MS - 3);
    expect(engine.timeout(q.id)).toEqual({ ok: false, reason: 'deadline-not-reached' });
    expect(engine.statistics.lives).toBe(3);
    clock.advance(3);
    expect(engine.timeout(q.id).ok).toBe(true);
    expect(engine.statistics.lives).toBe(2);
  });

  it('timeout vs submit race: whichever lands first wins, the other is rejected, one life at most', () => {
    // A: timer first
    {
      const { engine, clock } = setup();
      const q = toAnswering(engine, clock);
      clock.advance(CHOICE_ANSWER_MS);
      expect(engine.timeout(q.id).ok).toBe(true);
      expect(engine.submit({ questionId: q.id, value: q.content }).ok).toBe(false);
      expect(engine.statistics).toMatchObject({ lives: 2, totalAnswered: 1, score: 0 });
    }
    // B: submission arrives after the deadline but before the timer ran → still a time-out, once
    {
      const { engine, clock } = setup();
      const q = toAnswering(engine, clock);
      clock.jump(CHOICE_ANSWER_MS + 10);
      const r = engine.submit({ questionId: q.id, value: q.content });
      expect(r.ok && r.value.outcome).toBe('timeout');
      expect(engine.timeout(q.id).ok).toBe(false);
      expect(engine.statistics).toMatchObject({
        lives: 2,
        totalAnswered: 1,
        score: 0,
        timeoutCount: 1,
      });
    }
  });

  it('stale question ids are rejected', () => {
    const { engine, clock } = setup();
    const q1 = toAnswering(engine, clock);
    engine.submit({ questionId: q1.id, value: q1.content });
    const q2 = toAnswering(engine, clock);
    expect(q2.id).not.toBe(q1.id);
    expect(engine.submit({ questionId: q1.id, value: q1.content })).toEqual({
      ok: false,
      reason: 'stale-question',
    });
  });

  it('after COMPLETED no further operation can change the score', () => {
    const { engine, clock } = setup({ startLives: 1 });
    const { q } = answer(engine, clock, false);
    const score = engine.statistics.score;
    expect(engine.submit({ questionId: q.id, value: q.content }).ok).toBe(false);
    expect(engine.timeout(q.id).ok).toBe(false);
    engine.advance(q.id);
    expect(engine.startCountdown()).toEqual({ ok: false, reason: 'completed' });
    expect(engine.statistics.score).toBe(score);
  });

  it('INTERRUPTED is terminal and produces no result', () => {
    const { engine, clock } = setup();
    const q = toAnswering(engine, clock);
    expect(engine.interrupt('visibility-hidden').ok).toBe(true);
    expect(engine.submit({ questionId: q.id, value: q.content })).toEqual({
      ok: false,
      reason: 'interrupted',
    });
    expect(engine.result).toBeNull();
  });

  it('same seed + same actions → identical question sequence; question ids are unique', () => {
    const run = (sessionId: string) => {
      const { engine, clock } = setup({ seed: 99 }, sessionId);
      const out: string[] = [];
      for (let i = 0; i < 20; i++) {
        const { q } = answer(engine, clock, true);
        out.push(
          `${q.content}|${q.motion.direction}|${q.motion.yRatio}|${q.answerMode === 'choice' ? q.options.join(',') : ''}`,
        );
      }
      return { out, ids: engine.answerLog.map((a) => a.questionId) };
    };
    const a = run('A'),
      b = run('B');
    expect(a.out).toEqual(b.out);
    expect(new Set(a.ids).size).toBe(20);
    const c = (() => {
      const { engine, clock } = setup({ seed: 100 });
      return Array.from({ length: 20 }, () => answer(engine, clock, true).q.content);
    })();
    expect(c).not.toEqual(a.out.map((s) => s.split('|')[0]));
  });

  it('debug-only forced timeout is refused for non-debug sessions', () => {
    const { engine, clock } = setup();
    const q = toAnswering(engine, clock);
    expect(engine.debugForceTimeout(q.id).ok).toBe(false);
  });

  it('fastest successful base duration and its actual travel are recorded separately', () => {
    const { engine, clock } = setup({ startLevel: 8 });
    const q = toAnswering(engine, clock);
    engine.submit({ questionId: q.id, value: q.content });
    expect(engine.statistics.fastestSuccessfulBaseDurationMs).toBe(970);
    expect(engine.statistics.fastestSuccessfulActualTravelMs).toBe(2100);
  });
});
