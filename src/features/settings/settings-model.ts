/**
 * Game settings (Phase 2C) — versioned, validated, stored under `motion-eye:settings`.
 * The interface language is NOT here: it stays in the existing locale cookie (one locale source).
 */
export const SETTINGS_KEY = 'motion-eye:settings';
export const SETTINGS_VERSION = 1;

export type MotionPreference = 'system' | 'reduced';

export interface Settings {
  readonly version: typeof SETTINGS_VERSION;
  /** Off by default: the site never makes a sound before the player opts in. */
  readonly soundEnabled: boolean;
  /** 0 … 1. */
  readonly masterVolume: number;
  readonly hapticEnabled: boolean;
  /** `system` follows prefers-reduced-motion; `reduced` forces reduced UI motion. */
  readonly reducedMotion: MotionPreference;
  /** UI only — the Classic stage keeps its standard look. */
  readonly highContrast: boolean;
  /**
   * Phase 2D-1 local QA diagnostics (playtests): records per-round timing in THIS tab's memory for a
   * tester-initiated CSV export. Off by default; never uploaded; no answers, no key events.
   * Optional in stored v1 payloads (missing = off).
   */
  readonly qaDiagnostics: boolean;
}

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  version: SETTINGS_VERSION,
  soundEnabled: false,
  masterVolume: 0.6,
  hapticEnabled: false,
  reducedMotion: 'system',
  highContrast: false,
  qaDiagnostics: false,
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Field-by-field validation: each bad field falls back to its default; never throws. */
export function validateSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (!isObject(raw) || raw.version !== SETTINGS_VERSION) return d;
  const bool = (v: unknown, f: boolean) => (typeof v === 'boolean' ? v : f);
  const vol =
    typeof raw.masterVolume === 'number' && Number.isFinite(raw.masterVolume)
      ? Math.min(1, Math.max(0, raw.masterVolume))
      : d.masterVolume;
  return Object.freeze({
    version: SETTINGS_VERSION,
    soundEnabled: bool(raw.soundEnabled, d.soundEnabled),
    masterVolume: Math.round(vol * 100) / 100,
    hapticEnabled: bool(raw.hapticEnabled, d.hapticEnabled),
    reducedMotion: raw.reducedMotion === 'reduced' ? 'reduced' : 'system',
    highContrast: bool(raw.highContrast, d.highContrast),
    qaDiagnostics: bool(raw.qaDiagnostics, d.qaDiagnostics),
  });
}

export interface StorageAccess {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function readSettings(storage: StorageAccess | null): Settings {
  if (!storage) return DEFAULT_SETTINGS;
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    return raw ? validateSettings(JSON.parse(raw)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeSettings(storage: StorageAccess | null, s: Settings): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(validateSettings(s)));
    return true;
  } catch {
    return false;
  }
}
