/**
 * Minimal, dependency-free translator.
 * - Messages are flat `key → string` maps; `{name}` placeholders are replaced by params.
 * - Sentences are whole messages per language (never concatenated from fragments).
 * - Numbers/percentages/durations are formatted with Intl for the active locale.
 * - Game answers (digit strings) are passed through untouched — never format them as numbers.
 */
import type { Locale } from './config';
import { en } from './messages/en';
import { zhTW, type MessageKey } from './messages/zh-TW';

export type { MessageKey };
export type Params = Readonly<Record<string, string | number>>;

const CATALOGS: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = {
  'zh-TW': zhTW,
  en,
};

export interface Translator {
  readonly locale: Locale;
  t(key: MessageKey, params?: Params): string;
  /** Integer/score formatting with grouping (e.g. 12,450). */
  num(n: number): string;
  /**
   * Space-limited display (HUD): the full grouped number below COMPACT_FROM, otherwise a compact
   * form that never rounds up (1,259,999 → "1.25M" / "125萬"). Always pair it with the full value
   * in an accessible label; never use it where the exact score is the point (result screen).
   */
  compact(n: number, from?: number): string;
  /** 0.256 → "26%" (accuracy etc.). */
  pct(ratio: number): string;
  /** Milliseconds → "2.40 s" style seconds with 2 decimals. */
  sec(ms: number, digits?: number): string;
  /** Milliseconds → "1 min 23 s" / "1 分 23 秒". */
  duration(ms: number): string;
  /** Epoch ms → local date ("2026/12/1" / "Dec 1, 2026"). */
  date(ms: number): string;
  /** Epoch ms → local date and time. */
  dateTime(ms: number): string;
}

/** From this value on, the HUD shows the compact form (999,999 still shows in full). */
export const COMPACT_FROM = 1_000_000;
/** Narrow HUDs (portrait phones, short landscape) switch earlier: 99,999 in full, then "100K". */
export const COMPACT_FROM_NARROW = 100_000;

const cache = new Map<Locale, Translator>();

export function getTranslator(locale: Locale): Translator {
  const hit = cache.get(locale);
  if (hit) return hit;
  const catalog = CATALOGS[locale];
  const intl = locale === 'zh-TW' ? 'zh-TW' : 'en-US';
  const nf = new Intl.NumberFormat(intl, { maximumFractionDigits: 0 });
  const cf = new Intl.NumberFormat(intl, {
    notation: 'compact',
    maximumSignificantDigits: 3,
    roundingMode: 'trunc',
  });
  const pf = new Intl.NumberFormat(intl, { style: 'percent', maximumFractionDigits: 0 });
  const sf = (d: number) =>
    new Intl.NumberFormat(intl, { minimumFractionDigits: d, maximumFractionDigits: d });
  const t = (key: MessageKey, params?: Params): string => {
    const template = catalog[key];
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (m, name: string) =>
      name in params ? String(params[name]) : m,
    );
  };
  const df = new Intl.DateTimeFormat(intl, { dateStyle: 'medium' });
  const dtf = new Intl.DateTimeFormat(intl, { dateStyle: 'medium', timeStyle: 'short' });
  const translator: Translator = {
    locale,
    t,
    num: (n) => nf.format(n),
    compact: (n, from = COMPACT_FROM) => (Math.abs(n) < from ? nf.format(n) : cf.format(n)),
    pct: (r) => pf.format(Number.isFinite(r) ? r : 0),
    sec: (ms, d = 2) => t('unit.seconds', { value: sf(d).format(ms / 1000) }),
    date: (ms) => df.format(ms),
    dateTime: (ms) => dtf.format(ms),
    duration: (ms) => {
      const total = Math.max(0, Math.round(ms / 1000));
      const m = Math.floor(total / 60);
      const s = total % 60;
      if (m >= 60)
        return t('unit.hourMin', { h: nf.format(Math.floor(m / 60)), m: nf.format(m % 60) });
      return m > 0
        ? t('unit.minSec', { m: nf.format(m), s: nf.format(s) })
        : t('unit.secOnly', { s: nf.format(s) });
    },
  };
  cache.set(locale, translator);
  return translator;
}
