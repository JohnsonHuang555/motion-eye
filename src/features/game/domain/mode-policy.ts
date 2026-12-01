/**
 * Mode Policy (Phase 2C): the rule decisions that differ between game modes, asked for by the ONE
 * GameEngine. Classic = GBS v0.1 exactly as before; Practice = a fixed, player-chosen difficulty with no
 * lives, no level-up, no score, and pause / early finish allowed.
 */
import { getDifficulty, levelForCorrectCount } from './difficulty';
import { practiceAnswerTimeMs, type PracticeConfig } from './practice';
import type { AnswerMode, GameMode, HeightRule, PracticeDirectionRule } from './types';

/** What the engine needs to build the next question. */
export interface QuestionSpec {
  /** Classic level of the question (Practice: the source level, or 0 for a custom config). */
  readonly level: number;
  readonly digits: number;
  readonly baseDurationMs: number;
  readonly direction: PracticeDirectionRule;
  readonly height: HeightRule;
  readonly answerMode: AnswerMode;
  /** Answer window; `Infinity` = no deadline (Practice with the timer off). */
  readonly answerTimeMs: number;
}

export interface ModePolicy {
  readonly mode: GameMode;
  questionSpec(level: number): QuestionSpec;
  /** Level after `correctCount` correct answers. */
  levelAfter(startLevel: number, currentLevel: number, correctCount: number): number;
  readonly usesLives: boolean;
  readonly awardsPoints: boolean;
  /** Settled answers after which the session completes (`null` = no limit). */
  readonly roundLimit: number | null;
  readonly canPause: boolean;
  readonly canFinishEarly: boolean;
}

export const classicPolicy: ModePolicy = Object.freeze({
  mode: 'classic',
  questionSpec: (level: number) => getDifficulty(level),
  levelAfter: (startLevel: number, _current: number, correct: number) =>
    levelForCorrectCount(startLevel, correct),
  usesLives: true,
  awardsPoints: true,
  roundLimit: null,
  canPause: false,
  canFinishEarly: false,
});

export function practicePolicy(config: PracticeConfig): ModePolicy {
  const spec: QuestionSpec = Object.freeze({
    level: config.sourceLevel ?? 0,
    digits: config.digits,
    baseDurationMs: config.baseDurationMs,
    direction: config.direction,
    height: config.height,
    answerMode: config.answerMode,
    answerTimeMs: practiceAnswerTimeMs(config),
  });
  return Object.freeze({
    mode: 'practice',
    questionSpec: () => spec,
    levelAfter: (_start: number, current: number) => current, // fixed difficulty
    usesLives: false,
    awardsPoints: false,
    roundLimit: config.roundLimit,
    canPause: true,
    canFinishEarly: true,
  });
}
