'use client';
import Link from 'next/link';
import { APP_VERSION } from '@/config/app';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { useI18n } from '@/i18n/i18n-provider';

export function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="border-border text-text-3 mt-auto border-t px-[max(24px,3vw)] pt-6 pb-[calc(24px+64px+var(--safe-bottom))] text-[13px] md:pb-6">
      <nav
        aria-label={t('footer.links')}
        className="mx-auto mb-3 flex max-w-(--content) flex-wrap gap-x-5 gap-y-1"
      >
        {(
          [
            ['/how-to-play', 'nav.howTo'],
            ['/practice', 'nav.practice'],
            ['/profile', 'nav.profile'],
            ['/settings', 'nav.settings'],
          ] as const
        ).map(([href, key]) => (
          <Link
            key={href}
            href={href}
            className="text-text-2 can-hover:hover:text-text inline-flex min-h-11 items-center"
          >
            {t(key)}
          </Link>
        ))}
      </nav>
      <div className="mx-auto flex max-w-(--content) flex-wrap justify-between gap-x-6 gap-y-2">
        <span>{t('footer.disclaimer')}</span>
        <span className="font-mono">
          v{APP_VERSION} · {RULESET_VERSION}
        </span>
      </div>
    </footer>
  );
}

export function SitePage({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col">{children}</div>;
}
