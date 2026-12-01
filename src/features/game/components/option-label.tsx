/**
 * TD-07 (Phase 2C): answer option accessible name and key hint, shared by Classic, Practice and the
 * tutorial. The name starts with the VISIBLE text (e.g. "058"), then spells the digits so leading zeros
 * are read ("0 5 8"), then the option number. The 1–4 key hint is CSS-generated content, so it is not
 * part of the visible text that voice-control users say.
 */
import type { Translator } from '@/i18n/translate';
import { cn } from '@/ui/cn';

export function optionAccessibleName(t: Translator['t'], value: string, index: number): string {
  return t('answer.optionAria', { value, spelled: value.split('').join(' '), n: index + 1 });
}

export function OptionKeyHint({ index, className }: { index: number; className?: string }) {
  return (
    <kbd
      aria-hidden="true"
      data-kbd={index + 1}
      className={cn(
        'can-hover:inline-grid absolute top-1/2 left-3.5 hidden h-[26px] min-w-[26px] -translate-y-1/2 text-[13px] before:content-[attr(data-kbd)]',
        className,
      )}
    />
  );
}
