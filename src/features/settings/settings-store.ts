'use client';
/**
 * Settings runtime (Phase 2C): one external store for the whole app.
 * - Reads / writes `motion-eye:settings` (falls back to defaults when storage fails; the site keeps working).
 * - Applies UI-only document attributes: `data-motion="reduced"`, `data-contrast="high"`.
 *   Neither changes the game target (speed, font, colour, size) — see globals.css.
 */
import { useSyncExternalStore } from 'react';
import { subscribeDataChanged } from '@/features/data/local-data';
import { appStorageLock } from '@/features/game/infrastructure/storage/storage-lock';
import {
  DEFAULT_SETTINGS,
  readSettings,
  validateSettings,
  writeSettings,
  type Settings,
  type StorageAccess,
} from './settings-model';

const storage = (): StorageAccess | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

let current: Settings | null = null;
let lastSaveOk = true;
const listeners = new Set<() => void>();

function emit() {
  applyToDocument(getSettings());
  for (const l of [...listeners]) l();
}

export function getSettings(): Settings {
  if (current === null) current = readSettings(storage());
  return current;
}

/**
 * Updates and persists. The new value applies at once (even if storage fails); persisting runs under the
 * cross-tab storage lock and merges ONLY the changed fields into the latest stored settings, so a change
 * made meanwhile in another tab (or a reset) is never overwritten with stale values (Phase 2D-1).
 * Resolves to whether the value was persisted.
 */
export function updateSettings(patch: Partial<Omit<Settings, 'version'>>): Promise<boolean> {
  current = validateSettings({ ...getSettings(), ...patch });
  emit();
  return appStorageLock()
    .run(() => {
      const s = storage();
      const merged = validateSettings({ ...readSettings(s), ...patch });
      const ok = writeSettings(s, merged);
      return { ok, merged };
    })
    .then((r) => {
      lastSaveOk = r.ok && r.value.ok;
      if (lastSaveOk && r.ok && JSON.stringify(r.value.merged) !== JSON.stringify(current)) {
        current = r.value.merged; // picks up fields another tab changed meanwhile
        emit();
      }
      return lastSaveOk;
    });
}

/** Reloads from storage (e.g. after "Reset settings" removed the key). */
export function reloadSettings(): void {
  current = readSettings(storage());
  emit();
}

export function settingsPersisted(): boolean {
  return lastSaveOk;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let dataSubscription: (() => void) | null = null;
function ensureDataSubscription() {
  if (dataSubscription || typeof window === 'undefined') return;
  dataSubscription = subscribeDataChanged(() => reloadSettings());
}

export function useSettings(): Settings {
  ensureDataSubscription();
  return useSyncExternalStore(subscribeSettings, getSettings, () => DEFAULT_SETTINGS);
}

/** Effective reduced motion: the system preference always wins when it asks for less motion. */
export function prefersReducedMotion(s: Settings = getSettings()): boolean {
  if (s.reducedMotion === 'reduced') return true;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function applyToDocument(s: Settings): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  if (s.reducedMotion === 'reduced') html.dataset.motion = 'reduced';
  else delete html.dataset.motion;
  if (s.highContrast) html.dataset.contrast = 'high';
  else delete html.dataset.contrast;
}

/** Inline script for <head>: applies the stored UI attributes before first paint (no flash). */
export const SETTINGS_BOOT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem('motion-eye:settings')||'null');if(s&&s.version===1){if(s.reducedMotion==='reduced')document.documentElement.dataset.motion='reduced';if(s.highContrast===true)document.documentElement.dataset.contrast='high';}}catch(e){}`;
