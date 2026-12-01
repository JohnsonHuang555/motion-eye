/**
 * Practice session summary (Phase 2C) — the only thing practice ever stores. Pure.
 * It holds aggregate numbers and the config, never per-question answers or contents.
 */
import { validatePracticeConfig, type PracticeConfig } from './practice';
import type { AnswerResult, GameResult } from './types';

export const PRACTICE_SUMMARY_VERSION = 1;

export interface PracticeSummary {
  readonly version: typeof PRACTICE_SUMMARY_VERSION;
  readonly id: string;
  readonly startedAt: number;
  readonly completedAt: number;
  readonly config: PracticeConfig;
  /** Settled rounds (voided / paused questions never count). */
  readonly rounds: number;
  readonly correct: number;
  /** Wrong submissions, time-outs excluded. */
  readonly wrong: number;
  readonly timeouts: number;
  /** correct / rounds; 0 when there are no rounds (never NaN). */
  readonly accuracy: number;
  readonly maxStreak: number;
  /**
   * Mean response time over answers the player SUBMITTED (correct + wrong), from the moment the answer
   * window opened. Time-outs are not submissions and are excluded. `null` when nothing was submitted.
   */
  readonly averageResponseMs: number | null;
  readonly submitted: number;
  /** Active practice time: start → end minus paused intervals. */
  readonly effectiveMs: number;
  readonly pausedMs: number;
  readonly endedBy: 'limit' | 'player';
}

export function buildPracticeSummary(input: {
  readonly result: GameResult;
  readonly answers: readonly AnswerResult[];
  readonly config: PracticeConfig;
  readonly pausedMs: number;
  readonly endedBy: 'limit' | 'player';
}): PracticeSummary {
  const { result, answers } = input;
  const submitted = answers.filter((a) => a.outcome !== 'timeout' && a.responseMs !== null);
  const sum = submitted.reduce((n, a) => n + (a.responseMs ?? 0), 0);
  return Object.freeze({
    version: PRACTICE_SUMMARY_VERSION,
    id: result.sessionId,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
    config: input.config,
    rounds: result.totalAnswered,
    correct: result.correctCount,
    wrong: result.wrongCount - result.timeoutCount,
    timeouts: result.timeoutCount,
    accuracy: result.totalAnswered === 0 ? 0 : result.correctCount / result.totalAnswered,
    maxStreak: result.maxCombo,
    averageResponseMs: submitted.length === 0 ? null : sum / submitted.length,
    submitted: submitted.length,
    effectiveMs: result.gameDurationMs,
    pausedMs: Math.max(0, input.pausedMs),
    endedBy: input.endedBy,
  });
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const nonNegInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const nonNegFinite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Structural + consistency validation of a stored summary. */
export function validatePracticeSummary(v: unknown): PracticeSummary | null {
  if (!isObject(v) || v.version !== PRACTICE_SUMMARY_VERSION) return null;
  if (typeof v.id !== 'string' || v.id.length === 0 || v.id.length > 128) return null;
  for (const k of ['rounds', 'correct', 'wrong', 'timeouts', 'maxStreak', 'submitted'] as const)
    if (!nonNegInt(v[k])) return null;
  for (const k of ['startedAt', 'completedAt', 'effectiveMs', 'pausedMs'] as const)
    if (!nonNegFinite(v[k])) return null;
  const s = v as unknown as PracticeSummary;
  if (s.correct + s.wrong + s.timeouts !== s.rounds) return null;
  if (s.submitted !== s.correct + s.wrong) return null;
  if (s.maxStreak > s.correct || s.completedAt < s.startedAt) return null;
  if (!(typeof s.accuracy === 'number' && s.accuracy >= 0 && s.accuracy <= 1)) return null;
  if (Math.abs(s.accuracy - (s.rounds === 0 ? 0 : s.correct / s.rounds)) > 1e-6) return null;
  if (s.averageResponseMs !== null && !nonNegFinite(s.averageResponseMs)) return null;
  if (s.endedBy !== 'limit' && s.endedBy !== 'player') return null;
  return { ...s, config: validatePracticeConfig(s.config) };
}
