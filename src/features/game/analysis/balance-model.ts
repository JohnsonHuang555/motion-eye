/**
 * GBS v0.1 balance analysis (Phase 2D-1) — PURE analysis code, never used by the game.
 *
 * Drives the REAL GameEngine (same rules, scoring and level-ups) with HYPOTHETICAL simulated players.
 * Every player-model number below is an ASSUMPTION for sensitivity analysis — not measured player
 * behaviour, not a retention estimate, not validation of any difficulty. Nothing here touches storage
 * or a RecordRepository; results are never player data.
 */
import {
  COUNTDOWN_STEP_MS,
  COUNTDOWN_STEPS,
  FEEDBACK_MS,
  getDifficulty,
  MODE_SWITCH_NOTICE_MS,
  READY_MAX_MS,
  READY_MIN_MS,
  STAGE_WIDTH,
  START_LEVEL,
  START_LIVES,
} from '../domain/difficulty';
import { GameEngine } from '../domain/game-engine';
import { createRandom } from '../domain/random';
import type { DifficultySpec, Question, RandomSource } from '../domain/types';

/** Approximate logical target width (monospace 112 px digits ≈ 67 units + padding) — same estimate as the practice setup. */
export const approxTargetWidth = (digits: number) => digits * 67 + 8;
export const travelMs = (spec: Pick<DifficultySpec, 'baseDurationMs' | 'digits'>) =>
  spec.baseDurationMs * (1 + approxTargetWidth(spec.digits) / STAGE_WIDTH);

/**
 * Hypothetical difficulty index of one question (higher = harder). Weights are ASSUMPTIONS:
 * speed doubles cost 1.0, each extra digit 0.45, typed input 0.6, random direction 0.25, random height 0.25.
 */
export function difficultyIndex(spec: DifficultySpec): number {
  return (
    Math.log2(2400 / spec.baseDurationMs) +
    0.45 * (spec.digits - 2) +
    (spec.answerMode === 'input' ? 0.6 : 0) +
    (spec.direction === 'random' ? 0.25 : 0) +
    (spec.height === 'random' ? 0.25 : 0)
  );
}

export interface PlayerModel {
  readonly id: 'beginner' | 'casual' | 'experienced' | 'expert';
  /** Skill on the difficulty-index scale: p(read correctly) = 50 % where index = skill. */
  readonly skill: number;
  /** Logistic slope (how quickly accuracy falls with difficulty). */
  readonly slope: number;
  /** Median choice response (ms, log-normal, σ 0.35). */
  readonly choiceRtMs: number;
  /** Typed response: base + per digit (ms, log-normal, σ 0.3). */
  readonly inputBaseMs: number;
  readonly perDigitMs: number;
}

/** ALL VALUES ARE HYPOTHESES (to be replaced by Phase 2D-2 playtest data). */
export const PLAYER_MODELS: readonly PlayerModel[] = [
  { id: 'beginner', skill: 1.6, slope: 2.2, choiceRtMs: 1900, inputBaseMs: 1500, perDigitMs: 480 },
  { id: 'casual', skill: 2.4, slope: 2.4, choiceRtMs: 1500, inputBaseMs: 1200, perDigitMs: 380 },
  {
    id: 'experienced',
    skill: 3.3,
    slope: 2.6,
    choiceRtMs: 1200,
    inputBaseMs: 950,
    perDigitMs: 300,
  },
  { id: 'expert', skill: 4.3, slope: 2.8, choiceRtMs: 950, inputBaseMs: 800, perDigitMs: 240 },
];

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function pReadCorrect(model: PlayerModel, spec: DifficultySpec): number {
  const p = sigmoid(model.slope * (model.skill - difficultyIndex(spec)));
  // A choice question can still be guessed (1 of 4) when the number was not read.
  return spec.answerMode === 'choice' ? p + (1 - p) * 0.25 : p;
}

function logNormal(rnd: RandomSource, median: number, sigma: number): number {
  // Box–Muller
  const u = Math.max(1e-12, rnd.next());
  const v = rnd.next();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return median * Math.exp(sigma * z);
}

export function responseMs(
  model: PlayerModel,
  q: Pick<Question, 'answerMode' | 'digits'>,
  rnd: RandomSource,
) {
  return q.answerMode === 'choice'
    ? logNormal(rnd, model.choiceRtMs, 0.35)
    : logNormal(rnd, model.inputBaseMs + model.perDigitMs * q.digits, 0.3);
}

export interface SessionOutcome {
  readonly durationMs: number;
  readonly finalScore: number;
  readonly reachedLevel: number;
  readonly maxCombo: number;
  readonly answered: number;
  readonly timeouts: number;
}

/** One simulated Classic run through the real engine (fake clock; nothing is stored). */
export function simulateSession(
  model: PlayerModel,
  seed: number,
  maxQuestions = 400,
): SessionOutcome {
  let t = 1000;
  const clock = {
    now: () => t,
    wallNow: () => 1_700_000_000_000 + t,
    schedule: () => () => undefined,
  };
  const engine = new GameEngine({
    sessionId: `sim-${seed}`,
    clock,
    random: createRandom(seed),
    config: {
      mode: 'classic',
      contentType: 'number',
      seed,
      startLevel: START_LEVEL,
      startLives: START_LIVES,
      isDebug: true, // never a real result
    },
  });
  const player = createRandom((seed * 7919) ^ 0x5bd1e995);
  engine.startCountdown();
  for (let i = 0; i < COUNTDOWN_STEPS; i++) {
    t += COUNTDOWN_STEP_MS;
    engine.tickCountdown();
  }
  let noticeShown = false;
  for (let n = 0; n < maxQuestions; n++) {
    const p = engine.phase;
    if (p.name !== 'READY') break;
    const q = p.question;
    if (p.modeSwitchNotice && !noticeShown) {
      t += MODE_SWITCH_NOTICE_MS;
      noticeShown = true;
    }
    t += player.int(READY_MIN_MS, READY_MAX_MS);
    engine.beginPlaying(q.id);
    const travel = travelMs({ baseDurationMs: q.motion.baseDurationMs, digits: q.digits });
    t += travel;
    engine.openAnswer(q.id, travel);
    const spec = getDifficulty(q.level);
    const rt = responseMs(model, q, player);
    if (rt >= q.answerTimeMs) {
      t += q.answerTimeMs;
      engine.timeout(q.id);
    } else {
      t += rt;
      const correct = player.next() < pReadCorrect(model, spec);
      const value = correct
        ? q.content
        : q.answerMode === 'choice'
          ? (q.options.find((o) => o !== q.content) ?? q.content)
          : (q.content[0] === '9' ? '0' : '9') + q.content.slice(1);
      engine.submit({ questionId: q.id, value });
    }
    t += FEEDBACK_MS;
    const after = engine.phase;
    if (after.name === 'FEEDBACK') engine.advance(after.question.id);
    if (engine.isCompleted) break;
  }
  const r = engine.result;
  const s = engine.statistics;
  return {
    durationMs: t - 1000,
    finalScore: r?.finalScore ?? s.score,
    reachedLevel: r?.reachedLevel ?? s.level,
    maxCombo: r?.maxCombo ?? s.maxCombo,
    answered: s.totalAnswered,
    timeouts: s.timeoutCount,
  };
}

const quantile = (sorted: readonly number[], q: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]! : NaN;

export interface ModelSummary {
  readonly model: PlayerModel['id'];
  readonly skillShift: number;
  readonly sessions: number;
  readonly durationMeanS: number;
  readonly durationMedianS: number;
  readonly durationP90S: number;
  readonly levelMean: number;
  readonly endLevel: Readonly<Record<string, number>>;
  readonly scoreP10: number;
  readonly scoreMedian: number;
  readonly scoreP90: number;
  readonly scoreMax: number;
  readonly comboMedian: number;
  readonly comboP90: number;
  readonly reachLv7: number;
  readonly reachLv15: number;
  readonly reachLv21: number;
  readonly timeoutRate: number;
}

export function summarize(
  model: PlayerModel,
  sessions: number,
  baseSeed: number,
  skillShift = 0,
): ModelSummary {
  const m = { ...model, skill: model.skill + skillShift };
  const out = Array.from({ length: sessions }, (_, i) => simulateSession(m, baseSeed + i));
  const sorted = (f: (o: SessionOutcome) => number) => out.map(f).sort((a, b) => a - b);
  const dur = sorted((o) => o.durationMs / 1000);
  const score = sorted((o) => o.finalScore);
  const combo = sorted((o) => o.maxCombo);
  const endLevel: Record<string, number> = {};
  for (const o of out) {
    const bucket =
      o.reachedLevel >= 21
        ? '21+'
        : o.reachedLevel >= 15
          ? '15–20'
          : o.reachedLevel >= 7
            ? '7–14'
            : `${o.reachedLevel}`;
    endLevel[bucket] = (endLevel[bucket] ?? 0) + 1;
  }
  const rate = (f: (o: SessionOutcome) => boolean) => out.filter(f).length / sessions;
  const answered = out.reduce((n, o) => n + o.answered, 0);
  return {
    model: model.id,
    skillShift,
    sessions,
    durationMeanS: dur.reduce((a, b) => a + b, 0) / sessions,
    durationMedianS: quantile(dur, 0.5),
    durationP90S: quantile(dur, 0.9),
    levelMean: out.reduce((n, o) => n + o.reachedLevel, 0) / sessions,
    endLevel,
    scoreP10: quantile(score, 0.1),
    scoreMedian: quantile(score, 0.5),
    scoreP90: quantile(score, 0.9),
    scoreMax: score[score.length - 1] ?? 0,
    comboMedian: quantile(combo, 0.5),
    comboP90: quantile(combo, 0.9),
    reachLv7: rate((o) => o.reachedLevel >= 7),
    reachLv15: rate((o) => o.reachedLevel >= 15),
    reachLv21: rate((o) => o.reachedLevel >= 21),
    timeoutRate: answered ? out.reduce((n, o) => n + o.timeouts, 0) / answered : 0,
  };
}

/** Lv.1–N difficulty table straight from `getDifficulty` (never copied from docs). */
export function difficultyCurve(upTo = 30) {
  const rows = [];
  let prev: DifficultySpec | null = null;
  for (let lv = 1; lv <= upTo; lv++) {
    const d = getDifficulty(lv);
    const speed = STAGE_WIDTH / d.baseDurationMs; // logical units per ms
    const changes: string[] = [];
    if (prev) {
      if (d.baseDurationMs !== prev.baseDurationMs) changes.push('speed');
      if (d.digits !== prev.digits) changes.push('digits');
      if (d.answerMode !== prev.answerMode) changes.push('answer mode');
      if (d.direction !== prev.direction) changes.push('direction');
      if (d.height !== prev.height) changes.push('height');
    }
    rows.push({
      level: lv,
      baseDurationMs: d.baseDurationMs,
      digits: d.digits,
      direction: d.direction,
      height: d.height,
      answerMode: d.answerMode,
      answerTimeMs: d.answerTimeMs,
      relativeSpeed: speed / (STAGE_WIDTH / 2400), // vs Lv.1
      speedChangePct: prev ? (prev.baseDurationMs / d.baseDurationMs - 1) * 100 : 0,
      approxTravelMs: travelMs(d),
      changes,
      difficultyIndex: difficultyIndex(d),
    });
    prev = d;
  }
  return rows;
}
