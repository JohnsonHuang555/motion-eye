'use client';
/**
 * Presentational stage frame shared by the game and the tutorial: 5:3 box, logical 1000×600 layer,
 * corner ticks, centre fixation mark and the (renderer-driven) target element.
 */
import type { ReactNode, RefObject } from 'react';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../domain/difficulty';

export function StageFrame({
  frameRef,
  layerRef,
  targetRef,
  showFixation,
  label,
  phase,
  children,
}: {
  frameRef: RefObject<HTMLElement | null>;
  layerRef: RefObject<HTMLDivElement | null>;
  targetRef: RefObject<HTMLDivElement | null>;
  showFixation: boolean;
  label: string;
  phase: string;
  children?: ReactNode;
}) {
  return (
    // A labelled region (not role="img"): the stage hosts interactive children (tutorial card,
    // overlays with live status) that must stay in the accessibility tree. Purely visual parts
    // (ticks, fixation mark, the moving target) are aria-hidden individually.
    <section
      ref={frameRef}
      data-testid="stage"
      data-stage-standard=""
      data-phase={phase}
      aria-label={label}
      className="border-border-2 bg-stage phone:w-full phone:rounded-[14px] @container/stage relative aspect-[5/3] w-[min(100cqw,calc(100cqh*5/3))] overflow-hidden rounded-[18px] border"
    >
      <div
        ref={layerRef}
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }}
      >
        {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
          <i
            key={c}
            aria-hidden="true"
            className={
              'border-stage-tick absolute size-[22px] border-0 border-solid ' +
              {
                tl: 'top-3.5 left-3.5 border-t-2 border-l-2',
                tr: 'top-3.5 right-3.5 border-t-2 border-r-2',
                bl: 'bottom-3.5 left-3.5 border-b-2 border-l-2',
                br: 'right-3.5 bottom-3.5 border-r-2 border-b-2',
              }[c]
            }
          />
        ))}
        <div
          data-testid="fixation"
          data-visible={showFixation}
          aria-hidden="true"
          className={
            'absolute top-[300px] left-[500px] -mt-[22px] -ml-[22px] size-11 transition-opacity duration-(--dur) ' +
            (showFixation ? 'opacity-100' : 'opacity-0')
          }
        >
          <span className="bg-primary absolute top-1 left-[21px] h-9 w-0.5 rounded-[2px]" />
          <span className="bg-primary absolute top-[21px] left-1 h-0.5 w-9 rounded-[2px]" />
          <span className="border-primary bg-bg absolute top-[17px] left-[17px] size-2.5 rounded-full border-2" />
        </div>
        <div
          ref={targetRef}
          data-testid="target"
          aria-hidden="true"
          className="text-text absolute top-0 left-0 font-mono leading-none font-bold tracking-[.02em] whitespace-nowrap will-change-transform"
          style={{
            fontSize: 112,
            padding: '6px 4px',
            visibility: 'hidden',
            fontVariantNumeric: 'tabular-nums lining-nums',
          }}
        />
      </div>
      {children}
    </section>
  );
}

/** Keeps the logical layer scaled to the frame's displayed width. Returns a cleanup function. */
export function scaleLayerToFrame(
  frame: HTMLElement,
  layer: HTMLDivElement,
  onResize?: (width: number, height: number) => void,
): () => void {
  const apply = () => {
    const width = frame.clientWidth;
    if (!width) return;
    layer.style.transform = `scale(${width / STAGE_WIDTH})`;
    onResize?.(width, frame.clientHeight);
  };
  const ro = new ResizeObserver(apply);
  ro.observe(frame);
  apply();
  return () => ro.disconnect();
}
