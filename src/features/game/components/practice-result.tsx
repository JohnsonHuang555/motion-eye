'use client';
/**
 * Practice result (Phase 2C). Shows only practice numbers — no Classic score, no personal best.
 * Average answer time = mean over submitted answers (time-outs excluded, shown separately).
 */
import { QaExportButton } from '@/features/qa/qa-export-button';
import { useI18n } from '@/i18n/i18n-provider';
import { Badge } from '@/ui/badge';
import { Button, ButtonLink } from '@/ui/button';
import { Icon } from '@/ui/icons';
import { StatCard } from '@/ui/stat-card';
import { useGame, useGameSnapshot } from './game-context';

export function PracticeResult() {
  const { t, sec, pct, duration, num } = useI18n();
  const { commands } = useGame();
  const summary = useGameSnapshot((s) => s.practice?.summary ?? null);
  const config = useGameSnapshot((s) => s.practice?.config ?? null);
  const save = useGameSnapshot((s) => s.save);
  if (!summary || !config) return null;
  const answerMs =
    config.timer === 'off'
      ? t('practice.noLimit')
      : config.timer === 'custom'
        ? sec(config.customAnswerSeconds * 1000, 0)
        : t('practice.timer.standard');
  const saveText =
    save.status === 'saved' || save.status === 'duplicate'
      ? t('practice.result.saved')
      : save.status === 'failed'
        ? t('practice.result.saveFailed')
        : t('practice.result.notSaved');
  return (
    <section
      data-testid="practice-result"
      aria-labelledby="practice-result-title"
      className="animate-view-in mx-auto w-full max-w-(--content) px-4 pt-8 pb-24 sm:px-[max(24px,3vw)] md:pb-12"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="blue" icon="target">
          {t('practice.badge')}
        </Badge>
        <Badge>
          {summary.endedBy === 'limit'
            ? t('practice.result.byLimit')
            : t('practice.result.byPlayer')}
        </Badge>
      </div>
      <h1 id="practice-result-title" className="mt-3 text-[clamp(28px,3.4vw,44px)] font-extrabold">
        {t('practice.result.title')}
      </h1>
      <p className="text-text-2 mt-1" data-testid="practice-result-config">
        {t('practice.result.config', {
          speed: sec(config.baseDurationMs),
          digits: config.digits,
          answer: t(`practice.answer.${config.answerMode}`),
          timer: answerMs,
        })}
      </p>
      <p
        className="text-text-2 mt-2 flex items-center gap-1.5 text-[13px]"
        data-testid="practice-save"
      >
        <Icon name="info" className="size-4" />
        {saveText}
      </p>
      <QaExportButton />

      <dl className="mt-6 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-4 max-sm:gap-3 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
        <StatCard
          icon="target"
          label={t('practice.result.accuracy')}
          value={summary.rounds === 0 ? '—' : pct(summary.accuracy)}
          sub={t('practice.result.correctOf', { correct: summary.correct, n: summary.rounds })}
          testId="pr-accuracy"
        />
        <StatCard
          icon="hash"
          label={t('practice.result.rounds')}
          value={num(summary.rounds)}
          testId="pr-rounds"
        />
        <StatCard
          icon="check"
          label={t('practice.result.correct')}
          value={num(summary.correct)}
          testId="pr-correct"
        />
        <StatCard
          icon="x"
          label={t('practice.result.wrong')}
          value={num(summary.wrong)}
          testId="pr-wrong"
        />
        <StatCard
          icon="clock"
          label={t('practice.result.timeouts')}
          value={num(summary.timeouts)}
          testId="pr-timeouts"
        />
        <StatCard
          icon="flame"
          label={t('practice.result.streak')}
          value={num(summary.maxStreak)}
          testId="pr-streak"
        />
        <StatCard
          icon="bolt"
          label={t('practice.result.avgResponse')}
          value={summary.averageResponseMs === null ? '—' : sec(summary.averageResponseMs)}
          sub={t('practice.result.avgResponseNote', { n: summary.submitted })}
          testId="pr-avg"
        />
        <StatCard
          icon="timer"
          label={t('practice.result.effective')}
          value={duration(summary.effectiveMs)}
          text
          sub={
            summary.pausedMs > 0
              ? t('practice.result.pausedFor', { time: duration(summary.pausedMs) })
              : undefined
          }
          testId="pr-effective"
        />
      </dl>

      <div className="mt-8 flex flex-wrap gap-3 max-sm:flex-col max-sm:items-stretch">
        <Button
          size="lg"
          icon="restart"
          onClick={() => commands.start({ practice: config })}
          data-testid="practice-again"
        >
          {t('practice.result.again')}
        </Button>
        <ButtonLink href="/practice" variant="secondary" size="lg" icon="gear">
          {t('practice.result.adjust')}
        </ButtonLink>
        <ButtonLink href="/" variant="ghost" size="lg" icon="home">
          {t('common.backHome')}
        </ButtonLink>
      </div>
      <p className="text-text-2 mt-6 text-[13px]">{t('practice.result.disclaimer')}</p>
    </section>
  );
}
