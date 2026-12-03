/**
 * Local data change notifications (Phase 2D-1 review, ADR-001).
 *
 * Sent ONLY after a transaction committed (or a localStorage preference changed). A message carries no
 * game data — receivers re-read the authoritative store. Notifications are not a consistency mechanism
 * and not a lock; they only tell other views to refresh.
 *
 *   same tab        `motion-eye:data-changed` window event
 *   other tabs      BroadcastChannel `motion-eye:data` (IndexedDB changes) + the `storage` event
 *                   (localStorage preferences: settings, practice setup, tutorial)
 *   fallback        no BroadcastChannel → views also refresh when the tab regains focus / visibility
 *
 * Receivers never write in response, so there is no notification loop.
 */
export const DATA_CHANGED_EVENT = 'motion-eye:data-changed';
export const DATA_CHANNEL = 'motion-eye:data';

export type ChangedScope = 'classic' | 'practice' | 'settings' | 'tutorial' | 'all';

let channel: BroadcastChannel | null | undefined;
function getChannel(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  try {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(DATA_CHANNEL) : null;
  } catch {
    channel = null;
  }
  return channel;
}

/** Announces a committed change (this tab + other tabs). */
export function notifyDataChanged(scopes: readonly ChangedScope[] = ['all']): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
  try {
    getChannel()?.postMessage({ type: 'changed', scopes: [...scopes] });
  } catch {
    /* closed channel: other tabs refresh on focus */
  }
}

/** Calls `onChange` when Motion Eye data may have changed anywhere. Returns the cleanup. */
export function subscribeDataChanged(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith('motion-eye:')) onChange();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') onChange();
  };
  let listener: BroadcastChannel | null = null;
  try {
    listener = typeof BroadcastChannel === 'function' ? new BroadcastChannel(DATA_CHANNEL) : null;
  } catch {
    listener = null;
  }
  const onMessage = (e: MessageEvent) => {
    if ((e.data as { type?: unknown } | null)?.type === 'changed') onChange();
  };
  listener?.addEventListener('message', onMessage);
  window.addEventListener(DATA_CHANGED_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  window.addEventListener('focus', onChange);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    listener?.removeEventListener('message', onMessage);
    listener?.close();
    window.removeEventListener(DATA_CHANGED_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('focus', onChange);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Test helper: forget the cached sending channel. */
export function resetDataChannelForTests(): void {
  try {
    channel?.close();
  } catch {
    /* */
  }
  channel = undefined;
}
