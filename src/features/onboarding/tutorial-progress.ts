/**
 * Tutorial progress — a separate, versioned localStorage entry. It is never part of game records:
 * the tutorial does not touch the record repository, lifetime stats, personal bests or seeds.
 *
 *   localStorage["motion-eye:tutorial"] = { "version": 1, "status": "completed" | "skipped", "at": <epoch ms> }
 *
 * Unknown versions are left untouched (read as "not seen", never overwritten).
 */
export const TUTORIAL_KEY = 'motion-eye:tutorial';
export const TUTORIAL_SCHEMA_VERSION = 1;

export type TutorialStatus = 'completed' | 'skipped';
export interface TutorialProgress {
  readonly status: TutorialStatus | null;
  readonly at: number | null;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const NONE: TutorialProgress = { status: null, at: null };

function storageOrNull(get?: () => StorageLike | null): StorageLike | null {
  try {
    return get ? get() : typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readTutorialProgress(get?: () => StorageLike | null): TutorialProgress {
  const s = storageOrNull(get);
  if (!s) return NONE;
  try {
    const raw = s.getItem(TUTORIAL_KEY);
    if (!raw) return NONE;
    const v = JSON.parse(raw) as { version?: unknown; status?: unknown; at?: unknown };
    if (v.version !== TUTORIAL_SCHEMA_VERSION) return NONE;
    if (v.status !== 'completed' && v.status !== 'skipped') return NONE;
    return {
      status: v.status,
      at: typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : null,
    };
  } catch {
    return NONE;
  }
}

/**
 * Records that the tutorial was finished or skipped. "completed" is never downgraded to "skipped".
 * Returns false when storage is unavailable or holds an unknown (newer) version.
 */
export function writeTutorialProgress(
  status: TutorialStatus,
  at: number,
  get?: () => StorageLike | null,
): boolean {
  const s = storageOrNull(get);
  if (!s) return false;
  try {
    const raw = s.getItem(TUTORIAL_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { version?: unknown; status?: unknown };
      if (typeof v.version === 'number' && v.version > TUTORIAL_SCHEMA_VERSION) return false;
      if (v.version === TUTORIAL_SCHEMA_VERSION && v.status === 'completed' && status === 'skipped')
        return true;
    }
  } catch {
    /* unreadable value: replaced below */
  }
  try {
    s.setItem(TUTORIAL_KEY, JSON.stringify({ version: TUTORIAL_SCHEMA_VERSION, status, at }));
    return true;
  } catch {
    return false;
  }
}
