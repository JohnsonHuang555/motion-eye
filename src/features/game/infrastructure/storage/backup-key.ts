/**
 * Collision-resistant backup keys (Phase 2C Review P2-03).
 *
 *   <prefix><timestamp>:<id>      current format, e.g. motion-eye:records:corrupted:1764567890123:3f2a…
 *   <prefix><timestamp>           legacy format (Phase 2B / 2C) — still recognised, never written again
 *
 * The prefix is unchanged, so the Owned Keys Registry (prefix match) and "clear data" keep working.
 * A key that already exists is never reused: the caller passes `exists`, and after a few attempts with
 * a repeating generator `null` is returned (the caller then refuses to overwrite anything).
 *
 * This does NOT solve concurrent writes from several tabs (TD-01, Phase 2D).
 */

export type IdGenerator = () => string;

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const SUFFIX_PATTERN = /^\d{1,16}(?::[A-Za-z0-9-]{1,64})?$/;
const MAX_ATTEMPTS = 5;

/** Random id: `crypto.randomUUID` where available, otherwise a 128-bit random hex string. */
export const defaultBackupId: IdGenerator = () => {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/** `true` for `<prefix><timestamp>` (legacy) and `<prefix><timestamp>:<id>` (current) keys. */
export function isBackupKey(key: unknown, prefix: string): key is string {
  return (
    typeof key === 'string' &&
    key.startsWith(prefix) &&
    SUFFIX_PATTERN.test(key.slice(prefix.length))
  );
}

/** A new, unused backup key, or `null` if no unused key could be produced. */
export function createBackupKey(
  prefix: string,
  timestamp: number,
  randomId: IdGenerator = defaultBackupId,
  exists: (key: string) => boolean,
): string | null {
  const ts = Number.isSafeInteger(timestamp) && timestamp >= 0 ? timestamp : 0;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    let id: string;
    try {
      id = randomId();
    } catch {
      continue;
    }
    if (!ID_PATTERN.test(id)) continue;
    const key = `${prefix}${ts}:${id}`;
    let taken: boolean;
    try {
      taken = exists(key);
    } catch {
      return null;
    }
    if (!taken) return key;
  }
  return null;
}
