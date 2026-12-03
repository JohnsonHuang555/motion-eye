/**
 * GameController — coordinates sessions, timers, the renderer and storage, and publishes an
 * immutable snapshot for the UI. It holds NO game rules: every rule decision is the engine's.
 *
 * Lifecycle handled here: start · restart · user exit · interruption (visibility, stage resize,
 * orientation, route change, unmount, renderer error) · completion (save once) · presentation.
 *
 * Round attempts (Review P1-03): practice pause / resume keeps the SAME session, so every async step
 * (countdown, notice, fixation, prepare, playback, deadline, feedback) is bound to a ROUND ATTEMPT —
 * session + generation + question id (+ renderer for renderer callbacks). Pause, resume, finish,
 * interrupt, restart, dispose, presentation and every new round bump the generation; a callback whose
 * attempt is no longer current is dropped BEFORE any side effect (renderer, playback reference,
 * snapshot, motion data, error handling).
 *
 * Practice (Phase 2C): the same engine with the practice Mode Policy. Visibility / effective stage
 * changes PAUSE a practice session instead of interrupting it (the Classic interruption policy is
 * unchanged). A practice result is committed ONLY to the practice repository — never to `repository`.
 */
import { applyInputKey, validateAnswer } from '../domain/answer-validator';
import {
  COUNTDOWN_STEP_MS,
  FEEDBACK_MS,
  MODE_SWITCH_NOTICE_MS,
  READY_MAX_MS,
  READY_MIN_MS,
  START_LEVEL,
  START_LIVES,
} from '../domain/difficulty';
import { planMotion } from '../domain/motion';
import { validatePracticeConfig, type PracticeConfig } from '../domain/practice';
import { buildPracticeSummary, type PracticeSummary } from '../domain/practice-summary';
import type {
  AnswerResult,
  Clock,
  GameConfig,
  GamePhaseName,
  GameResult,
  GameStatistics,
  InterruptionReason,
  PauseReason,
  PlaybackDiagnostics,
  Question,
  Renderer,
  SaveOutcome,
  SessionId,
} from '../domain/types';
import type { InputKey } from '../domain/answer-validator';
import { GameSession } from './game-session';
import { isEffectiveStageChange } from './stage-policy';
import type { StageObservation } from './stage-policy';

export interface StartOptions {
  readonly seed?: number;
  readonly startLevel?: number;
  readonly startLives?: number;
  readonly isDebug?: boolean;
  readonly forcedContents?: readonly string[];
  /** Starts a PRACTICE session with this (validated) config. Never recorded as a Classic result. */
  readonly practice?: PracticeConfig;
}

/**
 * Where results go. `save` may be synchronous (tests, simple repositories) or asynchronous (the
 * cross-tab coordinated sinks, Phase 2D-1). `openTicket` is called when a run starts; its value is
 * handed back to `save` (e.g. the data epoch, so a run started before a clear is not written back).
 */
export interface RecordSink {
  save(record: GameResult, ticket?: unknown): SaveOutcome | PromiseLike<SaveOutcome>;
  /** Called when a run starts, bound to its session id (may be asynchronous). */
  openTicket?(sessionId: string): unknown;
}

/** Where practice summaries go (separate storage; Classic records are never touched). */
export interface PracticeSink {
  save(summary: PracticeSummary, ticket?: unknown): SaveOutcome | PromiseLike<SaveOutcome>;
  openTicket?(sessionId: string): unknown;
}

export interface ControllerDeps {
  readonly clock: Clock;
  readonly repository: RecordSink;
  /** Looked up lazily when a target must be drawn (the stage may mount after the controller). */
  readonly getRenderer: () => Renderer | null;
  readonly createSessionId: () => SessionId;
  readonly createSeed: () => number;
  readonly practiceRepository?: PracticeSink;
}

/** What the UI may know about the current question. The answer itself is never included. */
export interface QuestionView {
  readonly id: string;
  readonly index: number;
  readonly level: number;
  readonly answerMode: Question['answerMode'];
  readonly digits: number;
  readonly options: readonly string[] | null;
  readonly baseDurationMs: number;
  readonly answerTimeMs: number;
}

export interface MotionDiagnostics extends Partial<PlaybackDiagnostics> {
  readonly baseDurationMs: number;
  readonly plannedTravelMs: number;
  readonly actualTravelMs: number | null;
}

export type SaveStatus =
  { readonly status: 'not-saved' } | { readonly status: 'pending' } | SaveOutcome;

/** Practice-only view (null in Classic). */
export interface PracticeView {
  readonly config: PracticeConfig;
  /** Set while PAUSED. */
  readonly pauseReason: PauseReason | null;
  /** Summary of the finished session (COMPLETED / GAME_OVER only). */
  readonly summary: PracticeSummary | null;
}

export interface GameSnapshot {
  readonly sessionId: SessionId | null;
  readonly mode: 'classic' | 'practice';
  readonly isDebug: boolean;
  readonly seed: number | null;
  readonly phase: GamePhaseName | 'NONE';
  readonly countdown: number | null;
  readonly question: QuestionView | null;
  /** This READY phase begins with the input-mode notice (Lv.6 → Lv.7). */
  readonly modeSwitchNotice: boolean;
  /**
   * Sub-stage of READY (P2-04 / TD-04): `notice` = the fixed mode-switch notice
   * (MODE_SWITCH_NOTICE_MS), then `fixation` = the ordinary READY_MIN..MAX fixation period.
   * `null` outside READY.
   */
  readonly readyStage: 'notice' | 'fixation' | null;
  readonly answerWindow: { readonly openedAt: number; readonly deadline: number } | null;
  readonly input: string;
  readonly canSubmitInput: boolean;
  readonly feedback: AnswerResult | null;
  readonly stats: GameStatistics | null;
  readonly result: GameResult | null;
  readonly save: SaveStatus;
  readonly interruption: InterruptionReason | null;
  readonly motion: MotionDiagnostics | null;
  /**
   * Settled answers of the finished run (COMPLETED / GAME_OVER only, else null) — for the result
   * screen's score chart. Never contains an unsettled question, so it reveals nothing in play.
   */
  readonly answerLog: readonly AnswerResult[] | null;
  readonly practice: PracticeView | null;
}

export const EMPTY_SNAPSHOT: GameSnapshot = Object.freeze<GameSnapshot>({
  sessionId: null,
  mode: 'classic',
  isDebug: false,
  seed: null,
  phase: 'NONE',
  countdown: null,
  question: null,
  modeSwitchNotice: false,
  readyStage: null,
  answerWindow: null,
  input: '',
  canSubmitInput: false,
  feedback: null,
  stats: null,
  result: null,
  save: { status: 'not-saved' },
  interruption: null,
  motion: null,
  answerLog: null,
  practice: null,
});

type Listener = (snapshot: GameSnapshot) => void;

/** Identity of one round attempt (see the file header). */
interface RoundAttempt {
  readonly session: GameSession;
  readonly generation: number;
  readonly questionId: string;
  readonly renderer: Renderer;
}

const ACTIVE_PHASES: ReadonlySet<GamePhaseName> = new Set([
  'COUNTDOWN',
  'READY',
  'PLAYING',
  'ANSWERING',
  'FEEDBACK',
  'PAUSED',
]);

/** Practice: these Classic interruption reasons pause instead. */
const PAUSING_REASONS: ReadonlySet<InterruptionReason> = new Set([
  'visibility-hidden',
  'stage-resized',
  'orientation-change',
]);

export class GameController {
  private readonly deps: ControllerDeps;
  private session: GameSession | null = null;
  private snapshot: GameSnapshot = EMPTY_SNAPSHOT;
  private readonly listeners = new Set<Listener>();
  private input = '';
  /** READY sub-stage owned by the controller (no extra engine phase, no extra RNG draw). */
  private noticeShowing = false;
  private save: SaveStatus = { status: 'not-saved' };
  private motion: MotionDiagnostics | null = null;
  /** Latest observation of the currently mounted stage (null when none is mounted). */
  private latestStage: StageObservation | null = null;
  /** Size the current session started with; every later observation is compared with it. */
  private stageBaseline: StageObservation | null = null;
  private sessionsStarted = 0;
  private practiceSummary: PracticeSummary | null = null;
  /** Round-attempt generation; bumping it invalidates every pending callback of older attempts. */
  private generation = 0;

  constructor(deps: ControllerDeps) {
    this.deps = deps;
  }

  // —— Observation ——————————————————————————————————————————————————————

  getSnapshot = (): GameSnapshot => this.snapshot;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Number of sessions created (diagnostics / Strict Mode tests). */
  get sessionCount(): number {
    return this.sessionsStarted;
  }

  /** The current session's asynchronous save, if one is in flight or done (tests / diagnostics). */
  get saveSettled(): Promise<SaveOutcome | undefined> | null {
    return this.session?.saveDone ?? null;
  }

  get hasActiveSession(): boolean {
    const name = this.session?.engine.phase.name;
    return name !== undefined && ACTIVE_PHASES.has(name);
  }

  // —— Commands ———————————————————————————————————————————————————————————

  /** Creates a brand-new session (any previous one is abandoned and cleaned up first). */
  start(options: StartOptions = {}): SessionId {
    this.abandonCurrent('user-exit');
    const config: GameConfig = options.practice
      ? {
          mode: 'practice',
          contentType: 'number',
          seed: options.seed ?? this.deps.createSeed(),
          startLevel: START_LEVEL,
          startLives: START_LIVES,
          isDebug: false,
          practice: validatePracticeConfig(options.practice),
        }
      : {
          mode: 'classic',
          contentType: 'number',
          seed: options.seed ?? this.deps.createSeed(),
          startLevel: options.startLevel ?? START_LEVEL,
          startLives: options.startLives ?? START_LIVES,
          isDebug: options.isDebug ?? false,
          ...(options.forcedContents ? { forcedContents: options.forcedContents } : {}),
        };
    const session = new GameSession(this.deps.createSessionId(), config, this.deps.clock);
    this.session = session;
    this.invalidateAttempts();
    // The save ticket is taken when the run STARTS (data epoch: a later clear wins over this run).
    // Phase 2D-1 review: the ticket (read in a storage transaction, possibly asynchronously) is the
    // run's data-consistency starting point; a save waits for it. Debug runs never get one.
    if (!config.isDebug) {
      try {
        const ticket = config.practice
          ? this.deps.practiceRepository?.openTicket?.(session.id)
          : this.deps.repository.openTicket?.(session.id);
        if (isThenable(ticket)) Promise.resolve(ticket).catch(() => undefined); // no unhandled rejection
        session.saveTicket = ticket;
      } catch {
        session.saveTicket = undefined;
      }
    }
    this.sessionsStarted += 1;
    this.input = '';
    this.save = { status: 'not-saved' };
    this.motion = null;
    this.practiceSummary = null;
    // Baseline = what the player currently sees. If no stage has reported yet (it mounts after the
    // session), the first observation becomes the baseline. Never wait for another ResizeObserver call.
    this.stageBaseline = this.latestStage;
    const renderer = this.deps.getRenderer();
    renderer?.clear();
    renderer?.beginSession(); // per-session font decision starts during the countdown
    session.engine.startCountdown();
    this.publish();
    this.scheduleCountdown(session);
    return session.id;
  }

  submitChoice(value: string): void {
    const session = this.session;
    const phase = session?.engine.phase;
    if (!session || phase?.name !== 'ANSWERING') return;
    const r = session.engine.submit({ questionId: phase.question.id, value });
    if (r.ok) this.onSettled(session, r.value);
  }

  inputKey(key: InputKey): void {
    const phase = this.session?.engine.phase;
    if (phase?.name !== 'ANSWERING' || phase.question.answerMode !== 'input') return;
    const next = applyInputKey(this.input, key, phase.question.digits);
    if (next === this.input) return;
    this.input = next;
    this.publish();
  }

  /** Enter key and the confirm button both land here — one validation path. */
  submitInput(): void {
    const session = this.session;
    const phase = session?.engine.phase;
    if (!session || phase?.name !== 'ANSWERING' || phase.question.answerMode !== 'input') return;
    if (!validateAnswer(phase.question, this.input).valid) return;
    const r = session.engine.submit({ questionId: phase.question.id, value: this.input });
    if (r.ok) this.onSettled(session, r.value);
  }

  /** Player leaves the run. (Practice: use `finishPractice` to end with a result.) */
  exit(): void {
    this.interrupt('user-exit');
  }

  // —— Practice ———————————————————————————————————————————————————————————

  private get isPractice(): boolean {
    return this.session?.engine.config.mode === 'practice';
  }

  /**
   * Practice only: pause. Cancels the playback and every pending timer, clears the target (nothing of
   * the unsettled question stays visible) and voids that question in the engine.
   */
  pause(reason: PauseReason = 'user'): void {
    const session = this.session;
    if (!session || !this.isPractice) return;
    if (session.engine.phase.name === 'PAUSED') return;
    if (!session.engine.pause(reason).ok) return;
    this.invalidateAttempts();
    session.cancelPending();
    this.deps.getRenderer()?.clear();
    this.input = '';
    this.noticeShowing = false;
    this.publish();
  }

  /** Practice only: PAUSED → a fresh 3·2·1 countdown → a NEW question. */
  resume(): void {
    const session = this.session;
    if (!session || !this.isPractice) return;
    if (!session.engine.resume().ok) return;
    this.invalidateAttempts();
    // The stage may have changed while paused (that is why we paused): accept the current size.
    this.stageBaseline = this.latestStage;
    this.publish();
    this.scheduleCountdown(session);
  }

  /** Practice only: end the session now and show the result (an unsettled question is voided). */
  finishPractice(): void {
    const session = this.session;
    if (!session || !this.isPractice) return;
    this.invalidateAttempts();
    session.cancelPending();
    if (!session.engine.finish().ok) return;
    this.present(session);
  }

  /**
   * Stops an unfinished run. A run that is already completed (final answer settled) is
   * presented instead — its saved result is never lost or downgraded to "interrupted".
   */
  interrupt(reason: InterruptionReason): void {
    const session = this.session;
    if (!session) return;
    const engine = session.engine;
    if (this.isPractice && PAUSING_REASONS.has(reason) && !engine.isCompleted) {
      this.pause(reason as PauseReason);
      return;
    }
    if (engine.isCompleted) {
      this.present(session);
      return;
    }
    if (!ACTIVE_PHASES.has(engine.phase.name) && engine.phase.name !== 'IDLE') return;
    this.invalidateAttempts();
    engine.interrupt(reason);
    session.dispose();
    this.deps.getRenderer()?.clear();
    this.input = '';
    this.publish();
  }

  /**
   * Stage size / orientation observations from the presentation layer.
   * Each observation is compared with the SESSION BASELINE (not with the previous observation), so a
   * series of small changes that adds up to an effective change is detected too.
   */
  reportStage(observation: StageObservation): void {
    this.latestStage = observation;
    if (!this.hasActiveSession) return;
    const base = this.stageBaseline;
    if (!base) {
      this.stageBaseline = observation;
      return;
    }
    if (isEffectiveStageChange(base, observation))
      this.interrupt(
        observation.orientation !== base.orientation ? 'orientation-change' : 'stage-resized',
      );
  }

  /** The stage unmounted: its last observation must not be reused by a later session. */
  stageDetached(): void {
    this.latestStage = null;
  }

  /** Releases everything (route change / unmount). The controller can be started again later. */
  dispose(reason: InterruptionReason = 'unmount'): void {
    const had = this.session !== null;
    this.abandonCurrent(reason);
    this.latestStage = null;
    this.stageBaseline = null;
    if (had) this.publish();
  }

  // —— Debug (debug sessions only) ————————————————————————————————————————

  /** Debug sessions only: the content of the current question, for the debug panel. */
  debugContent(): string | null {
    const s = this.session;
    if (!s?.engine.config.isDebug) return null;
    const p = s.engine.phase;
    return 'question' in p ? p.question.content : null;
  }

  debugSettle(kind: 'correct' | 'wrong' | 'timeout'): boolean {
    const session = this.session;
    if (!session?.engine.config.isDebug) return false;
    const p = session.engine.phase;
    if (p.name !== 'ANSWERING') return false;
    const q = p.question;
    let r;
    if (kind === 'timeout') r = session.engine.debugForceTimeout(q.id);
    else {
      const wrong =
        q.answerMode === 'choice'
          ? (q.options.find((o) => o !== q.content) ?? q.content)
          : (q.content[0] === '9' ? '0' : '9') + q.content.slice(1);
      r = session.engine.submit({
        questionId: q.id,
        value: kind === 'correct' ? q.content : wrong,
      });
    }
    if (r.ok) this.onSettled(session, r.value);
    return r.ok;
  }

  // —— Flow ———————————————————————————————————————————————————————————————

  private invalidateAttempts(): void {
    this.generation += 1;
  }

  /** The session is the current one and no pause / resume / finish / restart … happened since. */
  private isCurrent(session: GameSession, generation: number): boolean {
    return !session.disposed && this.session === session && this.generation === generation;
  }

  /** Attempt still current AND the engine is in one of `phases` for the attempt's question. */
  private attemptLive(a: RoundAttempt, phases: readonly GamePhaseName[]): boolean {
    if (!this.isCurrent(a.session, a.generation)) return false;
    const p = a.session.engine.phase;
    return phases.includes(p.name) && 'question' in p && p.question.id === a.questionId;
  }

  /**
   * A renderer callback of the current attempt arrived, but the stage mounted a NEW renderer since
   * (remount): the old renderer's result is ignored and the round that lost its renderer is ended the
   * same way as before — practice pauses (voided round, resumable on the new stage), Classic stops
   * with `renderer-error`. Returns true when that happened.
   */
  private rendererReplaced(a: RoundAttempt): boolean {
    if (this.deps.getRenderer() === a.renderer) return false;
    this.invalidateAttempts();
    if (this.isPractice) this.pause('stage-resized');
    else this.interrupt('renderer-error');
    return true;
  }

  private scheduleCountdown(session: GameSession): void {
    const generation = this.generation;
    session.schedule(COUNTDOWN_STEP_MS, () => {
      if (!this.isCurrent(session, generation)) return;
      if (session.engine.phase.name !== 'COUNTDOWN') return;
      const r = session.engine.tickCountdown();
      if (!r.ok) return;
      this.publish();
      if (r.value.name === 'COUNTDOWN') this.scheduleCountdown(session);
      else if (r.value.name === 'READY') this.enterReady(session);
    });
  }

  private enterReady(session: GameSession): void {
    const phase = session.engine.phase;
    if (phase.name !== 'READY') return;
    const question = phase.question;
    this.invalidateAttempts(); // a new round = a new attempt
    this.input = '';
    this.noticeShowing = phase.modeSwitchNotice;
    this.publish();
    // Exactly one timing draw per READY, as before: the fixation length. The notice is fixed.
    const fixationMs = session.timingRandom.int(READY_MIN_MS, READY_MAX_MS);
    const renderer = this.deps.getRenderer();
    if (!renderer) {
      this.interrupt('renderer-error');
      return;
    }
    const attempt: RoundAttempt = {
      session,
      generation: this.generation,
      questionId: question.id,
      renderer,
    };
    // Measure during READY (fonts + layout), so motion starts with a stable width.
    const prepared = renderer.prepare(question.content);
    prepared.catch(() => undefined); // handled below; avoids an unhandled-rejection warning while waiting
    const startFixation = (then: () => void): void => {
      const fixation = () =>
        session.schedule(fixationMs, () => {
          if (this.attemptLive(attempt, ['READY'])) then();
        });
      if (!phase.modeSwitchNotice) {
        fixation();
        return;
      }
      // Notice first (fixed), then a separate fixation period; both bound to this attempt.
      session.schedule(MODE_SWITCH_NOTICE_MS, () => {
        if (!this.attemptLive(attempt, ['READY'])) return;
        this.noticeShowing = false;
        this.publish();
        fixation();
      });
    };
    startFixation(() => {
      prepared
        .then((size) => {
          if (!this.attemptLive(attempt, ['READY'])) return; // stale: no side effect at all
          if (this.rendererReplaced(attempt)) return;
          if (!session.engine.beginPlaying(question.id).ok) return;
          const plan = planMotion(question.motion, size);
          this.motion = {
            baseDurationMs: question.motion.baseDurationMs,
            plannedTravelMs: plan.travelDurationMs,
            actualTravelMs: null,
          };
          this.publish();
          const playback = renderer.play(plan);
          session.setPlayback(playback);
          return playback.done.then((outcome) => {
            session.clearPlaybackIfCurrent(playback); // ownership: never clears a newer playback
            if (!this.attemptLive(attempt, ['PLAYING'])) return; // stale completion / cancel / error
            if (this.rendererReplaced(attempt)) return;
            if (outcome.status === 'cancelled') return;
            if (outcome.status === 'error') {
              this.interrupt('renderer-error');
              return;
            }
            this.motion = {
              baseDurationMs: question.motion.baseDurationMs,
              plannedTravelMs: plan.travelDurationMs,
              actualTravelMs: outcome.actualTravelMs,
              ...outcome.diagnostics,
            };
            const opened = session.engine.openAnswer(question.id, outcome.actualTravelMs);
            if (!opened.ok) return;
            this.publish();
            this.scheduleDeadline(attempt, opened.value.deadline);
          });
        })
        .catch(() => {
          // Only a failure of the CURRENT attempt is a renderer error.
          if (!this.attemptLive(attempt, ['READY', 'PLAYING'])) return;
          if (this.rendererReplaced(attempt)) return;
          this.interrupt('renderer-error');
        });
    });
  }

  /** Fires at the deadline; if a timer fires early, the engine refuses and we re-arm for the remainder. */
  private scheduleDeadline(attempt: RoundAttempt, deadline: number): void {
    if (!Number.isFinite(deadline)) return; // practice without a timer: no deadline, no timer
    const { session } = attempt;
    const remaining = Math.max(0, deadline - this.deps.clock.now());
    session.schedule(remaining, () => {
      if (!this.attemptLive(attempt, ['ANSWERING'])) return;
      const r = session.engine.timeout(attempt.questionId);
      if (r.ok) this.onSettled(session, r.value);
      else if (r.reason === 'deadline-not-reached') this.scheduleDeadline(attempt, deadline);
    });
  }

  private onSettled(session: GameSession, answer: AnswerResult): void {
    this.input = '';
    if (answer.final) this.commit(session); // completion is locked & saved before any feedback is shown
    this.publish();
    const generation = this.generation;
    session.schedule(FEEDBACK_MS, () => {
      if (!this.isCurrent(session, generation)) return; // paused / finished / restarted meanwhile
      const p = session.engine.phase;
      if (p.name !== 'FEEDBACK' || p.question.id !== answer.questionId) return;
      const r = session.engine.advance(answer.questionId);
      if (!r.ok) return;
      if (r.value.name === 'READY') this.enterReady(session);
      else if (r.value.name === 'COMPLETED') this.present(session);
    });
  }

  /**
   * Game completed: persist exactly once (idempotent; debug sessions are never stored).
   *
   * The result is immutable once locked by the engine. A synchronous sink sets the outcome at once; an
   * asynchronous one shows `pending` and publishes the outcome when it arrives — but only while this
   * session is still the current one (a restart never shows an old session's outcome, and never
   * cancels its save). The result screen is shown immediately either way.
   */
  private commit(session: GameSession): void {
    if (session.committed) return;
    const result = session.engine.result;
    if (!result) return;
    session.committed = true;
    let pending: SaveOutcome | PromiseLike<SaveOutcome>;
    if (result.isDebug) {
      // Debug runs (Classic AND practice) never reach a repository.
      if (result.mode === 'practice' && session.engine.config.practice)
        this.practiceSummary = buildPracticeSummary({
          result,
          answers: session.engine.answerLog,
          config: session.engine.config.practice,
          pausedMs: session.engine.pausedMs,
          endedBy: session.engine.completedBy ?? 'player',
        });
      this.save = { status: 'skipped-debug' };
      return;
    }
    if (result.mode === 'practice') {
      // Practice never reaches the Classic repository.
      const config = session.engine.config.practice;
      if (!config) return;
      this.practiceSummary = buildPracticeSummary({
        result,
        answers: session.engine.answerLog,
        config,
        pausedMs: session.engine.pausedMs,
        endedBy: session.engine.completedBy ?? 'player',
      });
      if (this.practiceSummary.rounds === 0 || !this.deps.practiceRepository) {
        this.save = { status: 'not-saved' };
        return;
      }
      pending = safeSave(() =>
        this.deps.practiceRepository!.save(this.practiceSummary!, session.saveTicket),
      );
    } else pending = safeSave(() => this.deps.repository.save(result, session.saveTicket));

    if (!isThenable(pending)) {
      this.save = pending;
      return;
    }
    this.save = { status: 'pending' };
    session.saveDone = Promise.resolve(pending)
      .then(
        (o) => o,
        (): SaveOutcome => ({ status: 'failed', error: 'unknown' }),
      )
      .then((outcome) => {
        session.saveOutcome = outcome;
        if (this.session !== session) return outcome; // an old session never updates a newer screen
        this.save = outcome;
        this.publish();
        return outcome;
      });
  }

  /** Result presentation: FEEDBACK(final) / COMPLETED → GAME_OVER. */
  private present(session: GameSession): void {
    this.commit(session);
    const engine = session.engine;
    const p = engine.phase;
    if (p.name === 'FEEDBACK') engine.advance(p.question.id);
    engine.markPresented();
    this.invalidateAttempts();
    session.dispose();
    this.deps.getRenderer()?.clear();
    this.publish();
  }

  private abandonCurrent(reason: InterruptionReason): void {
    const session = this.session;
    if (!session) return;
    this.invalidateAttempts();
    if (session.engine.isCompleted) this.present(session);
    else if (ACTIVE_PHASES.has(session.engine.phase.name) || session.engine.phase.name === 'IDLE')
      session.engine.interrupt(reason);
    session.dispose();
    this.deps.getRenderer()?.clear();
  }

  // —— Snapshot ———————————————————————————————————————————————————————————

  private publish(): void {
    this.snapshot = this.buildSnapshot();
    for (const l of [...this.listeners]) l(this.snapshot);
  }

  private buildSnapshot(): GameSnapshot {
    const session = this.session;
    if (!session) return EMPTY_SNAPSHOT;
    const engine = session.engine;
    const p = engine.phase;
    const q = 'question' in p ? p.question : null;
    const answering = p.name === 'ANSWERING' ? p : null;
    const practiceConfig = engine.config.practice ?? null;
    return Object.freeze({
      sessionId: session.id,
      mode: engine.config.mode,
      isDebug: engine.config.isDebug,
      seed: engine.config.seed,
      phase: p.name,
      countdown: p.name === 'COUNTDOWN' ? p.remaining : null,
      question: q ? toView(q) : null,
      modeSwitchNotice: p.name === 'READY' && p.modeSwitchNotice,
      readyStage:
        p.name === 'READY'
          ? p.modeSwitchNotice && this.noticeShowing
            ? 'notice'
            : 'fixation'
          : null,
      answerWindow: answering
        ? { openedAt: answering.openedAt, deadline: answering.deadline }
        : null,
      input: this.input,
      canSubmitInput:
        answering !== null &&
        answering.question.answerMode === 'input' &&
        validateAnswer(answering.question, this.input).valid,
      feedback: p.name === 'FEEDBACK' ? p.answer : null,
      stats: engine.statistics,
      result: p.name === 'COMPLETED' || p.name === 'GAME_OVER' ? p.result : null,
      save: this.save,
      interruption: p.name === 'INTERRUPTED' ? p.reason : null,
      motion: this.motion,
      answerLog: p.name === 'COMPLETED' || p.name === 'GAME_OVER' ? engine.answerLog : null,
      practice:
        engine.config.mode === 'practice' && practiceConfig
          ? {
              config: practiceConfig,
              pauseReason: p.name === 'PAUSED' ? p.reason : null,
              summary:
                p.name === 'COMPLETED' || p.name === 'GAME_OVER' ? this.practiceSummary : null,
            }
          : null,
    });
  }
}

function isThenable<T>(v: T | PromiseLike<T>): v is PromiseLike<T> {
  return typeof (v as PromiseLike<T> | null)?.then === 'function';
}

/** A sink that throws synchronously is a failed save, never an exception in the game loop. */
function safeSave(
  save: () => SaveOutcome | PromiseLike<SaveOutcome>,
): SaveOutcome | PromiseLike<SaveOutcome> {
  try {
    return save();
  } catch {
    return { status: 'failed', error: 'unknown' };
  }
}

function toView(q: Question): QuestionView {
  return {
    id: q.id,
    index: q.index,
    level: q.level,
    answerMode: q.answerMode,
    digits: q.digits,
    options: q.answerMode === 'choice' ? q.options : null,
    baseDurationMs: q.motion.baseDurationMs,
    answerTimeMs: q.answerTimeMs,
  };
}
