/**
 * DOM Renderer — moves one text node with `translate3d` inside a logical 1000×600 layer.
 * Position is computed from elapsed rAF time (sampleMotion), never from per-frame steps,
 * so 60/120/144 Hz and dropped frames all yield the same speed. React is never re-rendered per frame.
 * The target font is fixed per session by the Target Font Policy (see target-font.ts) before measuring.
 */
import { sampleMotion } from '../../domain/motion';
import { FRAME_GAP_BUCKETS_MS, LONG_FRAME_MS } from '../../domain/types';
import type {
  Cancel,
  FrameScheduler,
  MotionPlan,
  Playback,
  PlaybackDiagnostics,
  PlaybackOutcome,
  Renderer,
  TargetSize,
} from '../../domain/types';
import { decideFont } from './target-font';
import type { FontChoice, FontDecision, TargetFontConfig } from './target-font';

export interface DomRendererOptions {
  /** The moving element, positioned at (0,0) inside the logical stage layer. */
  readonly target: HTMLElement;
  readonly frames: FrameScheduler;
  /** Target font policy. Without it the element's CSS font is used as-is (`unmanaged`). */
  readonly font?: TargetFontConfig;
  /** Override for environments without layout (jsdom). Defaults to offsetWidth/offsetHeight. */
  readonly measure?: (el: HTMLElement) => TargetSize;
}

const defaultMeasure = (el: HTMLElement): TargetSize => ({
  width: el.offsetWidth,
  height: el.offsetHeight,
});

export function createDomRenderer(options: DomRendererOptions): Renderer {
  const { target, frames } = options;
  const measure = options.measure ?? defaultMeasure;
  let active: { cancel: Cancel; finish: (o: PlaybackOutcome) => void } | null = null;
  let disposed = false;
  // Font policy state: one decision per session; `generation` invalidates stale decisions.
  let generation = 0;
  let fontChoice: FontChoice | null = null;
  let decision: { generation: number; decision: FontDecision } | null = null;
  // Review P1-03: every prepare / clear / new session bumps this; a prepare that resumes after an await
  // with an older token is stale and must not touch the DOM, the font state or the measurement.
  let prepareToken = 0;

  const startDecision = () => {
    if (!options.font || fontChoice !== null || decision) return;
    decision = { generation, decision: decideFont(options.font) };
  };
  const resetFont = () => {
    generation += 1;
    decision?.decision.cancel();
    decision = null;
    fontChoice = null;
  };
  const applyFont = (choice: FontChoice) => {
    if (!options.font) return;
    target.style.fontFamily =
      choice === 'primary' ? options.font.primaryFamily : options.font.fallbackFamily;
  };

  const hide = () => {
    target.style.visibility = 'hidden';
    target.style.transform = 'translate3d(-10000px, 0, 0)';
  };
  hide();

  return {
    beginSession() {
      if (disposed) return;
      prepareToken += 1;
      resetFont();
      startDecision(); // prepare the digit font during the countdown
    },

    async prepare(content: string): Promise<TargetSize> {
      if (disposed) throw new Error('renderer disposed');
      const token = ++prepareToken;
      hide();
      target.textContent = content;
      if (options.font) {
        if (fontChoice === null) {
          startDecision();
          const pending = decision;
          if (!pending) throw new Error('font decision unavailable');
          const choice = await pending.decision.promise;
          // A newer session (or dispose) started meanwhile: this result is stale.
          if (disposed || pending.generation !== generation) throw new Error('stale font decision');
          // A newer prepare / clear happened while waiting: this attempt is stale (font state is left
          // to the current attempt, which awaits the same per-session decision).
          if (token !== prepareToken) throw new Error('stale prepare');
          fontChoice = choice;
          decision = null;
        }
        applyFont(fontChoice); // fixed for the whole session — never swapped mid-flight
      }
      if (disposed) throw new Error('renderer disposed');
      if (token !== prepareToken) throw new Error('stale prepare');
      const size = measure(target); // forces layout with the chosen font
      if (!(size.width > 0) || !(size.height > 0)) throw new Error('target has no measurable size');
      return size;
    },

    play(plan: MotionPlan): Playback {
      if (disposed)
        return {
          done: Promise.resolve({ status: 'error', message: 'renderer disposed' }),
          cancel: () => undefined,
        };
      active?.cancel();
      let cancelFrame: Cancel | null = null;
      let settled = false;
      let resolveDone: (o: PlaybackOutcome) => void = () => undefined;
      const done = new Promise<PlaybackOutcome>((r) => (resolveDone = r));
      const finish = (o: PlaybackOutcome) => {
        if (settled) return;
        settled = true;
        cancelFrame?.();
        cancelFrame = null;
        hide();
        target.textContent = ''; // the answer must not remain in the DOM after the pass
        if (active?.finish === finish) active = null;
        resolveDone(o);
      };

      const font: PlaybackDiagnostics['font'] = options.font
        ? (fontChoice ?? 'fallback')
        : 'unmanaged';
      let t0: number | null = null;
      let last = 0;
      let frameCount = 0;
      let maxGap = 0;
      // Bounded diagnostics: a fixed-size histogram, never a per-frame log.
      const histogram = new Array<number>(FRAME_GAP_BUCKETS_MS.length + 1).fill(0);
      let longFrames = 0;
      const y = plan.y.toFixed(2);
      const step = (frameTime: number) => {
        try {
          if (settled) return;
          if (t0 === null) {
            t0 = frameTime;
            last = frameTime;
            target.style.visibility = 'visible';
          }
          // Timestamps are treated as monotonic: a (buggy) earlier timestamp never yields a
          // negative gap or moves the target backwards.
          const now = Math.max(last, frameTime);
          const gap = now - last;
          if (gap > maxGap) maxGap = gap;
          if (frameCount > 0) {
            const b = FRAME_GAP_BUCKETS_MS.findIndex((ub) => gap <= ub);
            histogram[b === -1 ? FRAME_GAP_BUCKETS_MS.length : b]! += 1;
            if (gap > LONG_FRAME_MS) longFrames += 1;
          }
          last = now;
          frameCount += 1;
          const elapsed = now - t0;
          const sample = sampleMotion(plan, elapsed);
          target.style.transform = `translate3d(${sample.x.toFixed(2)}px, ${y}px, 0)`;
          if (sample.done) {
            finish({
              status: 'completed',
              actualTravelMs: elapsed,
              diagnostics: {
                frames: frameCount,
                maxFrameGapMs: maxGap,
                meanFrameGapMs: frameCount > 1 ? elapsed / (frameCount - 1) : 0,
                font,
                gapHistogram: histogram,
                longFrames,
                durationErrorMs: elapsed - plan.travelDurationMs,
              },
            });
          } else {
            cancelFrame = frames.request(step);
          }
        } catch (err) {
          finish({ status: 'error', message: err instanceof Error ? err.message : String(err) });
        }
      };
      target.style.transform = `translate3d(${plan.startX}px, ${y}px, 0)`;
      cancelFrame = frames.request(step);
      const cancel = () => finish({ status: 'cancelled' });
      active = { cancel, finish };
      return { done, cancel };
    },

    clear() {
      prepareToken += 1;
      active?.cancel();
      hide();
      target.textContent = '';
    },

    dispose() {
      if (disposed) return;
      prepareToken += 1;
      resetFont(); // releases the font timeout; late results are ignored
      active?.cancel();
      hide();
      target.textContent = '';
      disposed = true;
    },
  };
}
