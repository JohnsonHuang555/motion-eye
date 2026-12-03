'use client';
/**
 * Profile (Prototype V1.1 Page 16, guest view) — real local data only:
 * personal bests (per ruleset; the current ruleset never borrows an old one), lifetime statistics
 * (from `lifetimeStats`, so they never drop when old records are pruned), milestones derived from those
 * statistics (no invented dates) and progress charts from the ≤ 200 stored records.
 */
import { useMemo, useState } from 'react';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { ButtonLink } from '@/ui/button';
import { cn } from '@/ui/cn';
import { EmptyState } from '@/ui/empty-state';
import { Segmented } from '@/ui/form-controls';
import { Icon } from '@/ui/icons';
import { SectionHeading } from '@/ui/section-heading';
import { StatCard } from '@/ui/stat-card';
import {
  careerAccuracy,
  milestones,
  rulesetsOf,
  TREND_RANGES,
  trendSeries,
  type TrendMetric,
  type TrendRange,
} from './profile-model';
import { ProfileLoading, ProfileShell } from './profile-shell';
import { TrendChart } from './trend-chart';
import { useLocalProfile } from './use-local-profile';

export function ProfilePage() {
  const { t, num, pct, sec, duration, date } = useI18n();
  const data = useLocalProfile();

  if (!data)
    return (
      <ProfileShell tab="overview" health={null}>
        <ProfileLoading />
      </ProfileShell>
    );

  const life = data.lifetime;
  const current = data.bests.find((b) => b.rulesetVersion === RULESET_VERSION) ?? null;
  const others = data.bests.filter((b) => b.rulesetVersion !== RULESET_VERSION);
  const last = data.records[0] ?? null;
  const acc = careerAccuracy(life);
  const dash = '—';

  return (
    <ProfileShell tab="overview" health={data.health}>
      {data.health.state === 'unavailable' ? (
        <div
          className="bg-surface border-border rounded-lg border"
          data-testid="profile-unavailable"
        >
          <EmptyState
            icon="alert"
            title={t('profile.unavailable.title')}
            text={t('profile.recovery.unavailable')}
          />
        </div>
      ) : life.totalGames === 0 ? (
        <div className="bg-surface border-border rounded-lg border" data-testid="profile-empty">
          <EmptyState
            icon="trend"
            title={t('profile.empty.title')}
            text={t('profile.empty.text')}
            action={
              <ButtonLink href="/play" icon="play">
                {t('home.cta.play')}
              </ButtonLink>
            }
          />
        </div>
      ) : (
        <>
          <section aria-labelledby="pf-bests">
            <SectionHeading id="pf-bests">{t('profile.bests')}</SectionHeading>
            <dl
              className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-4 max-sm:gap-3 lg:grid-cols-[repeat(3,minmax(0,1fr))]"
              data-testid="profile-bests"
            >
              <StatCard
                icon="star"
                label={t('profile.currentBest', { ruleset: RULESET_VERSION })}
                value={current ? num(current.bestScore) : t('home.noRecord')}
                sub={current ? date(current.bestScoreAt) : undefined}
                testId="pf-current-best"
              />
              <StatCard
                icon="medal"
                label={t('profile.careerBest')}
                value={num(life.bestScore)}
                sub={t('profile.careerBestNote')}
                testId="pf-career-best"
              />
              <StatCard
                icon="up"
                label={t('profile.highestLevel')}
                value={life.highestPassedLevel > 0 ? `Lv.${life.highestPassedLevel}` : dash}
                testId="pf-level"
              />
              <StatCard
                icon="flame"
                label={t('profile.maxCombo')}
                value={num(life.maxCombo)}
                testId="pf-combo"
              />
              <StatCard
                icon="bolt"
                label={t('profile.fastest')}
                value={
                  life.fastestSuccessfulBaseDurationMs === null
                    ? dash
                    : sec(life.fastestSuccessfulBaseDurationMs)
                }
                sub={t('profile.fastestNote')}
                testId="pf-fastest"
              />
              <StatCard
                icon="clock"
                label={t('profile.lastGame')}
                value={last ? num(last.finalScore) : dash}
                sub={last ? `${date(last.completedAt)} · ${last.rulesetVersion}` : undefined}
                testId="pf-last"
              />
            </dl>
            {others.length > 0 && (
              <div className="mt-4" data-testid="pf-other-rulesets">
                <h3 className="text-text-2 text-sm font-bold">{t('profile.otherRulesets')}</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {others.map((b) => (
                    <li
                      key={b.rulesetVersion}
                      className="bg-surface border-border rounded-md border px-3 py-2 text-sm"
                    >
                      <span className="text-text-2 font-mono">{b.rulesetVersion}</span>{' '}
                      <b className="font-mono">{num(b.bestScore)}</b>{' '}
                      <span className="text-text-2">
                        {t('profile.gamesCount', { n: num(b.games) })}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-text-2 mt-2 text-[13px]">{t('profile.rulesetNote')}</p>
              </div>
            )}
          </section>

          <section aria-labelledby="pf-life" className="mt-12">
            <SectionHeading id="pf-life">{t('profile.lifetime')}</SectionHeading>
            <dl
              className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-4 max-sm:gap-3 lg:grid-cols-[repeat(4,minmax(0,1fr))]"
              data-testid="profile-lifetime"
            >
              <StatCard
                icon="hash"
                label={t('profile.totalGames')}
                value={num(life.totalGames)}
                testId="pf-games"
              />
              <StatCard
                icon="target"
                label={t('profile.careerAccuracy')}
                value={acc === null ? dash : pct(acc)}
                sub={t('profile.accuracyOf', {
                  correct: num(life.totalCorrect),
                  n: num(life.totalAnswered),
                })}
                testId="pf-accuracy"
              />
              <StatCard
                icon="check"
                label={t('profile.totalCorrect')}
                value={num(life.totalCorrect)}
              />
              <StatCard
                icon="x"
                label={t('profile.totalWrong')}
                value={num(life.totalWrong - life.totalTimeout)}
                sub={t('profile.wrongNote')}
              />
              <StatCard
                icon="clock"
                label={t('profile.totalTimeout')}
                value={num(life.totalTimeout)}
              />
              <StatCard
                icon="timer"
                label={t('profile.playtime')}
                value={duration(life.totalPlaytimeMs)}
                text
              />
              <StatCard
                icon="sun"
                label={t('profile.firstGame')}
                value={life.firstCompletedAt === null ? dash : date(life.firstCompletedAt)}
                text
              />
              <StatCard
                icon="restart"
                label={t('profile.lastPlayed')}
                value={life.lastCompletedAt === null ? dash : date(life.lastCompletedAt)}
                text
              />
            </dl>
          </section>

          <ProgressCharts />

          <section aria-labelledby="pf-ms" className="mt-12">
            <SectionHeading id="pf-ms">{t('profile.milestones')}</SectionHeading>
            <ul
              className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3 md:grid-cols-[repeat(3,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]"
              data-testid="profile-milestones"
            >
              {milestones(life).map((m) => (
                <li
                  key={m.id}
                  data-achieved={m.achieved}
                  className={cn(
                    'bg-surface border-border flex items-center gap-3 rounded-md border p-3',
                    !m.achieved && 'text-text-2',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-9 flex-none place-items-center rounded-full',
                      m.achieved ? 'bg-success-soft text-success' : 'bg-surface-3',
                    )}
                  >
                    <Icon name={m.achieved ? 'check' : 'lock'} className="size-[18px]" />
                  </span>
                  <span className="min-w-0 text-sm font-semibold">
                    {t(`profile.ms.${m.id}` as MessageKey)}
                    <span className="sr-only">
                      {' '}
                      {m.achieved ? t('profile.ms.achieved') : t('profile.ms.notYet')}
                    </span>
                    {m.progress && !m.achieved && (
                      <span className="text-text-2 block font-mono text-xs">
                        {m.progress.current}/{m.progress.target}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-text-2 mt-3 text-[13px]">{t('profile.ms.note')}</p>
          </section>
        </>
      )}
    </ProfileShell>
  );
}

function ProgressCharts() {
  const { t, num, pct } = useI18n();
  const data = useLocalProfile();
  const [metric, setMetric] = useState<TrendMetric>('score');
  const [range, setRange] = useState<TrendRange>(20);
  const [ruleset, setRuleset] = useState<string>(RULESET_VERSION);
  const records = useMemo(() => data?.records ?? [], [data]);
  const rulesets = useMemo(() => rulesetsOf(records, RULESET_VERSION), [records]);
  const points = useMemo(
    () => trendSeries(records, metric, range, ruleset),
    [records, metric, range, ruleset],
  );
  const fmt = (v: number) =>
    metric === 'accuracy'
      ? pct(v)
      : metric === 'level'
        ? `Lv.${Math.round(v)}`
        : num(Math.round(v));
  const metricLabel = t(`profile.metric.${metric}` as MessageKey);
  return (
    <section aria-labelledby="pf-charts" className="mt-12" data-testid="profile-charts">
      <SectionHeading id="pf-charts">{t('profile.progress')}</SectionHeading>
      <div className="bg-surface border-border flex flex-col gap-5 rounded-lg border p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Segmented
            legend={t('profile.chartMetric')}
            value={metric}
            onChange={setMetric}
            testId="chart-metric"
            options={(['score', 'accuracy', 'level', 'combo'] as const).map((m) => ({
              value: m,
              label: t(`profile.metric.${m}` as MessageKey),
            }))}
          />
          <Segmented
            legend={t('profile.chartRange')}
            value={String(range)}
            onChange={(v) => setRange((v === 'all' ? 'all' : Number(v)) as TrendRange)}
            testId="chart-range"
            options={TREND_RANGES.map((r) => ({
              value: String(r),
              label: r === 'all' ? t('profile.rangeAll') : String(r),
            }))}
          />
          <label className="flex min-w-0 flex-col gap-2 text-sm font-bold">
            {t('profile.ruleset')}
            <select
              value={ruleset}
              onChange={(e) => setRuleset(e.target.value)}
              data-testid="chart-ruleset"
              className="bg-bg border-border text-text min-h-11 rounded-md border px-3 font-mono"
            >
              {rulesets.map((r) => (
                <option key={r} value={r}>
                  {r}
                  {r === RULESET_VERSION ? ` (${t('profile.currentRuleset')})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        {points.length === 0 ? (
          <p className="text-text-2 py-10 text-center" data-testid="chart-empty">
            {t('profile.chartEmpty')}
          </p>
        ) : (
          <TrendChart
            points={points}
            format={fmt}
            maxValue={metric === 'accuracy' ? 1 : undefined}
            testId="trend-chart"
            label={t('profile.chartAria', {
              metric: metricLabel,
              n: points.length,
              ruleset,
              first: fmt(points[0]!.value),
              last: fmt(points[points.length - 1]!.value),
            })}
          />
        )}
        <p className="text-text-2 text-[13px]">
          {t('profile.chartNote', { n: num(records.length) })}
        </p>
      </div>
    </section>
  );
}
