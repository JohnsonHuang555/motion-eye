/**
 * Practice mode configuration (Phase 2C) — pure, validated at runtime.
 *
 * Practice uses a FIXED difficulty chosen by the player. It never changes Classic rules: Classic
 * numbers are only read (level presets come straight from `getDifficulty`). Every value is clamped to
 * a safe range; anything unusable falls back to the default, so a config can never cause an infinite
 * wait, an invalid speed or a renderer error.
 */
import {
  CHOICE_ANSWER_MS,
  getDifficulty,
  INPUT_ANSWER_MS,
  MAX_DIGITS,
  MIN_BASE_DURATION_MS,
  MIN_DIGITS,
} from './difficulty';
import type { AnswerMode } from './types';

export const PRACTICE_CONFIG_VERSION = 1;
/** Practice speed range (base crossing time). The fast end equals the Classic minimum. */
export const PRACTICE_MIN_BASE_MS = MIN_BASE_DURATION_MS; // 480
export const PRACTICE_MAX_BASE_MS = 3000;
export const PRACTICE_BASE_STEP_MS = 10;
export const PRACTICE_MIN_CUSTOM_SECONDS = 2;
export const PRACTICE_MAX_CUSTOM_SECONDS = 15;
export const PRACTICE_ROUND_LIMITS = [10, 20, 50, null] as const;
/** Classic levels offered as "practise this level" presets. */
export const PRACTICE_LEVEL_PRESETS = [6, 7, 10, 15, 21] as const;

export type PracticeDirection = 'ltr' | 'rtl' | 'random';
export type PracticeHeight = 'center' | 'random';
export type PracticeTimer = 'off' | 'standard' | 'custom';
export type PracticeRoundLimit = (typeof PRACTICE_ROUND_LIMITS)[number];

export interface PracticeConfig {
  readonly version: typeof PRACTICE_CONFIG_VERSION;
  readonly contentType: 'number';
  readonly baseDurationMs: number;
  readonly digits: number;
  readonly direction: PracticeDirection;
  readonly height: PracticeHeight;
  readonly answerMode: AnswerMode;
  readonly timer: PracticeTimer;
  /** Used only when `timer === 'custom'`. */
  readonly customAnswerSeconds: number;
  /** `null` = unlimited (the player ends the session). */
  readonly roundLimit: PracticeRoundLimit;
  /** Set when the config was loaded from a Classic level (display only; never a rule). */
  readonly sourceLevel: number | null;
}

export const DEFAULT_PRACTICE_CONFIG: PracticeConfig = Object.freeze({
  version: PRACTICE_CONFIG_VERSION,
  contentType: 'number',
  baseDurationMs: 1530,
  digits: 3,
  direction: 'ltr',
  height: 'center',
  answerMode: 'choice',
  timer: 'standard',
  customAnswerSeconds: 8,
  roundLimit: 20,
  sourceLevel: null,
});

export type PracticePresetId = 'beginner' | 'intermediate' | 'advanced' | 'expert' | 'extreme';

/** Quick presets (practice only — not Classic levels). */
export const PRACTICE_PRESETS: readonly {
  readonly id: PracticePresetId;
  readonly digits: number;
  readonly baseDurationMs: number;
  readonly answerMode: AnswerMode;
}[] = [
  { id: 'beginner', digits: 2, baseDurationMs: 2400, answerMode: 'choice' },
  { id: 'intermediate', digits: 3, baseDurationMs: 1130, answerMode: 'choice' },
  { id: 'advanced', digits: 4, baseDurationMs: 970, answerMode: 'input' },
  { id: 'expert', digits: 6, baseDurationMs: 620, answerMode: 'input' },
  { id: 'extreme', digits: 8, baseDurationMs: 480, answerMode: 'input' },
];

export function applyPreset(config: PracticeConfig, id: PracticePresetId): PracticeConfig {
  const p = PRACTICE_PRESETS.find((x) => x.id === id);
  if (!p) return config;
  return validatePracticeConfig({
    ...config,
    digits: p.digits,
    baseDurationMs: p.baseDurationMs,
    answerMode: p.answerMode,
    sourceLevel: null,
  });
}

/** Loads the difficulty of a Classic level (read from the single difficulty table). */
export function applyClassicLevel(config: PracticeConfig, level: number): PracticeConfig {
  const spec = getDifficulty(Math.max(1, Math.floor(level)));
  return validatePracticeConfig({
    ...config,
    digits: spec.digits,
    baseDurationMs: spec.baseDurationMs,
    direction: spec.direction,
    height: spec.height,
    answerMode: spec.answerMode,
    timer: 'standard',
    sourceLevel: spec.level,
  });
}

/** Answer window in ms; `Infinity` when the timer is off (no deadline). */
export function practiceAnswerTimeMs(c: PracticeConfig): number {
  if (c.timer === 'off') return Number.POSITIVE_INFINITY;
  if (c.timer === 'custom') return c.customAnswerSeconds * 1000;
  return c.answerMode === 'choice' ? CHOICE_ANSWER_MS : INPUT_ANSWER_MS;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const oneOf = <T>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const intIn = (v: unknown, min: number, max: number, fallback: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
};

/**
 * Runtime validation: always returns a usable config. Out-of-range numbers are clamped, unknown enum
 * values and non-numbers fall back to the default. Never throws.
 */
export function validatePracticeConfig(raw: unknown): PracticeConfig {
  const d = DEFAULT_PRACTICE_CONFIG;
  if (!isObject(raw)) return d;
  const base = intIn(
    raw.baseDurationMs,
    PRACTICE_MIN_BASE_MS,
    PRACTICE_MAX_BASE_MS,
    d.baseDurationMs,
  );
  const sourceLevel =
    typeof raw.sourceLevel === 'number' && Number.isInteger(raw.sourceLevel) && raw.sourceLevel >= 1
      ? raw.sourceLevel
      : null;
  const roundLimit = PRACTICE_ROUND_LIMITS.includes(raw.roundLimit as PracticeRoundLimit)
    ? (raw.roundLimit as PracticeRoundLimit)
    : d.roundLimit;
  return Object.freeze({
    version: PRACTICE_CONFIG_VERSION,
    contentType: 'number',
    baseDurationMs: Math.round(base / PRACTICE_BASE_STEP_MS) * PRACTICE_BASE_STEP_MS,
    digits: intIn(raw.digits, MIN_DIGITS, MAX_DIGITS, d.digits),
    direction: oneOf<PracticeDirection>(raw.direction, ['ltr', 'rtl', 'random'], d.direction),
    height: oneOf<PracticeHeight>(raw.height, ['center', 'random'], d.height),
    answerMode: oneOf<AnswerMode>(raw.answerMode, ['choice', 'input'], d.answerMode),
    timer: oneOf<PracticeTimer>(raw.timer, ['off', 'standard', 'custom'], d.timer),
    customAnswerSeconds: intIn(
      raw.customAnswerSeconds,
      PRACTICE_MIN_CUSTOM_SECONDS,
      PRACTICE_MAX_CUSTOM_SECONDS,
      d.customAnswerSeconds,
    ),
    roundLimit,
    sourceLevel,
  });
}

/** True when the config still matches the Classic level it was loaded from. */
export function matchesClassicLevel(c: PracticeConfig, level: number): boolean {
  const s = getDifficulty(level);
  return (
    c.digits === s.digits &&
    c.baseDurationMs === s.baseDurationMs &&
    c.answerMode === s.answerMode &&
    c.direction === s.direction &&
    c.height === s.height
  );
}
