'use client';
import { useI18n } from '@/i18n/i18n-provider';
import { cn } from '@/ui/cn';
import { Icon } from '@/ui/icons';

/** Toggles zh-TW ⇄ en. Shows the language that is active; the button names the target language. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  const next = locale === 'zh-TW' ? 'en' : 'zh-TW';
  return (
    <button
      type="button"
      data-testid="language-switcher"
      data-locale={locale}
      onClick={() => setLocale(next)}
      aria-label={t('nav.switchLanguage')}
      className={cn(
        'text-text-2 can-hover:hover:bg-surface can-hover:hover:text-text inline-flex h-11 items-center gap-2 rounded-sm px-3 text-sm font-semibold',
        className,
      )}
    >
      <Icon name="globe" className="size-5" />
      <span lang={locale === 'zh-TW' ? 'zh-Hant' : 'en'}>{t('nav.currentLanguage')}</span>
    </button>
  );
}
