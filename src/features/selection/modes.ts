/**
 * Catalogue of recognition contents × challenge modes (Prototype V1.1 Page 02).
 * Only Number Rush + Classic is playable in Phase 2B; everything else is an entry point only.
 */
import type { IconName } from '@/ui/icons';

export type ContentId = 'number' | 'word' | 'shape' | 'mixed';
export type ChallengeId = 'classic' | 'practice' | 'time' | 'survival' | 'daily';

export interface ContentType {
  readonly id: ContentId;
  readonly name: string;
  readonly icon: IconName;
  readonly available: boolean;
}
export interface ChallengeMode {
  readonly id: ChallengeId;
  readonly icon: IconName;
  readonly available: boolean;
  /** Phase in which the mode is planned (shown with "Coming Soon"). */
  readonly plannedPhase: string;
}

export const CONTENT_TYPES: readonly ContentType[] = [
  { id: 'number', name: 'Number Rush', icon: 'hash', available: true },
  { id: 'word', name: 'Word Flash', icon: 'word', available: false },
  { id: 'shape', name: 'Shape Tracker', icon: 'shape', available: false },
  { id: 'mixed', name: 'Mixed Challenge', icon: 'mixed', available: false },
];

export const CHALLENGE_MODES: readonly ChallengeMode[] = [
  { id: 'classic', icon: 'eye', available: true, plannedPhase: '2A' },
  { id: 'practice', icon: 'target', available: false, plannedPhase: '2C' },
  { id: 'time', icon: 'timer', available: false, plannedPhase: '4' },
  { id: 'survival', icon: 'infinity', available: false, plannedPhase: '4' },
  { id: 'daily', icon: 'sun', available: false, plannedPhase: '5' },
];

/** The only playable combination maps to the existing Classic route. */
export function launchHref(content: ContentId, mode: ChallengeId): string | null {
  const c = CONTENT_TYPES.find((x) => x.id === content);
  const m = CHALLENGE_MODES.find((x) => x.id === mode);
  return c?.available && m?.available && content === 'number' && mode === 'classic'
    ? '/play'
    : null;
}
