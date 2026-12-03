/**
 * Local QA session export (Phase 2D-1) — for playtests (docs/HUMAN_PLAYTEST_GUIDE.md).
 *
 * Built ONLY from controller snapshots while the tester enabled "QA diagnostics" in Settings. Kept in
 * this tab's memory (never localStorage, never uploaded), exported as CSV on the tester's request.
 * Contains per-round timing and outcome — NOT the shown number, NOT the submitted answer, NOT key
 * events, NOT device fingerprints. Never a GameRecord, never in lifetime stats, never eligible for
 * any ranking (`verification: local-unverified-qa`).
 */
import { APP_VERSION } from '@/config/app';
import type { GameSnapshot } from '@/features/game/application/game-controller';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { STAGE_HEIGHT, STAGE_WIDTH } from '@/features/game/domain/difficulty';

export const QA_SCHEMA_VERSION = 1;
export type QaDevice = 'desktop' | 'phone' | 'tablet' | 'other';

export interface QaRow {
  readonly kind: 'round' | 'pause' | 'interrupt' | 'end';
  readonly atMs: number;
  readonly round: number | null;
  readonly level: number | null;
  readonly digits: number | null;
  readonly baseDurationMs: number | null;
  readonly answerMode: 'choice' | 'input' | null;
  readonly answerTimeMs: number | null;
  readonly plannedTravelMs: number | null;
  readonly actualTravelMs: number | null;
  readonly outcome: 'correct' | 'wrong' | 'timeout' | null;
  readonly responseMs: number | null;
  readonly frames: number | null;
  readonly meanFrameGapMs: number | null;
  readonly maxFrameGapMs: number | null;
  readonly longFrames: number | null;
  readonly durationErrorMs: number | null;
  readonly font: string | null;
  readonly reason: string | null;
  readonly viewport: string | null;
  readonly stage: string | null;
}

export interface QaSession {
  readonly qaSessionId: string;
  readonly mode: 'classic' | 'practice';
  readonly practiceConfig: unknown;
  readonly startedAt: number;
  readonly rows: QaRow[];
}

export interface QaEnvironment {
  /** ms since the QA session started (monotonic). */
  readonly now: number;
  readonly viewport: string;
  readonly stage: string;
}

const EMPTY: Omit<QaRow, 'kind' | 'atMs'> = {
  round: null,
  level: null,
  digits: null,
  baseDurationMs: null,
  answerMode: null,
  answerTimeMs: null,
  plannedTravelMs: null,
  actualTravelMs: null,
  outcome: null,
  responseMs: null,
  frames: null,
  meanFrameGapMs: null,
  maxFrameGapMs: null,
  longFrames: null,
  durationErrorMs: null,
  font: null,
  reason: null,
  viewport: null,
  stage: null,
};

/** Rows contributed by one snapshot transition (pure; unit-tested). */
export function qaRowsFor(prev: GameSnapshot, next: GameSnapshot, env: QaEnvironment): QaRow[] {
  const rows: QaRow[] = [];
  const base = { ...EMPTY, atMs: Math.round(env.now), viewport: env.viewport, stage: env.stage };
  const fb = next.feedback;
  if (next.phase === 'FEEDBACK' && fb && fb.questionId !== prev.feedback?.questionId) {
    const q = next.question;
    const m = next.motion;
    rows.push({
      ...base,
      kind: 'round',
      round: (next.stats?.totalAnswered ?? 0) || null,
      level: fb.levelBefore,
      digits: q?.digits ?? null,
      baseDurationMs: fb.baseDurationMs,
      answerMode: fb.answerMode,
      answerTimeMs: Number.isFinite(q?.answerTimeMs ?? NaN) ? (q?.answerTimeMs ?? null) : null,
      plannedTravelMs: m?.plannedTravelMs ?? null,
      actualTravelMs: fb.actualTravelMs,
      outcome: fb.outcome,
      responseMs: fb.responseMs,
      frames: m?.frames ?? null,
      meanFrameGapMs: m?.meanFrameGapMs ?? null,
      maxFrameGapMs: m?.maxFrameGapMs ?? null,
      longFrames: m?.longFrames ?? null,
      durationErrorMs: m?.durationErrorMs ?? null,
      font: m?.font ?? null,
    });
  }
  if (next.phase === 'PAUSED' && prev.phase !== 'PAUSED')
    rows.push({ ...base, kind: 'pause', reason: next.practice?.pauseReason ?? null });
  if (next.phase === 'INTERRUPTED' && prev.phase !== 'INTERRUPTED')
    rows.push({ ...base, kind: 'interrupt', reason: next.interruption });
  if (next.phase === 'GAME_OVER' && prev.phase !== 'GAME_OVER')
    rows.push({ ...base, kind: 'end', round: next.stats?.totalAnswered ?? null });
  return rows;
}

const COLUMNS: readonly (keyof QaRow)[] = [
  'kind',
  'atMs',
  'round',
  'level',
  'digits',
  'baseDurationMs',
  'answerMode',
  'answerTimeMs',
  'plannedTravelMs',
  'actualTravelMs',
  'outcome',
  'responseMs',
  'frames',
  'meanFrameGapMs',
  'maxFrameGapMs',
  'longFrames',
  'durationErrorMs',
  'font',
  'reason',
  'viewport',
  'stage',
];

const cell = (v: unknown) => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV: `#` metadata lines, then one row per round / event. Spreadsheet-friendly. */
export function qaCsv(session: QaSession, device: QaDevice, exportedAt: Date = new Date()): string {
  const meta = {
    qaSchemaVersion: QA_SCHEMA_VERSION,
    verification: 'local-unverified-qa',
    appVersion: APP_VERSION,
    rulesetVersion: RULESET_VERSION,
    mode: session.mode,
    qaSessionId: session.qaSessionId,
    device,
    logicalStage: `${STAGE_WIDTH}x${STAGE_HEIGHT}`,
    settledRounds: session.rows.filter((r) => r.kind === 'round').length,
    exportedAt: exportedAt.toISOString(),
    practiceConfig: session.practiceConfig ? JSON.stringify(session.practiceConfig) : '',
  };
  return (
    [
      ...Object.entries(meta).map(([k, v]) => `# ${k}: ${v}`),
      COLUMNS.join(','),
      ...session.rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(',')),
    ].join('\n') + '\n'
  );
}

// —— in-memory registry (this tab only) ——————————————————————————————————————————

let current: QaSession | null = null;
let currentGameSession: string | null = null;
const listeners = new Set<() => void>();

export function qaSessionFor(gameSessionId: string | null): QaSession | null {
  return gameSessionId !== null && gameSessionId === currentGameSession ? current : null;
}

export function recordQa(
  prev: GameSnapshot,
  next: GameSnapshot,
  env: Omit<QaEnvironment, 'now'>,
  now: number,
): void {
  if (!next.sessionId || next.isDebug) return;
  if (next.sessionId !== currentGameSession) {
    currentGameSession = next.sessionId;
    current = {
      qaSessionId: `qa-${Math.random().toString(36).slice(2, 10)}`,
      mode: next.mode,
      practiceConfig: next.practice?.config ?? null,
      startedAt: now,
      rows: [],
    };
  }
  const s = current!;
  const rows = qaRowsFor(prev, next, { ...env, now: now - s.startedAt });
  if (rows.length) {
    s.rows.push(...rows);
    for (const l of [...listeners]) l();
  }
}

export function subscribeQa(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
