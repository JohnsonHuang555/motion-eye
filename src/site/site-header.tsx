'use client';
/**
 * Site navigation (hidden during gameplay). Desktop: top bar. Mobile (< 900 px): compact top bar +
 * bottom tab bar with the Play button in the centre (Prototype V1.1 `.topnav` / `.mtop` / `.tabbar`).
 * Features that are not available yet are rendered as non-interactive entries marked "Soon".
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { BrandLogo } from '@/ui/brand-logo';
import { cn } from '@/ui/cn';
import { Icon, type IconName } from '@/ui/icons';
import { LanguageSwitcher } from './language-switcher';

interface NavItem {
  readonly label: MessageKey;
  readonly icon: IconName;
  readonly href?: string;
}

const ITEMS: readonly NavItem[] = [
  { label: 'nav.home', icon: 'home', href: '/' },
  { label: 'nav.modes', icon: 'grid', href: '/play/select' },
  { label: 'nav.practice', icon: 'target', href: '/practice' },
  { label: 'nav.profile', icon: 'user', href: '/profile' },
  { label: 'nav.howTo', icon: 'help', href: '/how-to-play' },
  { label: 'nav.leaderboard', icon: 'board' },
  { label: 'nav.ranked', icon: 'ranked' },
];

/** A section is "current" for its own route and its sub-routes (e.g. /history under Profile). */
const isCurrent = (path: string, href: string) =>
  href === '/'
    ? path === '/'
    : path === href ||
      path.startsWith(`${href}/`) ||
      (href === '/profile' && path.startsWith('/history'));

export function SiteHeader() {
  const { t } = useI18n();
  const path = usePathname();
  return (
    <>
      <header className="bg-bg/95 border-border sticky top-0 z-(--z-nav) border-b pt-(--safe-top)">
        <div className="mx-auto flex h-14 max-w-(--content) items-center gap-6 px-4 md:h-(--nav-h) md:px-[max(24px,3vw)]">
          <BrandLogo label={t('brand.home')} />
          <nav aria-label={t('nav.label')} className="hidden flex-1 gap-0.5 md:flex">
            {ITEMS.map((item) =>
              item.href ? (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={isCurrent(path, item.href) ? 'page' : undefined}
                  className={cn(
                    'text-text-2 can-hover:hover:bg-surface can-hover:hover:text-text relative inline-flex h-10 items-center rounded-sm px-3 text-[14.5px] font-semibold whitespace-nowrap no-underline',
                    'aria-[current=page]:text-text aria-[current=page]:after:bg-primary aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-3 aria-[current=page]:after:-bottom-3 aria-[current=page]:after:h-0.5 aria-[current=page]:after:rounded-full',
                  )}
                >
                  {t(item.label)}
                </Link>
              ) : (
                <span
                  key={item.label}
                  aria-disabled="true"
                  className="text-text-3 hidden h-10 items-center gap-1.5 px-3 text-[14.5px] font-semibold whitespace-nowrap xl:inline-flex"
                >
                  {t(item.label)}
                  <span className="text-warning text-[10.5px] font-bold">
                    {t('common.soonShort')}
                  </span>
                </span>
              ),
            )}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <LanguageSwitcher />
            <Link
              href="/settings"
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              aria-current={isCurrent(path, '/settings') ? 'page' : undefined}
              data-testid="nav-settings"
              className="text-text-2 can-hover:hover:bg-surface can-hover:hover:text-text aria-[current=page]:text-primary inline-grid size-11 place-items-center rounded-sm"
            >
              <Icon name="gear" className="size-[22px]" />
            </Link>
          </div>
        </div>
      </header>
      <nav
        aria-label={t('nav.label')}
        className="bg-bg/98 border-border fixed inset-x-0 bottom-0 z-(--z-nav) grid h-[calc(64px+var(--safe-bottom))] grid-cols-5 border-t px-1 pb-(--safe-bottom) md:hidden"
      >
        {[ITEMS[0]!, ITEMS[2]!, null, ITEMS[3]!, ITEMS[4]!].map((item) =>
          item === null ? (
            <Link
              key="play"
              href="/play"
              className="text-text-3 flex flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold no-underline"
            >
              <span className="bg-primary text-primary-ink shadow-glow -mt-[18px] grid size-[52px] place-items-center rounded-lg">
                <Icon name="play" className="size-[26px]" />
              </span>
              {t('nav.play')}
            </Link>
          ) : item.href ? (
            <Link
              key={item.label}
              href={item.href}
              aria-current={isCurrent(path, item.href) ? 'page' : undefined}
              className="text-text-3 aria-[current=page]:text-primary flex min-h-12 flex-col items-center justify-center gap-[3px] text-[11.5px] font-semibold no-underline"
            >
              <Icon name={item.icon} className="size-6" />
              {t(item.label)}
            </Link>
          ) : (
            <span
              key={item.label}
              aria-disabled="true"
              className="text-text-3/60 flex min-h-12 flex-col items-center justify-center gap-[3px] text-[11.5px] font-semibold"
            >
              <span className="relative">
                <Icon name={item.icon} className="size-6" />
                <span
                  aria-hidden="true"
                  className="bg-warning absolute -top-0.5 -right-1 size-1.5 rounded-full"
                />
              </span>
              <span className="whitespace-nowrap">{t(item.label)}</span>
              <span className="sr-only">{t('common.comingSoon')}</span>
            </span>
          ),
        )}
      </nav>
    </>
  );
}
