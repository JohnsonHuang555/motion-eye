/**
 * DOM Renderer — moves one text node with `translate3d` inside a logical 1000×600 layer.
 * Position is computed from elapsed rAF time (sampleMotion), never from per-frame steps,
 * so 60/120/144 Hz and dropped frames all yield the same speed. React is never re-rendered per frame.
 */
import { sampleMotion } from '../../domain/motion';
import type {
  Cancel,
  FrameScheduler,
  MotionPlan,
  Playback,
  PlaybackOutcome,
  Renderer,
  TargetSize,
} from '../../domain/types';

export interface DomRendererOptions {
  /** The moving element, positioned at (0,0) inside the logical stage layer. */
  readonly target: HTMLElement;
  readonly frames: FrameScheduler;
  /** Waits until the target font can be rendered (avoids width changes mid-flight). */
  readonly fontsReady?: (content: string) => Promise<void>;
  /** Override for environments without layout (jsdom). Defaults to offsetWidth/offsetHeight. */
  readonly measure?: (el: HTMLElement) => TargetSize;
}

const FONT_TIMEOUT_MS = 2000;

export function documentFontsReady(fontSpec: string): (content: string) => Promise<void> {
  return async (content) => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts) return;
    const load = fonts
      .load(fontSpec, content)
      .then(() => fonts.ready)
      .then(() => undefined);
    const cap = new Promise<void>((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS));
    await Promise.race([load, cap]).catch(() => undefined);
  };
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

  const hide = () => {
    target.style.visibility = 'hidden';
    target.style.transform = 'translate3d(-10000px, 0, 0)';
  };
  hide();

  return {
    async prepare(content: string): Promise<TargetSize> {
      if (disposed) throw new Error('renderer disposed');
      hide();
      target.textContent = content;
      await options.fontsReady?.(content);
      if (disposed) throw new Error('renderer disposed');
      const size = measure(target); // forces layout after fonts are ready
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

      let t0: number | null = null;
      let last = 0;
      let frameCount = 0;
      let maxGap = 0;
      const y = plan.y.toFixed(2);
      const step = (frameTime: number) => {
        try {
          if (settled) return;
          if (t0 === null) {
            t0 = frameTime;
            last = frameTime;
            target.style.visibility = 'visible';
          }
          const gap = frameTime - last;
          if (gap > maxGap) maxGap = gap;
          last = frameTime;
          frameCount += 1;
          const sample = sampleMotion(plan, frameTime - t0);
          target.style.transform = `translate3d(${sample.x.toFixed(2)}px, ${y}px, 0)`;
          if (sample.done) {
            const actual = frameTime - t0;
            finish({
              status: 'completed',
              actualTravelMs: actual,
              diagnostics: {
                frames: frameCount,
                maxFrameGapMs: maxGap,
                meanFrameGapMs: frameCount > 1 ? actual / (frameCount - 1) : 0,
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
      active?.cancel();
      hide();
      target.textContent = '';
    },

    dispose() {
      if (disposed) return;
      active?.cancel();
      hide();
      target.textContent = '';
      disposed = true;
    },
  };
}
