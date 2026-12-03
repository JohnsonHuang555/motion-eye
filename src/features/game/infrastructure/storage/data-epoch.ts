/**
 * Data epochs (TD-01 "clear vs pending save"; Phase 2D-1 review P1-03 / P2-03).
 *
 *   document `motion-eye:data-epoch` = { version: 2, classic: <token>, practice: <token> }
 *
 * Lives in the transactional store (local-db.ts), next to the data it protects. A run obtains a
 * TICKET — the current token of its scope, read in a transaction — when it starts. A clear REPLACES
 * the token and deletes the scope's documents in ONE transaction. A save, in its own transaction,
 * writes only if the token still equals the ticket's. So:
 *   - a run whose ticket was read before the clear committed is refused (`cleared`);
 *   - a run whose ticket was read after the clear saves normally;
 *   - the order is the transaction order — no clock, no cross-process staleness.
 *
 * A missing document means "never cleared" (token `initial`). An invalid / unreadable document is
 * NOT treated as initial: tickets cannot be issued and saves are refused until a clear rewrites it.
 * Legacy v1 counters ({ version: 1, classic: n, practice: n }) are read as tokens `legacy-<n>`.
 */
import type { StorageLike } from './local-storage-repository';

export const DATA_EPOCH_KEY = 'motion-eye:data-epoch';
export type EpochScope = 'classic' | 'practice';
export const EPOCH_SCOPES: readonly EpochScope[] = ['classic', 'practice'];
export const INITIAL_EPOCH = 'initial';

export type Epochs = Readonly<Record<EpochScope, string>>;
export type EpochRead = { readonly ok: true; readonly epochs: Epochs } | { readonly ok: false };

const TOKEN = /^[A-Za-z0-9-]{1,64}$/;
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** Parses the epoch document (strict). */
export function parseEpochs(raw: string | null): EpochRead {
  if (raw === null)
    return { ok: true, epochs: { classic: INITIAL_EPOCH, practice: INITIAL_EPOCH } };
  let p: unknown;
  try {
    p = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return { ok: false };
  const o = p as Record<string, unknown>;
  if (o.version === 2 && typeof o.classic === 'string' && typeof o.practice === 'string') {
    if (!TOKEN.test(o.classic) || !TOKEN.test(o.practice)) return { ok: false };
    return { ok: true, epochs: { classic: o.classic, practice: o.practice } };
  }
  if (o.version === 1 && isCount(o.classic) && isCount(o.practice))
    return {
      ok: true,
      epochs: { classic: `legacy-${o.classic}`, practice: `legacy-${o.practice}` },
    };
  return { ok: false };
}

export function readEpochs(view: StorageLike): EpochRead {
  try {
    return parseEpochs(view.getItem(DATA_EPOCH_KEY));
  } catch {
    return { ok: false };
  }
}

/**
 * Replaces the tokens of `scopes` (staged in the same transaction as the deletion). If the stored
 * document is invalid, every scope gets a new token (nothing old can match any more).
 */
export function rotateEpochs(
  view: StorageLike,
  scopes: readonly EpochScope[],
  newToken: () => string,
): Epochs {
  const current = readEpochs(view);
  const next: Record<EpochScope, string> = current.ok
    ? { ...current.epochs }
    : { classic: newToken(), practice: newToken() };
  for (const s of scopes) next[s] = newToken();
  view.setItem(DATA_EPOCH_KEY, JSON.stringify({ version: 2, ...next }));
  return next;
}

/** Converts a legacy v1 counter document while migrating (tokens stay comparable). */
export function convertLegacyEpochs(raw: string): string {
  const r = parseEpochs(raw);
  return r.ok ? JSON.stringify({ version: 2, ...r.epochs }) : raw;
}

/** A save ticket: the scope's token when the run started, bound to the run's session id. */
export interface SaveTicket {
  readonly scope: EpochScope;
  readonly epoch: string;
  readonly sessionId: string;
}

export function isSaveTicket(t: unknown, scope: EpochScope): t is SaveTicket {
  if (typeof t !== 'object' || t === null) return false;
  const x = t as Partial<SaveTicket>;
  return (
    x.scope === scope &&
    typeof x.epoch === 'string' &&
    TOKEN.test(x.epoch) &&
    typeof x.sessionId === 'string' &&
    x.sessionId.length > 0
  );
}
