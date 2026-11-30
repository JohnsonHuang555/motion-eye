/**
 * Deterministic Clock + FrameScheduler for tests. Time only moves when the test advances it.
 * Not imported by production code.
 */
import type { Cancel, Clock, FrameScheduler, MonotonicMs } from '../domain/types';

interface Timer {
  id: number;
  at: number;
  callback: () => void;
}

export class ManualClock implements Clock, FrameScheduler {
  private t: number;
  private wallBase: number;
  private timers: Timer[] = [];
  private frames: { id: number; callback: (t: MonotonicMs) => void }[] = [];
  private seq = 0;
  /** Simulates timers that fire early (some browsers clamp/round). */
  earlyFireMs = 0;

  constructor(start = 1000, wallBase = Date.UTC(2026, 10, 30, 12, 0, 0)) {
    this.t = start;
    this.wallBase = wallBase - start;
  }

  now(): MonotonicMs {
    return this.t;
  }
  wallNow(): number {
    return this.wallBase + this.t;
  }

  schedule(delayMs: number, callback: () => void): Cancel {
    const id = ++this.seq;
    this.timers.push({ id, at: this.t + Math.max(0, delayMs) - this.earlyFireMs, callback });
    return () => {
      this.timers = this.timers.filter((x) => x.id !== id);
    };
  }

  request(callback: (frameTime: MonotonicMs) => void): Cancel {
    const id = ++this.seq;
    this.frames.push({ id, callback });
    return () => {
      this.frames = this.frames.filter((x) => x.id !== id);
    };
  }

  get pendingTimers(): number {
    return this.timers.length;
  }
  get pendingFrames(): number {
    return this.frames.length;
  }

  /** Advance time, firing due timers in order (timers scheduled during the advance also run). */
  advance(ms: number): void {
    const target = this.t + ms;
    for (let guard = 0; guard < 100_000; guard++) {
      const due = this.timers
        .filter((x) => x.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x.id !== due.id);
      this.t = Math.max(this.t, due.at);
      due.callback();
    }
    this.t = target;
  }

  /** Set time without firing anything (simulates a stalled event loop). */
  jump(ms: number): void {
    this.t += ms;
  }

  /** Advance by `ms` and deliver one animation frame at the new time. */
  frame(ms: number): void {
    this.advance(ms);
    const batch = this.frames;
    this.frames = [];
    for (const f of batch) f.callback(this.t);
  }

  /** Deliver pending animation frames with an arbitrary timestamp (e.g. a non-monotonic one). */
  frameAt(frameTime: MonotonicMs): void {
    const batch = this.frames;
    this.frames = [];
    for (const f of batch) f.callback(frameTime);
  }

  /** Run frames at a fixed interval until no frames are requested or `maxMs` elapses. */
  runFrames(intervalMs: number, maxMs = 60_000): number {
    let n = 0;
    for (let elapsed = 0; elapsed < maxMs && this.frames.length > 0; elapsed += intervalMs) {
      this.frame(intervalMs);
      n++;
    }
    return n;
  }
}
