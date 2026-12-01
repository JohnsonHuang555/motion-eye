// @vitest-environment node
/** Phase 2C — PracticeConfig validation, presets and the practice Mode Policy inside the ONE engine. */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../game-engine';
import { createRandom } from '../random';
import { ManualClock } from '../../testing/manual-clock';
import {
  applyClassicLevel,
  applyPreset,
  DEFAULT_PRACTICE_CONFIG,
  PRACTICE_LEVEL_PRESETS,
  PRACTICE_PRESETS,
  practiceAnswerTimeMs,
  validatePracticeConfig,
  type PracticeConfig,
} from '../practice';
import { CHOICE_ANSWER_MS, getDifficulty, INPUT_ANSWER_MS } from '../difficulty';
import { checkChoiceOptions } from '../question-generator';
import type { GameConfig, Question } from '../types';

const practice = (over: Partial<PracticeConfig> = {}) =>
  validatePracticeConfig({ ...DEFAULT_PRACTICE_CONFIG, ...over });

function setup(p: PracticeConfig, seed = 77) {
  const clock = new ManualClock();
  const config: GameConfig = {
    mode: 'practice',
    contentType: 'number',
    seed,
    startLevel: 1,
    startLives: 3,
    isDebug: false,
    practice: p,
  };
  const engine = new GameEngine({ sessionId: 'p1', config, clock, random: createRandom(seed) });
  return { engine, clock };
}

const q = (e: GameEngine): Question => {
  const p = e.phase;
  if (!('question' in p)) throw new Error(`no question in ${p.name}`);
  return p.question;
};

function countdown(e: GameEngine, c: ManualClock) {
  if (e.phase.name === 'IDLE') e.startCountdown();
  while (e.phase.name === 'COUNTDOWN') {
    c.advance(1000);
    e.tickCountdown();
  }
}

function toAnswering(e: GameEngine, c: ManualClock): Question {
  if (e.phase.name === 'IDLE' || e.phase.name === 'COUNTDOWN') countdown(e, c);
  else if (e.phase.name === 'FEEDBACK') e.advance(q(e).id);
  const question = q(e);
  expect(e.beginPlaying(question.id).ok).toBe(true);
  c.advance(1500);
  expect(e.openAnswer(question.id, 1600).ok).toBe(true);
  return question;
}

const wrong = (x: Question) =>
  x.answerMode === 'choice'
    ? x.options.find((o) => o !== x.content)!
    : (x.content[0] === '9' ? '0' : '9') + x.content.slice(1);

function answer(e: GameEngine, c: ManualClock, kind: 'correct' | 'wrong' | 'timeout', after = 400) {
  const x = toAnswering(e, c);
  if (kind === 'timeout') {
    c.advance(x.answerTimeMs);
    const r = e.timeout(x.id);
    expect(r.ok).toBe(true);
    return r.ok ? r.value : null;
  }
  c.advance(after);
  const r = e.submit({ questionId: x.id, value: kind === 'correct' ? x.content : wrong(x) });
  expect(r.ok).toBe(true);
  return r.ok ? r.value : null;
}

describe('PracticeConfig validation', () => {
  it('accepts a valid config unchanged', () => {
    const c = practice({ digits: 6, baseDurationMs: 620, direction: 'rtl', height: 'random' });
    expect(c).toMatchObject({ digits: 6, baseDurationMs: 620, direction: 'rtl', height: 'random' });
  });

  it.each([
    [null, DEFAULT_PRACTICE_CONFIG],
    ['x', DEFAULT_PRACTICE_CONFIG],
    [{ digits: 1 }, { digits: 2 }],
    [{ digits: 99 }, { digits: 8 }],
    [{ digits: 'eight' }, { digits: 3 }],
    [{ baseDurationMs: 0 }, { baseDurationMs: 480 }],
    [{ baseDurationMs: -5 }, { baseDurationMs: 480 }],
    [{ baseDurationMs: Infinity }, { baseDurationMs: 1530 }],
    [{ baseDurationMs: Number.NaN }, { baseDurationMs: 1530 }],
    [{ baseDurationMs: 99999 }, { baseDurationMs: 3000 }],
    [{ baseDurationMs: 1234 }, { baseDurationMs: 1230 }],
    [{ direction: 'up' }, { direction: 'ltr' }],
    [{ height: 'top' }, { height: 'center' }],
    [{ answerMode: 'voice' }, { answerMode: 'choice' }],
    [{ timer: 'never' }, { timer: 'standard' }],
    [{ timer: 'custom', customAnswerSeconds: 0 }, { customAnswerSeconds: 2 }],
    [{ timer: 'custom', customAnswerSeconds: 600 }, { customAnswerSeconds: 15 }],
    [{ roundLimit: 7 }, { roundLimit: 20 }],
    [{ roundLimit: null }, { roundLimit: null }],
    [{ sourceLevel: -1 }, { sourceLevel: null }],
  ])('illegal %j → safe value %j', (raw, expected) => {
    expect(validatePracticeConfig(raw)).toMatchObject(expected);
  });

  it('answer time: off = no deadline, standard = Classic 5 s / 8 s, custom = seconds', () => {
    expect(practiceAnswerTimeMs(practice({ timer: 'off' }))).toBe(Infinity);
    expect(practiceAnswerTimeMs(practice({ timer: 'standard', answerMode: 'choice' }))).toBe(
      CHOICE_ANSWER_MS,
    );
    expect(practiceAnswerTimeMs(practice({ timer: 'standard', answerMode: 'input' }))).toBe(
      INPUT_ANSWER_MS,
    );
    expect(practiceAnswerTimeMs(practice({ timer: 'custom', customAnswerSeconds: 3 }))).toBe(3000);
  });

  it('quick presets match the specification table', () => {
    expect(PRACTICE_PRESETS.map((p) => [p.id, p.digits, p.baseDurationMs, p.answerMode])).toEqual([
      ['beginner', 2, 2400, 'choice'],
      ['intermediate', 3, 1130, 'choice'],
      ['advanced', 4, 970, 'input'],
      ['expert', 6, 620, 'input'],
      ['extreme', 8, 480, 'input'],
    ]);
    expect(applyPreset(DEFAULT_PRACTICE_CONFIG, 'expert')).toMatchObject({
      digits: 6,
      baseDurationMs: 620,
      answerMode: 'input',
      sourceLevel: null,
    });
  });

  it('level presets read the Classic difficulty table (no second table)', () => {
    for (const lv of PRACTICE_LEVEL_PRESETS) {
      const s = getDifficulty(lv);
      expect(applyClassicLevel(DEFAULT_PRACTICE_CONFIG, lv)).toMatchObject({
        digits: s.digits,
        baseDurationMs: s.baseDurationMs,
        direction: s.direction,
        height: s.height,
        answerMode: s.answerMode,
        sourceLevel: lv,
      });
    }
  });
});

describe('Practice engine policy', () => {
  it('fixed difficulty: every question has the chosen digits, speed, direction, answer mode', () => {
    for (const [dir, expected] of [
      ['ltr', ['ltr']],
      ['rtl', ['rtl']],
      ['random', ['ltr', 'rtl']],
    ] as const) {
      for (const height of ['center', 'random'] as const) {
        const { engine, clock } = setup(
          practice({ digits: 5, baseDurationMs: 700, direction: dir, height, roundLimit: null }),
        );
        const seenDirs = new Set<string>();
        const ys = new Set<number>();
        for (let i = 0; i < 30; i++) {
          const x = toAnswering(engine, clock);
          expect(x.digits).toBe(5);
          expect(x.content).toMatch(/^[0-9]{5}$/);
          expect(x.motion.baseDurationMs).toBe(700);
          expect(x.answerMode).toBe('choice');
          seenDirs.add(x.motion.direction);
          ys.add(x.motion.yRatio);
          engine.submit({ questionId: x.id, value: i % 2 ? x.content : wrong(x) });
        }
        expect([...seenDirs].sort()).toEqual([...expected].sort());
        if (height === 'center') expect([...ys]).toEqual([0.5]);
        else expect(ys.size).toBeGreaterThan(5);
      }
    }
  });

  it('choice options keep the quality rules R1–R4 at 2–8 digits', () => {
    for (let digits = 2; digits <= 8; digits++) {
      const { engine, clock } = setup(practice({ digits, roundLimit: null }), digits * 13);
      for (let i = 0; i < 60; i++) {
        const x = toAnswering(engine, clock);
        if (x.answerMode !== 'choice') throw new Error('expected choice');
        expect(checkChoiceOptions(x.content, x.options)).toMatchObject({
          r1: true,
          r2: true,
          r3: true,
          r4: true,
        });
        engine.submit({ questionId: x.id, value: x.content });
      }
    }
  });

  it('input answers keep leading zeros and require all digits', () => {
    const { engine, clock } = setup(practice({ digits: 8, answerMode: 'input', roundLimit: null }));
    for (let i = 0; i < 40; i++) {
      const x = toAnswering(engine, clock);
      expect(engine.submit({ questionId: x.id, value: x.content.slice(1) })).toEqual({
        ok: false,
        reason: 'invalid-answer',
      });
      expect(engine.submit({ questionId: x.id, value: x.content }).ok).toBe(true);
    }
  });

  it('no lives lost, no level-up, no points; streak, accuracy and response time are tracked', () => {
    const { engine, clock } = setup(practice({ roundLimit: null }));
    answer(engine, clock, 'correct', 300);
    answer(engine, clock, 'correct', 500);
    answer(engine, clock, 'wrong', 700);
    answer(engine, clock, 'timeout');
    for (let i = 0; i < 5; i++) answer(engine, clock, 'wrong');
    const s = engine.statistics;
    expect(s).toMatchObject({
      lives: 3,
      level: 1,
      score: 0,
      correctCount: 2,
      wrongCount: 7,
      timeoutCount: 1,
      maxCombo: 2,
      combo: 0,
    });
    const log = engine.answerLog;
    expect(log.map((a) => a.pointsAwarded)).toEqual(Array(9).fill(0));
    expect(log.map((a) => a.responseMs)).toEqual([300, 500, 700, null, 400, 400, 400, 400, 400]);
    expect(engine.phase.name).toBe('FEEDBACK'); // never final
  });

  it('a round limit completes the session on the N-th settled answer', () => {
    const { engine, clock } = setup(practice({ roundLimit: 10 }));
    for (let i = 0; i < 9; i++)
      expect(answer(engine, clock, i % 3 ? 'wrong' : 'correct')?.final).toBe(false);
    const last = answer(engine, clock, 'correct');
    expect(last?.final).toBe(true);
    expect(engine.result).toMatchObject({ mode: 'practice', totalAnswered: 10, finalScore: 0 });
    expect(engine.completedBy).toBe('limit');
  });

  it('timer off: the answer window never closes; standard and custom windows apply', () => {
    const off = setup(practice({ timer: 'off' }));
    const x = toAnswering(off.engine, off.clock);
    off.clock.advance(10 * 60_000);
    expect(off.engine.timeout(x.id)).toEqual({ ok: false, reason: 'deadline-not-reached' });
    expect(off.engine.submit({ questionId: x.id, value: x.content }).ok).toBe(true);

    for (const [cfg, ms] of [
      [practice({ timer: 'standard' }), 5000],
      [practice({ timer: 'standard', answerMode: 'input' }), 8000],
      [practice({ timer: 'custom', customAnswerSeconds: 3 }), 3000],
    ] as const) {
      const t = setup(cfg);
      const y = toAnswering(t.engine, t.clock);
      expect(y.answerTimeMs).toBe(ms);
      t.clock.advance(ms - 1);
      expect(t.engine.timeout(y.id).ok).toBe(false);
      t.clock.advance(1);
      expect(t.engine.timeout(y.id)).toMatchObject({ ok: true, value: { outcome: 'timeout' } });
    }
  });
});

describe('Practice pause / resume / finish', () => {
  it('pausing voids the unsettled question; resume gives a NEW question and counts nothing', () => {
    for (const stage of ['READY', 'PLAYING', 'ANSWERING'] as const) {
      const { engine, clock } = setup(practice({ roundLimit: null }));
      answer(engine, clock, 'correct');
      engine.advance(q(engine).id);
      const voided = q(engine);
      if (stage !== 'READY') engine.beginPlaying(voided.id);
      if (stage === 'ANSWERING') engine.openAnswer(voided.id, 1000);
      const before = engine.statistics;
      expect(engine.pause('user').ok).toBe(true);
      expect(engine.phase.name).toBe('PAUSED');
      // Stale operations on the voided question are refused.
      expect(engine.submit({ questionId: voided.id, value: voided.content }).ok).toBe(false);
      expect(engine.timeout(voided.id).ok).toBe(false);
      expect(engine.beginPlaying(voided.id).ok).toBe(false);
      expect(engine.resume().ok).toBe(true);
      countdown(engine, clock);
      expect(q(engine).id).not.toBe(voided.id);
      expect(engine.statistics).toEqual(before); // no wrong, no time-out, no completed round
      expect(engine.answerLog).toHaveLength(1);
    }
  });

  it('a settled answer is never rolled back or counted twice by a pause', () => {
    const { engine, clock } = setup(practice({ roundLimit: null }));
    answer(engine, clock, 'wrong');
    expect(engine.phase.name).toBe('FEEDBACK');
    engine.pause('visibility-hidden');
    engine.resume();
    countdown(engine, clock);
    expect(engine.statistics).toMatchObject({ wrongCount: 1, totalAnswered: 1 });
    expect(engine.answerLog).toHaveLength(1);
  });

  it('paused time is excluded from the effective practice time', () => {
    const { engine, clock } = setup(practice({ roundLimit: null }));
    answer(engine, clock, 'correct'); // 3000 countdown + 1500 + 400
    engine.pause('user');
    clock.advance(60_000);
    expect(engine.pausedMs).toBe(60_000);
    engine.resume();
    const r = engine.finish();
    expect(r.ok && r.value.gameDurationMs).toBe(4900);
    expect(engine.completedBy).toBe('player');
  });

  it('finish works from any active phase (and while paused) and is idempotent', () => {
    const { engine, clock } = setup(practice({ roundLimit: null }));
    answer(engine, clock, 'correct');
    engine.pause('user');
    clock.advance(1000);
    const a = engine.finish();
    const b = engine.finish();
    expect(a.ok && b.ok && a.value).toBe(b.ok && b.value);
    expect(engine.phase.name).toBe('COMPLETED');
    expect(engine.result).toMatchObject({ correctCount: 1, totalAnswered: 1, accuracy: 1 });
  });

  it('finishing with zero answers gives a valid empty result (no NaN)', () => {
    const { engine, clock } = setup(practice());
    engine.startCountdown();
    clock.advance(500);
    const r = engine.finish();
    expect(r.ok && r.value).toMatchObject({ totalAnswered: 0, accuracy: 0, finalScore: 0 });
  });

  it('Classic can neither pause nor finish early', () => {
    const clock = new ManualClock();
    const e = new GameEngine({
      sessionId: 'c',
      config: {
        mode: 'classic',
        contentType: 'number',
        seed: 1,
        startLevel: 1,
        startLives: 3,
        isDebug: false,
      },
      clock,
      random: createRandom(1),
    });
    e.startCountdown();
    expect(e.pause('user').ok).toBe(false);
    expect(e.finish().ok).toBe(false);
    expect(e.policy.mode).toBe('classic');
  });
});

describe('Practice summary', () => {
  it('average response time uses submitted answers only; time-outs are excluded', async () => {
    const { buildPracticeSummary, validatePracticeSummary } = await import('../practice-summary');
    const { engine, clock } = setup(practice({ roundLimit: null }));
    answer(engine, clock, 'correct', 300);
    answer(engine, clock, 'wrong', 900);
    answer(engine, clock, 'timeout');
    const r = engine.finish();
    if (!r.ok) throw new Error('finish');
    const s = buildPracticeSummary({
      result: r.value,
      answers: engine.answerLog,
      config: practice(),
      pausedMs: engine.pausedMs,
      endedBy: 'player',
    });
    expect(s).toMatchObject({
      rounds: 3,
      correct: 1,
      wrong: 1,
      timeouts: 1,
      submitted: 2,
      averageResponseMs: 600,
      maxStreak: 1,
    });
    expect(s.accuracy).toBeCloseTo(1 / 3);
    expect(validatePracticeSummary(s)).toEqual(s);
    expect(JSON.stringify(s)).not.toMatch(/"expected"|"content":|"answers"/);
  });
});
