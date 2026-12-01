import { describe, expect, it } from 'vitest';
import { en } from '../messages/en';
import { zhTW } from '../messages/zh-TW';
import { getTranslator } from '../translate';

describe('i18n', () => {
  it('both catalogues have exactly the same keys and no empty strings', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zhTW).sort());
    for (const [k, v] of [...Object.entries(en), ...Object.entries(zhTW)])
      expect(v.trim(), k).not.toBe('');
  });

  it('placeholders match between languages', () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(zhTW) as (keyof typeof zhTW)[])
      expect(ph(en[k]), k).toEqual(ph(zhTW[k]));
  });

  it('interpolates parameters', () => {
    expect(getTranslator('zh-TW').t('answer.inputQuestion', { n: 8 })).toBe(
      '輸入剛才看到的 8 位數字',
    );
    expect(getTranslator('en').t('answer.inputQuestion', { n: 8 })).toBe('Type the 8-digit number');
  });

  it('formats numbers, percentages, seconds and durations per locale', () => {
    const zh = getTranslator('zh-TW');
    const e = getTranslator('en');
    expect(zh.num(12450)).toBe('12,450');
    expect(e.num(12450)).toBe('12,450');
    expect(zh.pct(0.256)).toBe('26%');
    expect(e.pct(Number.NaN)).toBe('0%');
    expect(zh.sec(2400)).toBe('2.40 秒');
    expect(e.sec(480)).toBe('0.48 s');
    expect(zh.duration(83_000)).toBe('1 分 23 秒');
    expect(e.duration(9_400)).toBe('9 s');
  });

  it('answers are never number-formatted (leading zeros and length stay intact)', () => {
    const { t } = getTranslator('en');
    // TD-07: the name starts with the visible digits, then spells them, then the option number.
    expect(t('answer.optionAria', { n: 1, value: '00428100', spelled: '0 0 4 2 8 1 0 0' })).toBe(
      '00428100, 0 0 4 2 8 1 0 0, option 1',
    );
    expect(
      t('share.text', { score: '1,250', level: 'Lv.4', combo: '5', accuracy: '70%', url: 'x' }),
    ).not.toContain('{');
  });
});

describe('progression copy (Phase 2B review P3-01)', () => {
  it('home lede states the level rule without claiming every level is faster', () => {
    expect(getTranslator('zh-TW').t('home.lede')).toBe(
      '數字只會飛過一次。看清它、記住它，等它完全離開後再作答。每答對兩題提升一級，挑戰將逐步變得更困難。',
    );
    expect(getTranslator('en').t('home.lede')).toBe(
      'Each number passes by only once. See it, remember it, and answer after it leaves the screen. Every two correct answers raise your level, with progressively harder challenges.',
    );
  });

  it('no catalogue entry promises that each level is faster', () => {
    for (const [locale, re] of [
      ['zh-TW', /速度就再快|數字飛得更快|速度隨等級提升/],
      ['en', /gets faster|speed up with level|move faster/i],
    ] as const) {
      const cat = getTranslator(locale);
      for (const key of Object.keys(zhTW) as (keyof typeof zhTW)[])
        expect(cat.t(key), `${locale} ${key}`).not.toMatch(re);
    }
  });
});
