/**
 * Motion math (pure). Speed definition (GBS v0.1):
 *   velocity       = stageWidth / baseDuration                 (same for every content length)
 *   travelDuration = (stageWidth + targetWidth) / velocity      (fully off-stage → fully off-stage)
 * Positions are computed from elapsed time, never from frame counts or per-frame steps.
 */
import { STAGE_HEIGHT, STAGE_VERTICAL_MARGIN, STAGE_WIDTH } from './difficulty';
import type { MotionPlan, MotionSpec, TargetSize } from './types';

export interface StageSize {
  readonly width: number;
  readonly height: number;
  readonly verticalMargin: number;
}

export const DEFAULT_STAGE: StageSize = {
  width: STAGE_WIDTH,
  height: STAGE_HEIGHT,
  verticalMargin: STAGE_VERTICAL_MARGIN,
};

export function velocityFor(baseDurationMs: number, stageWidth = STAGE_WIDTH): number {
  if (!(baseDurationMs > 0)) throw new RangeError('baseDurationMs must be > 0');
  return stageWidth / baseDurationMs;
}

export function travelDurationMs(
  baseDurationMs: number,
  targetWidth: number,
  stageWidth = STAGE_WIDTH,
): number {
  return (stageWidth + targetWidth) / velocityFor(baseDurationMs, stageWidth);
}

/** Top y that keeps the target fully inside the safe band (never clipped top/bottom). */
export function targetTop(
  yRatio: number,
  targetHeight: number,
  stage: StageSize = DEFAULT_STAGE,
): number {
  const minY = stage.verticalMargin;
  const maxY = stage.height - stage.verticalMargin - targetHeight;
  if (maxY <= minY) return Math.max(0, (stage.height - targetHeight) / 2); // target taller than the band: centre it
  const r = Math.min(1, Math.max(0, yRatio));
  return minY + r * (maxY - minY);
}

export function planMotion(
  motion: MotionSpec,
  target: TargetSize,
  stage: StageSize = DEFAULT_STAGE,
): MotionPlan {
  const velocity = velocityFor(motion.baseDurationMs, stage.width);
  const distance = stage.width + target.width;
  const startX = motion.direction === 'ltr' ? -target.width : stage.width;
  const endX = motion.direction === 'ltr' ? stage.width : -target.width;
  return {
    startX,
    endX,
    y: targetTop(motion.yRatio, target.height, stage),
    velocity,
    distance,
    travelDurationMs: distance / velocity,
    direction: motion.direction,
  };
}

export interface MotionSample {
  readonly x: number;
  readonly progress: number;
  readonly done: boolean;
}

/** Position after `elapsedMs` of motion. Frame-rate independent by construction. */
export function sampleMotion(plan: MotionPlan, elapsedMs: number): MotionSample {
  const travelled = Math.min(plan.distance, Math.max(0, elapsedMs) * plan.velocity);
  const x = plan.direction === 'ltr' ? plan.startX + travelled : plan.startX - travelled;
  return { x, progress: travelled / plan.distance, done: travelled >= plan.distance };
}

/** True while any part of the target overlaps the stage horizontally. */
export function isVisible(x: number, targetWidth: number, stageWidth = STAGE_WIDTH): boolean {
  return x < stageWidth && x + targetWidth > 0;
}
