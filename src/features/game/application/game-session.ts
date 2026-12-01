/**
 * GameSession — one run: the engine plus every resource bound to it.
 * All timers / frames / playbacks scheduled through the session are cancelled together,
 * and callbacks of a disposed session are dropped (they can never touch a newer session).
 */
import { GameEngine } from '../domain/game-engine';
import { createRandom } from '../domain/random';
import type {
  Cancel,
  Clock,
  GameConfig,
  Playback,
  RandomSource,
  SaveOutcome,
  SessionId,
} from '../domain/types';

export class GameSession {
  readonly id: SessionId;
  readonly engine: GameEngine;
  /** Separate stream for non-content timing (ready delay) so it never shifts question generation. */
  readonly timingRandom: RandomSource;
  private readonly clock: Clock;
  private readonly cancels = new Set<Cancel>();
  private playback: Playback | null = null;
  private disposedFlag = false;
  committed = false;
  /** Value of the sink's `openTicket()` taken when the run started (Phase 2D-1). */
  saveTicket: unknown = undefined;
  /** Settles when an asynchronous save finished (tests / diagnostics). */
  saveDone: Promise<SaveOutcome | undefined> | null = null;
  saveOutcome: SaveOutcome | null = null;

  constructor(id: SessionId, config: GameConfig, clock: Clock) {
    this.id = id;
    this.clock = clock;
    this.engine = new GameEngine({
      sessionId: id,
      config,
      clock,
      random: createRandom(config.seed),
    });
    this.timingRandom = createRandom((config.seed ^ 0x9e3779b9) >>> 0);
  }

  get disposed(): boolean {
    return this.disposedFlag;
  }

  /** Schedules a callback bound to this session; dropped if the session is disposed first. */
  schedule(delayMs: number, callback: () => void): Cancel {
    if (this.disposedFlag) return () => undefined;
    let cancelled = false;
    const cancelTimer = this.clock.schedule(delayMs, () => {
      this.cancels.delete(cancel);
      if (cancelled || this.disposedFlag) return;
      callback();
    });
    const cancel: Cancel = () => {
      cancelled = true;
      cancelTimer();
      this.cancels.delete(cancel);
    };
    this.cancels.add(cancel);
    return cancel;
  }

  /** The playback of the current round attempt (owned by this session until it ends). */
  setPlayback(p: Playback): void {
    this.playback = p;
  }

  /**
   * Playback ownership (Review P1-03): only the playback that is still the current one may clear the
   * reference — a late callback of an older playback can never drop (or cancel) a newer one.
   */
  clearPlaybackIfCurrent(p: Playback): void {
    if (this.playback === p) this.playback = null;
  }

  get currentPlayback(): Playback | null {
    return this.playback;
  }

  cancelPlayback(): void {
    this.playback?.cancel();
    this.playback = null;
  }

  /** Practice pause: cancels every pending timer and the playback; the session stays usable. */
  cancelPending(): void {
    for (const c of [...this.cancels]) c();
    this.cancels.clear();
    this.cancelPlayback();
  }

  get pendingTimers(): number {
    return this.cancels.size;
  }

  dispose(): void {
    if (this.disposedFlag) return;
    this.disposedFlag = true;
    for (const c of [...this.cancels]) c();
    this.cancels.clear();
    this.cancelPlayback();
  }
}
