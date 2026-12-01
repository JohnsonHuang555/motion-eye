'use client';
/**
 * The 1000×600 logical stage, scaled uniformly to its displayed width (overflow hidden).
 * Owns the Phase 2A DOM renderer and the stage-observation handle; motion is applied by the renderer
 * via transform — never via React state. The displayed size depends only on the viewport (see
 * game-screen.tsx), never on the game phase, so phase changes cannot trigger the resize policy.
 * Visuals: Prototype V1.1 `.stage` (clean background, corner ticks, centre fixation mark).
 */
import { useEffect, useRef } from 'react';
import { useI18n } from '@/i18n/i18n-provider';
import { STAGE_WIDTH } from '../domain/difficulty';
import { createBrowserClock } from '../infrastructure/clock/browser-clock';
import { createDomRenderer } from '../infrastructure/renderer/dom-renderer';
import {
  documentFontLoader,
  TARGET_FALLBACK_FAMILY,
  TARGET_FONT,
  TARGET_PRIMARY_FAMILY,
} from '../infrastructure/renderer/target-font';
import { CountdownOverlay } from './countdown-overlay';
import { FeedbackOverlay } from './feedback-overlay';
import { useGame, useGameSnapshot } from './game-context';
import { ReadyOverlay } from './ready-overlay';
import { StageFrame } from './stage-frame';

export function GameStage() {
  const { rendererRef, commands } = useGame();
  const { t } = useI18n();
  const frameRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const phase = useGameSnapshot((s) => s.phase);
  const showFixation = useGameSnapshot((s) => s.phase === 'READY' && !s.modeSwitchNotice);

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
    <StageFrame
      frameRef={frameRef}
      layerRef={layerRef}
      targetRef={targetRef}
      showFixation={showFixation}
      label={t('stage.label')}
      phase={phase}
    >
      <CountdownOverlay />
      <ReadyOverlay />
      <FeedbackOverlay />
    </StageFrame>
  );
}
