/**
 * GameEngine — the authoritative rules + state machine for one session (number content).
 * Mode-specific rules come from a {@link ModePolicy} (Classic = GBS v0.1; Practice = fixed difficulty,
 * no lives / level-up / points, pausable, can finish early). One engine, no copies.
 *
 *   IDLE → COUNTDOWN → READY → PLAYING → ANSWERING → FEEDBACK ─┬─ lives > 0 → READY
 *                                                               └─ lives = 0 → COMPLETED → GAME_OVER
 *   IDLE … FEEDBACK (non-final) → INTERRUPTED (terminal)
 *   Practice only: COUNTDOWN … FEEDBACK (non-final) → PAUSED → COUNTDOWN (a new question follows);
 *                  any unfinished phase → COMPLETED via finish().
 *
 * - Pure: time comes from the injected Clock, randomness from the injected RandomSource.
 * - Every operation validates the phase and the question id; stale calls are rejected.
 * - Each question settles exactly once (submit / timeout race-safe).
 * - The final settlement locks an immutable GameResult immediately (before any UI feedback).
 */
import { RULESET_VERSION } from './types';
import type {
  AnswerResult,
  AnswerSubmission,
  Clock,
  Direction,
  EngineRejection,
  EngineResult,
  GameConfig,
  GamePhase,
  GameResult,
  GameStatistics,
  MonotonicMs,
  PauseReason,
  Question,
  QuestionId,
  RandomSource,
  SessionId,
} from './types';
import { COUNTDOWN_STEPS } from './difficulty';
import { classicPolicy, practicePolicy, type ModePolicy } from './mode-policy';
import { validatePracticeConfig } from './practice';
import { accuracyOf, pointsFor } from './scoring';
import { generateChoiceOptions, generateNumberContent } from './question-generator';
import { isCorrect, validateAnswer } from './answer-validator';

export interface GameEngineOptions {
  readonly sessionId: SessionId;
  readonly config: GameConfig;
  readonly clock: Pick<Clock, 'now' | 'wallNow'>;
  readonly random: RandomSource;
}

export interface GeneratorStats {
  readonly choiceQuestions: number;
  readonly fallbacks: number;
}

const ok = <T>(value: T): EngineResult<T> => ({ ok: true, value });
const no = <T>(reason: EngineRejection): EngineResult<T> => ({ ok: false, reason });

export class GameEngine {
  readonly sessionId: SessionId;
  readonly config: GameConfig;
  private readonly clock: Pick<Clock, 'now' | 'wallNow'>;
  private readonly random: RandomSource;
  readonly policy: ModePolicy;

  private currentPhase: GamePhase = { name: 'IDLE' };
  private s: Mutable<GameStatistics>;
  private readonly answers: AnswerResult[] = [];
  private questionIndex = 0;
  private forcedIndex = 0;
  private previousMode: Question['answerMode'] | null = null;
  private startedMono: MonotonicMs | null = null;
  private startedWall: number | null = null;
  private lockedResult: GameResult | null = null;
  /** Total paused time (practice); excluded from the run duration. */
  private pausedTotal = 0;
  private endedBy: 'limit' | 'player' | null = null;
  private genStats = { choiceQuestions: 0, fallbacks: 0 };

  constructor(options: GameEngineOptions) {
    const { config } = options;
    if (!Number.isInteger(config.startLevel) || config.startLevel < 1)
      throw new RangeError('startLevel must be ≥ 1');
    if (!Number.isInteger(config.startLives) || config.startLives < 1)
      throw new RangeError('startLives must be ≥ 1');
    this.sessionId = options.sessionId;
    this.config = config;
    this.clock = options.clock;
    this.random = options.random;
    if (config.mode === 'practice') {
      if (!config.practice) throw new RangeError('practice config required');
      this.policy = practicePolicy(validatePracticeConfig(config.practice));
    } else this.policy = classicPolicy;
    this.s = {
      score: 0,
      level: config.startLevel,
      lives: config.startLives,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      wrongCount: 0,
      timeoutCount: 0,
      totalAnswered: 0,
      highestPassedLevel: 0,
      fastestSuccessfulBaseDurationMs: null,
      fastestSuccessfulActualTravelMs: null,
    };
  }

  // —— Queries ————————————————————————————————————————————————————————————

  get phase(): GamePhase {
    return this.currentPhase;
  }
  get statistics(): GameStatistics {
    return { ...this.s };
  }
  get result(): GameResult | null {
    return this.lockedResult;
  }
  get answerLog(): readonly AnswerResult[] {
    return [...this.answers];
  }
  get generatorStats(): GeneratorStats {
    return { ...this.genStats };
  }
  get isTerminal(): boolean {
    const n = this.currentPhase.name;
    return n === 'GAME_OVER' || n === 'INTERRUPTED';
  }
  get isCompleted(): boolean {
    return this.lockedResult !== null;
  }
  /** Total paused time so far (practice); 0 for Classic. Includes a pause still in progress. */
  get pausedMs(): number {
    const p = this.currentPhase;
    return (
      this.pausedTotal + (p.name === 'PAUSED' ? Math.max(0, this.clock.now() - p.pausedAt) : 0)
    );
  }
  /** Practice: why the session completed (`limit` = round limit reached, `player` = ended early). */
  get completedBy(): 'limit' | 'player' | null {
    return this.endedBy;
  }

  // —— Transitions ————————————————————————————————————————————————————————

  /** IDLE → COUNTDOWN(3) */
  startCountdown(): EngineResult<number> {
    if (this.currentPhase.name !== 'IDLE') return no(this.rejectionForPhase());
    this.startedMono = this.clock.now();
    this.startedWall = this.clock.wallNow();
    this.currentPhase = { name: 'COUNTDOWN', remaining: COUNTDOWN_STEPS };
    return ok(COUNTDOWN_STEPS);
  }

  /** COUNTDOWN(n) → COUNTDOWN(n−1), or → READY with the first question when it reaches 0. */
  tickCountdown(): EngineResult<GamePhase> {
    const p = this.currentPhase;
    if (p.name !== 'COUNTDOWN') return no(this.rejectionForPhase());
    if (p.remaining > 1) {
      this.currentPhase = { name: 'COUNTDOWN', remaining: p.remaining - 1 };
    } else {
      this.enterReady();
    }
    return ok(this.currentPhase);
  }

  /** READY → PLAYING (target motion starts; answers are NOT accepted). */
  beginPlaying(questionId: QuestionId): EngineResult<Question> {
    const p = this.currentPhase;
    if (p.name !== 'READY') return no(this.rejectionForPhase());
    if (p.question.id !== questionId) return no('stale-question');
    this.currentPhase = { name: 'PLAYING', question: p.question };
    return ok(p.question);
  }

  /** PLAYING → ANSWERING once the target has fully left the stage. Sets openedAt + deadline. */
  openAnswer(
    questionId: QuestionId,
    actualTravelMs: number | null,
  ): EngineResult<{ openedAt: MonotonicMs; deadline: MonotonicMs }> {
    const p = this.currentPhase;
    if (p.name !== 'PLAYING') return no(this.rejectionForPhase());
    if (p.question.id !== questionId) return no('stale-question');
    const openedAt = this.clock.now();
    // Practice with the timer off: answerTimeMs = Infinity → the deadline is never reached.
    const deadline = openedAt + p.question.answerTimeMs;
    this.currentPhase = {
      name: 'ANSWERING',
      question: p.question,
      openedAt,
      deadline,
      actualTravelMs,
    };
    return ok({ openedAt, deadline });
  }

  /**
   * Player submission. The engine re-reads the clock: `now >= deadline` ⇒ time-out,
   * even if the UI countdown has not reached zero yet.
   */
  submit(submission: AnswerSubmission): EngineResult<AnswerResult> {
    const p = this.currentPhase;
    if (p.name !== 'ANSWERING')
      return no(
        p.name === 'FEEDBACK' && p.question.id === submission.questionId
          ? 'already-settled'
          : this.rejectionForPhase(),
      );
    if (p.question.id !== submission.questionId) return no('stale-question');
    const validation = validateAnswer(p.question, submission.value);
    if (!validation.valid) return no('invalid-answer');
    const now = this.clock.now();
    if (now >= p.deadline)
      return ok(this.settle(p.question, 'timeout', submission.value, now, p.actualTravelMs, null));
    const outcome = isCorrect(p.question, submission.value) ? 'correct' : 'wrong';
    return ok(
      this.settle(p.question, outcome, submission.value, now, p.actualTravelMs, now - p.openedAt),
    );
  }

  /** Timer path. Rejected (no life lost) when called before the deadline — callers must reschedule. */
  timeout(questionId: QuestionId): EngineResult<AnswerResult> {
    const p = this.currentPhase;
    if (p.name !== 'ANSWERING')
      return no(
        p.name === 'FEEDBACK' && p.question.id === questionId
          ? 'already-settled'
          : this.rejectionForPhase(),
      );
    if (p.question.id !== questionId) return no('stale-question');
    const now = this.clock.now();
    if (now < p.deadline) return no('deadline-not-reached');
    return ok(this.settle(p.question, 'timeout', null, now, p.actualTravelMs, null));
  }

  /** Debug sessions only: settle the current question as a time-out immediately. */
  debugForceTimeout(questionId: QuestionId): EngineResult<AnswerResult> {
    if (!this.config.isDebug) return no('invalid-phase');
    const p = this.currentPhase;
    if (p.name !== 'ANSWERING') return no(this.rejectionForPhase());
    if (p.question.id !== questionId) return no('stale-question');
    return ok(this.settle(p.question, 'timeout', null, this.clock.now(), p.actualTravelMs, null));
  }

  /** FEEDBACK → READY (next question) or → COMPLETED after the final answer. */
  advance(questionId: QuestionId): EngineResult<GamePhase> {
    const p = this.currentPhase;
    if (p.name !== 'FEEDBACK') return no(this.rejectionForPhase());
    if (p.question.id !== questionId) return no('stale-question');
    if (p.answer.final) {
      if (!this.lockedResult) throw new Error('final answer without a locked result');
      this.currentPhase = { name: 'COMPLETED', result: this.lockedResult };
    } else {
      this.enterReady();
    }
    return ok(this.currentPhase);
  }

  /** COMPLETED → GAME_OVER (result screen shown). */
  markPresented(): EngineResult<GameResult> {
    const p = this.currentPhase;
    if (p.name === 'GAME_OVER') return ok(p.result);
    if (p.name !== 'COMPLETED') return no(this.rejectionForPhase());
    this.currentPhase = { name: 'GAME_OVER', result: p.result };
    return ok(p.result);
  }

  /**
   * Practice only: pause. A question that is not settled yet (READY / PLAYING / ANSWERING) is voided —
   * it never counts as wrong, time-out or completed. A settled answer (FEEDBACK) stays settled.
   */
  pause(reason: PauseReason): EngineResult<void> {
    if (!this.policy.canPause) return no('invalid-phase');
    if (this.lockedResult) return no('completed');
    const n = this.currentPhase.name;
    if (n === 'PAUSED') return ok(undefined);
    if (!['COUNTDOWN', 'READY', 'PLAYING', 'ANSWERING', 'FEEDBACK'].includes(n))
      return no(this.rejectionForPhase());
    this.currentPhase = { name: 'PAUSED', reason, pausedAt: this.clock.now() };
    return ok(undefined);
  }

  /** Practice only: PAUSED → COUNTDOWN(3). The next question is a NEW one. */
  resume(): EngineResult<number> {
    const p = this.currentPhase;
    if (p.name !== 'PAUSED') return no(this.rejectionForPhase());
    this.pausedTotal += Math.max(0, this.clock.now() - p.pausedAt);
    this.currentPhase = { name: 'COUNTDOWN', remaining: COUNTDOWN_STEPS };
    return ok(COUNTDOWN_STEPS);
  }

  /**
   * Practice only: the player ends the session. An unsettled question is voided; settled answers form
   * the result. Idempotent once completed.
   */
  finish(): EngineResult<GameResult> {
    if (!this.policy.canFinishEarly) return no('invalid-phase');
    if (this.lockedResult) return ok(this.lockedResult);
    const p = this.currentPhase;
    if (p.name === 'IDLE' || p.name === 'INTERRUPTED') return no(this.rejectionForPhase());
    const now = this.clock.now();
    if (p.name === 'PAUSED') this.pausedTotal += Math.max(0, now - p.pausedAt);
    this.endedBy = 'player';
    this.lockedResult = this.buildResult(now);
    this.currentPhase = { name: 'COMPLETED', result: this.lockedResult };
    return ok(this.lockedResult);
  }

  /** Abort an unfinished run. A completed run can never be turned into an interrupted one. */
  interrupt(reason: Extract<GamePhase, { name: 'INTERRUPTED' }>['reason']): EngineResult<void> {
    if (this.lockedResult) return no('completed');
    if (this.currentPhase.name === 'INTERRUPTED') return no('interrupted');
    const p = this.currentPhase;
    if (p.name === 'PAUSED') this.pausedTotal += Math.max(0, this.clock.now() - p.pausedAt);
    this.currentPhase = { name: 'INTERRUPTED', reason };
    return ok(undefined);
  }

  // —— Internals ——————————————————————————————————————————————————————————

  private rejectionForPhase(): EngineRejection {
    if (this.lockedResult) return 'completed';
    if (this.currentPhase.name === 'INTERRUPTED') return 'interrupted';
    return 'invalid-phase';
  }

  private enterReady(): void {
    const question = this.createQuestion();
    const modeSwitchNotice = question.answerMode === 'input' && this.previousMode === 'choice';
    this.currentPhase = { name: 'READY', question, modeSwitchNotice };
  }

  private createQuestion(): Question {
    const spec = this.policy.questionSpec(this.s.level);
    const forced = this.config.isDebug ? this.config.forcedContents?.[this.forcedIndex] : undefined;
    if (forced !== undefined) this.forcedIndex += 1;
    const content =
      forced !== undefined && /^[0-9]{2,8}$/.test(forced)
        ? forced
        : generateNumberContent(spec.digits, this.random);
    const direction: Direction =
      spec.direction === 'random' ? (this.random.next() < 0.5 ? 'ltr' : 'rtl') : spec.direction;
    const yRatio = spec.height === 'center' ? 0.5 : this.random.next();
    const base = {
      id: `${this.sessionId}:q${this.questionIndex + 1}`,
      index: this.questionIndex,
      level: spec.level,
      contentType: 'number' as const,
      content,
      digits: content.length,
      motion: {
        kind: 'horizontal' as const,
        direction,
        baseDurationMs: spec.baseDurationMs,
        yRatio,
      },
      answerTimeMs: spec.answerTimeMs,
    };
    this.questionIndex += 1;
    if (spec.answerMode === 'choice') {
      const gen = generateChoiceOptions(content, this.random);
      this.genStats.choiceQuestions += 1;
      if (gen.fallbackUsed) this.genStats.fallbacks += 1;
      return { ...base, answerMode: 'choice', options: gen.options };
    }
    return { ...base, answerMode: 'input' };
  }

  /** Applies one answer exactly once. Order follows GBS v0.1 §Scoring. */
  private settle(
    question: Question,
    outcome: AnswerResult['outcome'],
    submitted: string | null,
    now: MonotonicMs,
    actualTravelMs: number | null,
    responseMs: number | null,
  ): AnswerResult {
    const s = this.s;
    const levelBefore = s.level;
    let pointsAwarded = 0;
    if (outcome === 'correct') {
      s.combo += 1; // 1
      pointsAwarded = this.policy.awardsPoints ? pointsFor(question.level, s.combo) : 0; // 2 (question's level)
      s.score += pointsAwarded; // 3
      s.correctCount += 1; // 4
      s.maxCombo = Math.max(s.maxCombo, s.combo); // 5
      s.highestPassedLevel = Math.max(s.highestPassedLevel, question.level); // 6
      const base = question.motion.baseDurationMs; // 7
      if (s.fastestSuccessfulBaseDurationMs === null || base < s.fastestSuccessfulBaseDurationMs) {
        s.fastestSuccessfulBaseDurationMs = base;
        s.fastestSuccessfulActualTravelMs = actualTravelMs;
      }
      s.level = this.policy.levelAfter(this.config.startLevel, s.level, s.correctCount); // 8
    } else {
      s.combo = 0;
      s.wrongCount += 1; // time-outs are wrong answers…
      if (outcome === 'timeout') s.timeoutCount += 1; // …and also counted separately
      if (this.policy.usesLives) s.lives = Math.max(0, s.lives - 1);
    }
    s.totalAnswered = s.correctCount + s.wrongCount;
    this.previousMode = question.answerMode;
    const limit = this.policy.roundLimit;
    const final = this.policy.usesLives
      ? s.lives === 0
      : limit !== null && s.totalAnswered >= limit;
    if (final && !this.policy.usesLives) this.endedBy = 'limit';
    const answer: AnswerResult = {
      questionId: question.id,
      questionIndex: question.index,
      outcome,
      submitted,
      expected: question.content,
      pointsAwarded,
      levelBefore,
      levelAfter: s.level,
      leveledUp: s.level > levelBefore,
      comboAfter: s.combo,
      livesAfter: s.lives,
      baseDurationMs: question.motion.baseDurationMs,
      actualTravelMs,
      responseMs,
      answerMode: question.answerMode,
      settledAt: now,
      final,
    };
    this.answers.push(answer);
    if (final) this.lockedResult = this.buildResult(now);
    this.currentPhase = { name: 'FEEDBACK', question, answer };
    return answer;
  }

  private buildResult(now: MonotonicMs): GameResult {
    const s = this.s;
    const startedMono = this.startedMono ?? now;
    const duration = Math.max(0, now - startedMono - this.pausedTotal);
    const startedAt = this.startedWall ?? this.clock.wallNow();
    return Object.freeze({
      sessionId: this.sessionId,
      rulesetVersion: RULESET_VERSION,
      contentType: this.config.contentType,
      mode: this.config.mode,
      seed: this.random.seed,
      isDebug: this.config.isDebug,
      finalScore: s.score,
      correctCount: s.correctCount,
      wrongCount: s.wrongCount,
      timeoutCount: s.timeoutCount,
      totalAnswered: s.totalAnswered,
      accuracy: accuracyOf(s.correctCount, s.totalAnswered),
      highestPassedLevel: s.highestPassedLevel,
      reachedLevel: s.level,
      maxCombo: s.maxCombo,
      fastestSuccessfulBaseDurationMs: s.fastestSuccessfulBaseDurationMs,
      actualTravelDurationMs: s.fastestSuccessfulActualTravelMs,
      gameDurationMs: duration,
      startedAt,
      completedAt: startedAt + Math.max(0, now - startedMono),
    });
  }
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export function createGameEngine(options: GameEngineOptions): GameEngine {
  return new GameEngine(options);
}
