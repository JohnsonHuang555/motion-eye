'use client';
/**
 * The 1000×600 logical stage, scaled uniformly to its displayed width (overflow hidden).
 * Owns the DOM renderer; motion is applied by the renderer via transform — never via React state.
 */
import { useEffect, useRef } from 'react';
import { STAGE_HEIGHT, STAGE_WIDTH } from '../domain/difficulty';
import { createDomRenderer } from '../infrastructure/renderer/dom-renderer';
import {
  documentFontLoader,
  TARGET_FALLBACK_FAMILY,
  TARGET_PRIMARY_FAMILY,
} from '../infrastructure/renderer/target-font';
import { createBrowserClock } from '../infrastructure/clock/browser-clock';
import { useGame, useGameSnapshot } from './game-context';
import { StageOverlay } from './stage-overlay';

export const TARGET_FONT = '700 112px "JetBrains Mono Variable"';

export function GameStage() {
  const { rendererRef, commands } = useGame();
  const frameRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const phase = useGameSnapshot((s) => s.phase);

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    const clock = createBrowserClock();
    const renderer = createDomRenderer({
      target,
      frames: clock,
      font: {
        loader: documentFontLoader(TARGET_FONT),
        schedule: (ms, cb) => clock.schedule(ms, cb),
        primaryFamily: TARGET_PRIMARY_FAMILY,
        fallbackFamily: TARGET_FALLBACK_FAMILY,
      },
    });
    // The stage may mount after the session started: prepare the font for it right away.
    renderer.beginSession();
    rendererRef.current = renderer;
    return () => {
      if (rendererRef.current === renderer) rendererRef.current = null;
      renderer.dispose();
    };
  }, [rendererRef]);

  useEffect(() => {
    const frame = frameRef.current;
    const layer = layerRef.current;
    if (!frame || !layer) return;
    const portrait = window.matchMedia('(orientation: portrait)');
    const stage = commands.attachStage();
    const report = () => {
      const width = frame.clientWidth;
      if (!width) return;
      layer.style.transform = `scale(${width / STAGE_WIDTH})`;
      stage.report({
        width,
        height: frame.clientHeight,
        orientation: portrait.matches ? 'portrait' : 'landscape',
      });
    };
    const ro = new ResizeObserver(report);
    ro.observe(frame);
    portrait.addEventListener('change', report);
    report();
    return () => {
      ro.disconnect();
      portrait.removeEventListener('change', report);
      stage.detach();
    };
  }, [commands]);

  return (
    <div
      ref={frameRef}
      data-testid="stage"
      data-phase={phase}
      className="border-border bg-stage relative mx-auto aspect-[5/3] w-full max-w-[max(320px,calc((100svh-23rem)*5/3))] overflow-hidden rounded-2xl border"
    >
      <div
        ref={layerRef}
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT }}
      >
        <div
          ref={targetRef}
          data-testid="target"
          aria-hidden="true"
          className="text-text absolute top-0 left-0 font-mono leading-none font-bold whitespace-nowrap will-change-transform"
          style={{
            fontSize: 112,
            padding: '6px 4px',
            visibility: 'hidden',
            fontVariantNumeric: 'tabular-nums',
          }}
        />
      </div>
      <StageOverlay />
    </div>
  );
}
