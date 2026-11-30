/**
 * When does a layout change invalidate a formal run?
 * The stage is width-bound (its height follows from a fixed 5:3 ratio), so mobile address-bar
 * show/hide — which only changes viewport HEIGHT — never changes the stage and must not abort a run.
 * A real change is: the displayed stage width changes noticeably, or the orientation flips.
 */
export interface StageObservation {
  readonly width: number;
  readonly height: number;
  readonly orientation: 'portrait' | 'landscape';
}

/** Ignore sub-pixel jitter and scrollbar appearance; anything larger is a real change. */
export const STAGE_WIDTH_TOLERANCE_PX = 24;
export const STAGE_WIDTH_TOLERANCE_RATIO = 0.03;

export function isEffectiveStageChange(prev: StageObservation, next: StageObservation): boolean {
  if (prev.orientation !== next.orientation) return true;
  const delta = Math.abs(next.width - prev.width);
  return delta > Math.max(STAGE_WIDTH_TOLERANCE_PX, prev.width * STAGE_WIDTH_TOLERANCE_RATIO);
}
