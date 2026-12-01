'use client';
/**
 * Settings runtime (Phase 2C): one external store for the whole app.
 * - Reads / writes `motion-eye:settings` (falls back to defaults when storage fails; the site keeps working).
 * - Applies UI-only document attributes: `data-motion="reduced"`, `data-contrast="high"`.
 *   Neither changes the game target (speed, font, colour, size) — see globals.css.
 */
import { useSyncExternalStore } from 'react';
import { subscribeDataChanged } from '@/features/data/local-data';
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

/** Updates and persists. The new value applies even if storage fails (returned flag = persisted). */
export function updateSettings(patch: Partial<Omit<Settings, 'version'>>): boolean {
  current = validateSettings({ ...getSettings(), ...patch });
  lastSaveOk = writeSettings(storage(), current);
  emit();
  return lastSaveOk;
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
