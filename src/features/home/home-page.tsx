'use client';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { readTutorialProgress } from '@/features/onboarding/tutorial-progress';
import { useRecordsSummary } from '@/features/records/use-records-summary';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { SiteFooter, SitePage } from '@/site/site-footer';
import { SiteHeader } from '@/site/site-header';
import { Badge } from '@/ui/badge';
import { ButtonLink } from '@/ui/button';
import { ComingSoon } from '@/ui/coming-soon';
import { Icon, type IconName } from '@/ui/icons';
import { SectionHeading } from '@/ui/section-heading';
import { SpeedTrack } from './speed-track';
import { StepArt } from './step-art';

const tutorialSeen = () => readTutorialProgress().status !== null;
const noop = () => () => undefined;

export function HomePage() {
  const { t, locale } = useI18n();
  const seenTutorial = useSyncExternalStore(noop, tutorialSeen, () => true);
  const en = locale === 'en';
  return (
    <SitePage>
      <SiteHeader />
      <main id="main" className="flex flex-1 flex-col">
        <section className="border-border bg-bg overflow-hidden border-b px-4 pt-7 pb-4 sm:px-[max(24px,3vw)] sm:pt-[clamp(32px,5vw,64px)]">
          <div className="mx-auto grid max-w-(--content) items-end gap-8 md:grid-cols-[minmax(0,1fr)_300px]">
            <div>
              <h1 className="flex flex-col gap-2.5 text-(length:--text-hero) leading-none font-black tracking-[-.02em]">
                {en ? 'Motion Eye' : '極速之眼'}
                <span className="text-text-2 text-[.3em] font-bold tracking-normal">
                  {en ? '極速之眼' : 'Motion Eye'}
                </span>
              </h1>
              <p className="text-primary mt-[18px] font-mono text-[clamp(18px,2vw,24px)] leading-[1.3] font-bold tracking-[-.01em]">
                See Fast. Think Fast. Rank Up.
              </p>
              <p className="text-text-2 mt-3 max-w-[54ch] text-base sm:text-[17px]">
                {t('home.lede')}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <ButtonLink
                  href="/play"
                  size="xl"
                  icon="play"
                  data-testid="start"
                  className="max-sm:flex-1 max-sm:px-4 max-sm:text-[17px]"
                >
                  {t('home.cta.play')}
                </ButtonLink>
                <ButtonLink
                  href="/tutorial"
                  variant="secondary"
                  size="xl"
                  data-testid="cta-tutorial"
                  className="max-sm:flex-1 max-sm:px-4 max-sm:text-[17px]"
                >
                  {t('home.cta.tutorial')}
                </ButtonLink>
              </div>
              <p className="text-text-3 mt-4 flex items-center gap-2 text-[13.5px]">
                <Icon name="info" className="size-4 flex-none" />
                {seenTutorial ? t('home.meta') : t('home.metaFirstTime')}
              </p>
            </div>
            <PersonalBestCard />
          </div>
          <SpeedTrack />
        </section>

        <div className="mx-auto w-full max-w-(--content) px-4 pt-2 pb-16 sm:px-[max(24px,3vw)]">
          <section className="mt-6" aria-labelledby="home-modes">
            <SectionHeading
              id="home-modes"
              trailing={
                <Link
                  href="/play/select"
                  className="text-secondary inline-flex min-h-9 items-center gap-1 text-[14.5px] font-semibold no-underline"
                >
                  {t('home.allModes')}
                  <Icon name="chev" className="size-4" />
                </Link>
              }
            >
              {t('home.modesTitle')}
            </SectionHeading>
            <ModeStrip />
          </section>

          <section className="mt-12" aria-labelledby="home-more">
            <SectionHeading id="home-more">{t('home.moreTitle')}</SectionHeading>
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-3">
              {(
                [
                  ['target', '/practice', 'home.more.practice', 'home-practice'],
                  ['user', '/profile', 'home.more.profile', 'home-profile'],
                  ['help', '/how-to-play', 'home.more.howTo', 'home-how-to'],
                ] as const
              ).map(([icon, href, key, testId]) => (
                <li key={href}>
                  <Link
                    href={href}
                    data-testid={testId}
                    className="bg-surface border-border text-text can-hover:hover:bg-surface-2 can-hover:hover:border-border-2 flex h-full flex-col gap-2.5 rounded-lg border p-5 no-underline transition-colors"
                  >
                    <span className="bg-secondary-soft text-secondary grid size-[46px] place-items-center rounded-md">
                      <Icon name={icon} className="size-6" />
                    </span>
                    <b className="text-[17px]">{t(`${key}.title` as MessageKey)}</b>
                    <span className="text-text-2 text-sm">{t(`${key}.text` as MessageKey)}</span>
                    <span className="text-secondary mt-auto inline-flex items-center gap-1 pt-1 text-sm font-bold">
                      {t(`${key}.cta` as MessageKey)}
                      <Icon name="chev" className="size-4" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-12" aria-labelledby="home-how">
            <SectionHeading id="home-how">{t('home.howTitle')}</SectionHeading>
            <ol className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
              {([1, 2, 3] as const).map((n) => (
                <li
                  key={n}
                  className="border-border grid grid-cols-[120px_1fr] gap-x-3.5 gap-y-1.5 rounded-lg border p-[18px] md:flex md:flex-col"
                >
                  <div className="row-span-2 md:mb-2">
                    <StepArt step={n} />
                  </div>
                  <b className="flex items-center text-base">
                    <span className="bg-primary-soft text-primary mr-2 inline-grid size-[22px] place-items-center rounded-[6px] font-mono text-xs font-extrabold">
                      {n}
                    </span>
                    {t(`home.step${n}.title` as MessageKey)}
                  </b>
                  <span className="text-text-2 text-sm">
                    {t(`home.step${n}.text` as MessageKey)}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-12" aria-labelledby="home-soon">
            <SectionHeading id="home-soon">{t('home.futureTitle')}</SectionHeading>
            <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  ['board', 'home.future.leaderboard'],
                  ['sun', 'home.future.daily'],
                  ['ranked', 'home.future.ranked'],
                ] as const satisfies readonly (readonly [IconName, string])[]
              ).map(([icon, key]) => (
                <li
                  key={key}
                  data-testid="future-feature"
                  className="bg-surface border-border flex flex-col gap-2.5 rounded-lg border p-5"
                >
                  <div className="flex items-start justify-between">
                    <span className="bg-bg text-text-3 grid size-[46px] place-items-center rounded-md">
                      <Icon name={icon} className="size-6" />
                    </span>
                    <ComingSoon />
                  </div>
                  <b className="text-text-2 text-[17px]">{t(`${key}.title` as MessageKey)}</b>
                  <p className="text-text-3 text-sm">{t(`${key}.text` as MessageKey)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </SitePage>
  );
}

function PersonalBestCard() {
  const { t, num } = useI18n();
  const summary = useRecordsSummary();
  const best = summary?.best ?? null;
  const dateFmt = new Intl.DateTimeFormat(useI18n().locale === 'en' ? 'en-US' : 'zh-TW', {
    month: 'numeric',
    day: 'numeric',
  });
  return (
    <aside
      aria-labelledby="pb-label"
      data-testid="best-score"
      className="bg-surface border-border flex flex-col gap-1.5 rounded-lg border p-[22px] max-md:flex-row max-md:flex-wrap max-md:items-baseline max-md:gap-x-3.5 max-md:gap-y-1 max-md:p-4"
    >
      <span id="pb-label" className="text-text-2 text-[13.5px] font-semibold">
        {t('home.pb.label')}
      </span>
      <span
        data-testid="best-score-value"
        data-empty={summary && best === null ? 'true' : undefined}
        className={
          best === null
            ? 'text-text-2 text-2xl font-bold md:text-[28px]'
            : 'font-mono text-[32px] leading-none font-extrabold tracking-[-.02em] md:text-[46px]'
        }
      >
        {summary === null || (summary.readFailed && best === null)
          ? '—'
          : best === null
            ? t('home.pb.none')
            : num(best)}
      </span>
      <span className="text-text-3 text-[13.5px] max-md:basis-full">
        {summary?.readFailed
          ? t('home.pb.readFailed')
          : summary?.last
            ? t('home.pb.last', {
                score: num(summary.last.score),
                level: summary.last.reachedLevel,
                date: dateFmt.format(summary.last.completedAt),
              })
            : t('home.pb.firstRun')}
      </span>
      {summary && summary.totalGames > 0 && (
        <span className="text-text-3 text-[13px]">
          {t('home.pb.totalGames', { n: num(summary.totalGames) })}
        </span>
      )}
    </aside>
  );
}

function ModeStrip() {
  const { t, num } = useI18n();
  const summary = useRecordsSummary();
  return (
    <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-[1.6fr_repeat(3,minmax(0,1fr))]">
      <Link
        href="/play"
        data-testid="mode-number-classic"
        className="bg-surface border-primary text-text can-hover:hover:bg-surface-2 relative flex flex-col gap-2.5 overflow-hidden rounded-lg border p-[22px] no-underline shadow-[inset_0_0_0_1px_rgb(45_212_191/.15)] transition-colors md:col-span-3 lg:col-span-1"
      >
        <div className="flex items-start justify-between">
          <span className="bg-primary-soft text-primary grid size-[46px] place-items-center rounded-md">
            <Icon name="hash" className="size-6" />
          </span>
          <Badge tone="primary">{t('common.live')}</Badge>
        </div>
        <div className="text-[22px] font-extrabold">
          Number Rush
          <small className="text-text-2 block text-[13.5px] font-semibold">
            {t('home.mode.numberClassic')}
          </small>
        </div>
        <div
          aria-hidden="true"
          className="text-surface-3 pointer-events-none absolute top-1/2 right-[22px] -translate-y-[40%] font-mono text-[clamp(36px,4.6vw,60px)] font-extrabold tracking-[.04em]"
        >
          5832
        </div>
        <div className="text-text-3 mt-auto flex flex-wrap gap-4 pt-2 text-[13px]">
          <span>
            {t('common.best')}{' '}
            <b className="text-text font-mono">{summary?.best != null ? num(summary.best) : '—'}</b>
          </span>
          <span>{t('home.mode.duration')}</span>
        </div>
        <span className="text-primary mt-1 inline-flex items-center gap-1 font-bold">
          {t('home.mode.start')}
          <Icon name="chev" className="size-[18px]" />
        </span>
      </Link>
      {(
        [
          ['Word Flash', 'content.word.sub', 'word'],
          ['Shape Tracker', 'content.shape.sub', 'shape'],
          ['Mixed Challenge', 'content.mixed.sub', 'mixed'],
        ] as const
      ).map(([name, sub, icon]) => (
        <div
          key={name}
          aria-disabled="true"
          className="bg-surface border-border text-text-2 flex flex-col gap-2.5 rounded-lg border p-5 max-sm:flex-row max-sm:items-center"
        >
          <div className="flex items-start justify-between max-sm:order-2 max-sm:ml-auto">
            <span className="bg-bg text-text-3 grid size-[46px] place-items-center rounded-md max-sm:hidden">
              <Icon name={icon} className="size-6" />
            </span>
            <ComingSoon />
          </div>
          <div className="text-[17px] font-bold">
            {name}
            <small className="text-text-3 mt-0.5 block text-[13px] font-semibold">{t(sub)}</small>
          </div>
        </div>
      ))}
    </div>
  );
}
