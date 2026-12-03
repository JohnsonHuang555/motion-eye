/**
 * Phase 2D-1 local QA session export: rows come only from controller snapshot transitions; the CSV
 * never contains the shown number, the submitted answer, the options or key events, and is marked
 * local-unverified-qa. Nothing here touches storage.
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_SNAPSHOT, type GameSnapshot } from '@/features/game/application/game-controller';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { answer, choiceQuestion, inputQuestion, stats } from '@/testing/fixtures';
import { qaCsv, qaRowsFor, qaSessionFor, recordQa, type QaSession } from '../qa-session';

const env = { now: 1234.5, viewport: '1440x900', stage: '960x576' };
const snap = (o: Partial<GameSnapshot>): GameSnapshot => ({
  ...EMPTY_SNAPSHOT,
  sessionId: 'game-1',
  ...o,
});
const motion = {
  baseDurationMs: 2400,
  plannedTravelMs: 2900,
  actualTravelMs: 2904,
  frames: 174,
  meanFrameGapMs: 16.7,
  maxFrameGapMs: 33.4,
  longFrames: 0,
  durationErrorMs: 4,
  font: 'primary',
} as unknown as GameSnapshot['motion'];

describe('qaRowsFor', () => {
  it('one round row per newly settled question with timing and outcome', () => {
    const playing = snap({
      phase: 'ANSWERING',
      question: choiceQuestion(),
      motion,
      stats: stats(),
    });
    const fb = snap({
      phase: 'FEEDBACK',
      question: choiceQuestion(),
      motion,
      feedback: answer({ outcome: 'wrong', submitted: '85', responseMs: 900 }),
      stats: stats({ totalAnswered: 1 }),
    });
    const rows = qaRowsFor(playing, fb, env);
    expect(rows).toEqual([
      expect.objectContaining({
        kind: 'round',
        atMs: 1235,
        round: 1,
        level: 1,
        digits: 2,
        baseDurationMs: 2400,
        answerMode: 'choice',
        answerTimeMs: 5000,
        plannedTravelMs: 2900,
        actualTravelMs: 2700,
        outcome: 'wrong',
        responseMs: 900,
        frames: 174,
        longFrames: 0,
        viewport: '1440x900',
        stage: '960x576',
      }),
    ]);
    // the same feedback published again (e.g. a re-render) adds nothing
    expect(qaRowsFor(fb, { ...fb }, env)).toEqual([]);
  });

  it('untimed practice → empty answer time; pause, interrupt and end events', () => {
    const q = inputQuestion(6, { answerTimeMs: Number.POSITIVE_INFINITY });
    const fb = snap({
      phase: 'FEEDBACK',
      mode: 'practice',
      question: q,
      feedback: answer({ outcome: 'timeout', submitted: null, responseMs: null }),
      stats: stats({ totalAnswered: 3 }),
    });
    expect(qaRowsFor(snap({ phase: 'ANSWERING', question: q }), fb, env)[0]).toMatchObject({
      answerTimeMs: null,
      responseMs: null,
      digits: 6,
    });
    const paused = snap({
      phase: 'PAUSED',
      practice: { pauseReason: 'visibility-hidden' } as GameSnapshot['practice'],
    });
    expect(qaRowsFor(fb, paused, env)).toEqual([
      expect.objectContaining({ kind: 'pause', reason: 'visibility-hidden' }),
    ]);
    expect(
      qaRowsFor(fb, snap({ phase: 'INTERRUPTED', interruption: 'stage-resized' }), env),
    ).toEqual([expect.objectContaining({ kind: 'interrupt', reason: 'stage-resized' })]);
    expect(
      qaRowsFor(fb, snap({ phase: 'GAME_OVER', stats: stats({ totalAnswered: 9 }) }), env),
    ).toEqual([expect.objectContaining({ kind: 'end', round: 9 })]);
  });
});

describe('qaCsv', () => {
  const session: QaSession = {
    qaSessionId: 'qa-test',
    mode: 'practice',
    practiceConfig: { digits: 4, note: 'a,"b"' },
    startedAt: 0,
    rows: [],
  };

  it('metadata + header + rows; marked local-unverified-qa; never answers or shown numbers', () => {
    const fb = snap({
      phase: 'FEEDBACK',
      question: choiceQuestion({ options: ['58', '85', '53', '88'] }),
      motion,
      feedback: answer({ submitted: '58123', expected: '58123' }),
      stats: stats({ totalAnswered: 1 }),
    });
    const rows = qaRowsFor(snap({ phase: 'ANSWERING' }), fb, env);
    const csv = qaCsv({ ...session, rows }, 'phone', new Date('2026-12-03T00:00:00Z'));
    const lines = csv.trim().split('\n');
    expect(lines.filter((l) => l.startsWith('#'))).toEqual(
      expect.arrayContaining([
        '# qaSchemaVersion: 1',
        '# verification: local-unverified-qa',
        `# rulesetVersion: ${RULESET_VERSION}`,
        '# mode: practice',
        '# device: phone',
        '# logicalStage: 1000x600',
        '# settledRounds: 1',
      ]),
    );
    const header = lines.find((l) => !l.startsWith('#'))!;
    expect(header.split(',')).toContain('responseMs');
    expect(header).not.toMatch(/submitted|expected|content|option|key/i);
    expect(csv).not.toContain('58123');
    expect(csv).not.toContain('85');
  });

  it('escapes commas and quotes', () => {
    const csv = qaCsv(session, 'desktop');
    expect(csv).toContain('# practiceConfig: {"digits":4,"note":"a,\\"b\\""}');
  });
});

describe('in-memory registry', () => {
  it('debug sessions are never recorded; a new game session starts a new QA session', () => {
    const fb = (id: string, isDebug = false) =>
      snap({
        sessionId: id,
        isDebug,
        phase: 'FEEDBACK',
        question: choiceQuestion(),
        feedback: answer({ questionId: `${id}:q1` }),
        stats: stats({ totalAnswered: 1 }),
      });
    recordQa(snap({ sessionId: 'dbg', isDebug: true }), fb('dbg', true), env, 10);
    expect(qaSessionFor('dbg')).toBeNull();
    recordQa(snap({ sessionId: 'g1', phase: 'ANSWERING' }), fb('g1'), env, 10);
    expect(qaSessionFor('g1')?.rows).toHaveLength(1);
    recordQa(snap({ sessionId: 'g2', phase: 'ANSWERING' }), fb('g2'), env, 20);
    expect(qaSessionFor('g1')).toBeNull();
    expect(qaSessionFor('g2')?.rows).toHaveLength(1);
  });
});
