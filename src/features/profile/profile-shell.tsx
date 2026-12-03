'use client';
/** Shared header of Profile and History: guest identity, local-data notice, recovery notice, tabs. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { StorageHealth } from '@/features/game/infrastructure/storage/local-storage-repository';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { SiteFooter, SitePage } from '@/site/site-footer';
import { SiteHeader } from '@/site/site-header';
import { Badge } from '@/ui/badge';
import { Icon } from '@/ui/icons';

export type ProfileTab = 'overview' | 'history' | 'practice';

const TABS: readonly { id: ProfileTab; href: string; label: MessageKey }[] = [
  { id: 'overview', href: '/profile', label: 'profile.tab.overview' },
  { id: 'history', href: '/history', label: 'profile.tab.history' },
  { id: 'practice', href: '/history?view=practice', label: 'profile.tab.practice' },
];

export function ProfileShell({
  tab,
  health,
  children,
}: {
  tab: ProfileTab;
  health: StorageHealth | null;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <SitePage>
      <SiteHeader />
      <main
        id="main"
        className="mx-auto w-full max-w-(--content) flex-1 px-4 pt-6 pb-32 sm:px-[max(24px,3vw)] sm:pt-10"
      >
        <section
          aria-labelledby="pf-title"
          className="bg-surface border-border flex flex-wrap items-center gap-5 rounded-xl border p-5 sm:p-6"
        >
          <span
            aria-hidden="true"
            className="bg-secondary-soft text-secondary grid size-16 flex-none place-items-center rounded-[18px] text-2xl font-extrabold"
          >
            G
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-2">
              <Badge icon="user">{t('profile.guest')}</Badge>
              <Badge tone="blue" icon="database">
                {t('profile.localPlayer')}
              </Badge>
            </div>
            <h1 id="pf-title" className="mt-2 text-[clamp(26px,3vw,38px)] font-extrabold">
              {t('profile.guestPlayer')}
            </h1>
            <ul className="text-text-2 mt-1 list-disc pl-5 text-sm" data-testid="local-data-notice">
              <li>{t('profile.local.browser')}</li>
              <li>{t('profile.local.noSync')}</li>
              <li>{t('profile.local.clearWarning')}</li>
            </ul>
          </div>
        </section>

        <RecoveryNotice health={health} />

        <nav aria-label={t('profile.tabs')} className="border-border mt-6 flex gap-1 border-b">
          {TABS.map((x) => (
            <Link
              key={x.id}
              href={x.href}
              aria-current={x.id === tab ? 'page' : undefined}
              data-testid={`tab-${x.id}`}
              className="text-text-2 can-hover:hover:text-text aria-[current=page]:border-b-primary aria-[current=page]:text-text -mb-px inline-flex min-h-11 items-center border-b-2 border-b-transparent px-3 text-[15px] font-semibold no-underline"
            >
              {t(x.label)}
            </Link>
          ))}
        </nav>
        <div className="mt-6">{children}</div>
      </main>
      <SiteFooter />
    </SitePage>
  );
}

/** Player-facing recovery / storage notice (no low-level error details). */
export function RecoveryNotice({ health }: { health: StorageHealth | null }) {
  const { t, date } = useI18n();
  if (!health) return null;
  let key: MessageKey | null = null;
  let extra: string | null = null;
  if (health.state === 'partial')
    key = health.incomplete ? 'profile.recovery.partialIncomplete' : 'profile.recovery.partial';
  else if (health.state === 'unrecoverable') key = 'profile.recovery.unrecoverable';
  else if (health.state === 'unsupported') key = 'profile.recovery.unsupported';
  // unavailable: the page's own "records cannot be read" panel says it (no export hint: export
  // needs the records too).
  else if (health.state === 'error') key = 'profile.recovery.error';
  else if (health.state === 'ok' && health.lastRecovery) {
    key =
      health.lastRecovery.state === 'unrecoverable'
        ? 'profile.recovery.pastUnrecoverable'
        : health.incomplete
          ? 'profile.recovery.past'
          : 'profile.recovery.pastRepaired';
    extra = date(health.lastRecovery.at);
  }
  if (!key) return null;
  return (
    <div
      role="status"
      data-testid="recovery-notice"
      data-state={health.state}
      className="bg-warning-soft border-warning/40 text-text mt-4 flex gap-3 rounded-md border p-4 text-sm"
    >
      <Icon name="alert" className="text-warning mt-0.5 size-5 flex-none" />
      <p>
        {t(key, { date: extra ?? '' })} {t('profile.recovery.exportHint')}
      </p>
    </div>
  );
}

export function ProfileLoading() {
  const { t } = useI18n();
  return (
    <p role="status" className="text-text-2 py-16 text-center font-semibold">
      {t('common.loading')}
    </p>
  );
}
