/** Shared test rig: controller + real DOM renderer (jsdom) + manual clock + in-memory storage. */
import { GameController } from '../application/game-controller';
import type {
  GameSnapshot,
  PracticeSink,
  RecordSink,
  StartOptions,
} from '../application/game-controller';
import { createDomRenderer } from '../infrastructure/renderer/dom-renderer';
import { createLocalStorageRepository } from '../infrastructure/storage/local-storage-repository';
import type { StorageLike } from '../infrastructure/storage/local-storage-repository';
import { ManualClock } from './manual-clock';

export class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.has(k) ? (this.data.get(k) ?? null) : null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
}

/** jsdom has no layout: approximate the monospace target (≈70 logical px per digit). */
export const fakeMeasure = (el: HTMLElement) => ({
  width: (el.textContent ?? '').length * 70 + 8,
  height: 124,
});

export function createRig(
  opts: {
    storage?: StorageLike;
    frameMs?: number;
    practiceRepository?: PracticeSink;
    /** Overrides the Classic sink (e.g. an asynchronous one — Phase 2D-1). */
    repository?: RecordSink;
  } = {},
) {
  const clock = new ManualClock();
  const target = document.createElement('div');
  document.body.appendChild(target);
  const renderer = createDomRenderer({ target, frames: clock, measure: fakeMeasure });
  const storage = opts.storage ?? new MemoryStorage();
  const repository = createLocalStorageRepository(() => storage);
  let ids = 0;
  const controller = new GameController({
    clock,
    repository: opts.repository ?? repository,
    getRenderer: () => renderer,
    createSessionId: () => `session-${++ids}`,
    createSeed: () => 4242,
    ...(opts.practiceRepository ? { practiceRepository: opts.practiceRepository } : {}),
  });
  const snapshots: GameSnapshot[] = [];
  controller.subscribe((s) => snapshots.push(s));
  const frameMs = opts.frameMs ?? 1000 / 60;

  const snap = () => controller.getSnapshot();
  /** Advance time in frame-sized steps, delivering animation frames, until `pred` holds. */
  const until = (pred: (s: GameSnapshot) => boolean, maxMs = 60_000): void => {
    for (let t = 0; t < maxMs; t += frameMs) {
      if (pred(snap())) return;
      clock.frame(frameMs);
    }
    throw new Error(`condition not reached within ${maxMs}ms (phase ${snap().phase})`);
  };
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  /** Async variant: lets renderer promises resolve between steps. */
  let lastSeen = '';
  const untilAsync = async (pred: (s: GameSnapshot) => boolean, maxMs = 60_000): Promise<void> => {
    for (let t = 0; t < maxMs; t += frameMs) {
      await flush();
      if (target.textContent) lastSeen = target.textContent;
      if (pred(snap())) return;
      clock.frame(frameMs);
      if (target.textContent) lastSeen = target.textContent;
    }
    await flush();
    if (!pred(snap()))
      throw new Error(`condition not reached within ${maxMs}ms (phase ${snap().phase})`);
  };
  const toAnswering = () => untilAsync((s) => s.phase === 'ANSWERING');
  const start = (o: StartOptions = {}) => controller.start({ seed: 7, ...o });
  /** What a player saw: the text the renderer moved across the stage (like the E2E tests). */
  const seen = () => lastSeen;
  return {
    clock,
    controller,
    renderer,
    target,
    storage,
    repository,
    snapshots,
    snap,
    until,
    untilAsync,
    toAnswering,
    start,
    seen,
    flush,
  };
}
