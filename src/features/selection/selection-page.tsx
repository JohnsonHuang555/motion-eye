'use client';
import { useState } from 'react';
import { useRecordsSummary } from '@/features/records/use-records-summary';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { SiteFooter, SitePage } from '@/site/site-footer';
import { SiteHeader } from '@/site/site-header';
import { Badge } from '@/ui/badge';
import { Button, ButtonLink } from '@/ui/button';
import { cn } from '@/ui/cn';
import { ComingSoon } from '@/ui/coming-soon';
import { Icon } from '@/ui/icons';
import { SectionHeading } from '@/ui/section-heading';
import {
  CHALLENGE_MODES,
  CONTENT_TYPES,
  launchHref,
  type ChallengeId,
  type ContentId,
} from './modes';

export function SelectionPage() {
  const { t, num } = useI18n();
  const summary = useRecordsSummary();
  const [content, setContent] = useState<ContentId>('number');
  const [mode, setMode] = useState<ChallengeId>('classic');
  const href = launchHref(content, mode);
  const contentItem = CONTENT_TYPES.find((c) => c.id === content)!;
  const best = summary?.best != null ? num(summary.best) : '—';

  return (
    <SitePage>
      <SiteHeader />
      <main
        id="main"
        className="mx-auto w-full max-w-(--content) flex-1 px-4 pt-6 pb-32 sm:px-[max(24px,3vw)] sm:pt-10"
      >
        <div className="mb-7">
          <h1 className="text-[clamp(28px,3.4vw,44px)] font-extrabold">{t('select.title')}</h1>
          <p className="text-text-2 mt-2 max-w-[62ch]">{t('select.subtitle')}</p>
        </div>

        <section aria-labelledby="sel-content">
          <SectionHeading id="sel-content" step={1}>
            {t('select.contentTitle')}
          </SectionHeading>
          <div
            role="radiogroup"
            aria-labelledby="sel-content"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {CONTENT_TYPES.map((c) => {
              const selected = c.id === content;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`content-${c.id}`}
                  data-available={c.available}
                  onClick={() => setContent(c.id)}
                  className={cn(
                    'bg-surface border-border text-text can-hover:hover:bg-surface-2 can-hover:hover:border-border-2 flex min-h-full flex-col gap-2.5 rounded-lg border p-5 text-left transition-colors active:translate-y-px',
                    selected && 'border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]',
                    !c.available && 'text-text-2',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        'grid size-[46px] place-items-center rounded-md',
                        c.available ? 'bg-primary-soft text-primary' : 'bg-bg text-text-3',
                      )}
                    >
                      <Icon name={c.icon} className="size-6" />
                    </span>
                    {c.available ? <CheckDot on={selected} /> : <ComingSoon />}
                  </div>
                  <div className="text-[17px] font-bold">
                    {c.name}
                    <small className="text-text-2 mt-0.5 block text-[13px] font-semibold">
                      {t(`content.${c.id}.sub` as MessageKey)}
                    </small>
                  </div>
                  <p className="text-text-2 text-sm">{t(`content.${c.id}.desc` as MessageKey)}</p>
                  <div className="text-text-3 mt-auto pt-2 text-[13px]">
                    {c.available ? (
                      <>
                        {t('common.best')} <b className="text-text font-mono">{best}</b>
                      </>
                    ) : (
                      t('select.plannedLater')
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-12" aria-labelledby="sel-mode">
          <SectionHeading id="sel-mode" step={2}>
            {t('select.modeTitle')}
          </SectionHeading>
          <div role="radiogroup" aria-labelledby="sel-mode" className="flex flex-col gap-2">
            {CHALLENGE_MODES.map((m) => {
              const selected = m.id === mode;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`mode-${m.id}`}
                  data-available={m.available}
                  onClick={() => setMode(m.id)}
                  className={cn(
                    'bg-surface border-border text-text can-hover:hover:bg-surface-2 can-hover:hover:border-border-2 grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-4 rounded-md border px-[18px] py-3.5 text-left transition-colors md:grid-cols-[48px_minmax(0,1fr)_110px_110px_92px]',
                    selected && 'border-primary shadow-[inset_0_0_0_1px_var(--color-primary)]',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-11 place-items-center rounded-md',
                      m.available ? 'bg-secondary-soft text-secondary' : 'bg-bg text-text-3',
                    )}
                  >
                    <Icon name={m.icon} className="size-[22px]" />
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <b className={cn('text-[16.5px]', !m.available && 'text-text-2')}>
                      {t(`mode.${m.id}.name` as MessageKey)}
                    </b>
                    <span className="text-text-2 text-sm">
                      {t(`mode.${m.id}.desc` as MessageKey)}
                    </span>
                  </span>
                  <span className="text-text-3 hidden flex-col text-[12.5px] md:flex">
                    {t('select.time')}
                    <b className="text-text text-[14.5px] font-semibold">
                      {t(`mode.${m.id}.time` as MessageKey)}
                    </b>
                  </span>
                  <span className="text-text-3 hidden flex-col text-[12.5px] md:flex">
                    {t('select.best')}
                    <b className="text-text font-mono text-[14.5px] font-semibold">
                      {m.id === 'classic' ? best : '—'}
                    </b>
                  </span>
                  <span className="justify-self-end">
                    {m.available ? <CheckDot on={selected} /> : <ComingSoon />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div
          data-testid="launch-bar"
          className="bg-surface-2 border-border-2 shadow-2 sticky bottom-[calc(64px+var(--safe-bottom)+12px)] z-[5] mt-7 flex items-center justify-between gap-4 rounded-lg border py-3.5 pr-4 pl-[22px] md:bottom-4"
        >
          <div aria-live="polite">
            <span className="text-text-3 text-[13px]">{t('select.selected')}</span>
            <div className="text-lg font-bold" data-testid="launch-selection">
              {contentItem.name} · {t(`mode.${mode}.name` as MessageKey)}
            </div>
            {!href && (
              <div className="text-text-3 text-[13px]">
                {contentItem.available
                  ? t('select.modeUnavailable')
                  : t('select.contentUnavailable')}
              </div>
            )}
          </div>
          {href ? (
            <ButtonLink href={href} size="lg" icon="play" data-testid="launch">
              {t('select.start')}
            </ButtonLink>
          ) : (
            <Button size="lg" icon="lock" disabled data-testid="launch">
              {t('common.comingSoon')}
            </Button>
          )}
        </div>
        {!contentItem.available && (
          <p className="sr-only" role="status">
            {t('select.contentUnavailable')}
          </p>
        )}
        <div className="mt-6">
          <Badge tone="neutral">{t('select.mvpNote')}</Badge>
        </div>
      </main>
      <SiteFooter />
    </SitePage>
  );
}

function CheckDot({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-[22px] flex-none place-items-center rounded-full border-2',
        on ? 'border-primary bg-primary text-primary-ink' : 'border-border-2',
      )}
    >
      {on && <Icon name="check" className="size-3.5" />}
    </span>
  );
}
