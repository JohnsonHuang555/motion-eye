'use client';
/**
 * Game history (Phase 2C): the ≤ 200 stored Classic records (sort, ruleset filter, load more, detail
 * dialog with the stored summary only) and — in a separate view, never mixed or co-sorted — the
 * practice summaries. Stored records have no answer log, so no per-question data is shown.
 */
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { PracticeSummary } from '@/features/game/domain/practice-summary';
import { RULESET_VERSION, type GameRecord } from '@/features/game/domain/types';
import { MAX_RECORDS } from '@/features/game/infrastructure/storage/local-storage-repository';
import { MAX_PRACTICE_SESSIONS } from '@/features/game/infrastructure/storage/practice-repository';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { Badge } from '@/ui/badge';
import { Button, ButtonLink } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { EmptyState } from '@/ui/empty-state';
import { Segmented } from '@/ui/form-controls';
import { Icon } from '@/ui/icons';
import { rulesetsOf, sortHistory, type HistorySort } from './profile-model';
import { ProfileLoading, ProfileShell } from './profile-shell';
import { useLocalProfile } from './use-local-profile';

const PAGE = 20;

export function HistoryPage() {
  const { t } = useI18n();
  const params = useSearchParams();
  const view = params.get('view') === 'practice' ? 'practice' : 'history';
  const data = useLocalProfile();
  return (
    <ProfileShell tab={view === 'practice' ? 'practice' : 'history'} health={data?.health ?? null}>
      {!data ? (
        <ProfileLoading />
      ) : data.health.state === 'unavailable' ? (
        <div
          className="bg-surface border-border rounded-lg border"
          data-testid="history-unavailable"
        >
          <EmptyState
            icon="alert"
            title={t('profile.unavailable.title')}
            text={t('profile.recovery.unavailable')}
          />
        </div>
      ) : view === 'practice' ? (
        <PracticeHistory sessions={data.practice} failed={data.practiceError !== null} />
      ) : (
        <ClassicHistory records={data.records} />
      )}
    </ProfileShell>
  );
}

function ClassicHistory({ records }: { records: readonly GameRecord[] }) {
  const { t, num, pct, sec, duration, dateTime } = useI18n();
  const [sort, setSort] = useState<HistorySort>('newest');
  const [ruleset, setRuleset] = useState<string>('all');
  const [shown, setShown] = useState(PAGE);
  const [detail, setDetail] = useState<GameRecord | null>(null);
  const rulesets = useMemo(() => rulesetsOf(records, RULESET_VERSION), [records]);
  const list = useMemo(
    () => sortHistory(records, sort, ruleset === 'all' ? null : ruleset),
    [records, sort, ruleset],
  );
  /** Ranked by score / accuracy across rule versions: historical reference only, not a ranking. */
  const crossRuleset =
    ruleset === 'all' && (sort === 'score' || sort === 'accuracy') && rulesets.length > 1;

  if (records.length === 0)
    return (
      <div className="bg-surface border-border rounded-lg border" data-testid="history-empty">
        <EmptyState
          icon="layers"
          title={t('history.empty.title')}
          text={t('history.empty.text')}
          action={
            <ButtonLink href="/play" icon="play">
              {t('home.cta.play')}
            </ButtonLink>
          }
        />
      </div>
    );

  return (
    <section aria-labelledby="hist-title" data-testid="history">
      <h2 id="hist-title" className="sr-only">
        {t('profile.tab.history')}
      </h2>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Segmented
          legend={t('history.sort')}
          value={sort}
          onChange={(v) => {
            setSort(v);
            setShown(PAGE);
            // Scores of different rulesets are not comparable (Review P2-04): ranking by score starts
            // with the current ruleset when it has records; "all versions" stays selectable.
            if (v === 'score' && ruleset === 'all' && rulesets.includes(RULESET_VERSION))
              setRuleset(RULESET_VERSION);
          }}
          testId="history-sort"
          options={(['newest', 'oldest', 'score', 'accuracy'] as const).map((s) => ({
            value: s,
            label: t(`history.sort.${s}` as MessageKey),
          }))}
        />
        <label className="flex min-w-0 flex-col gap-2 text-sm font-bold">
          {t('profile.ruleset')}
          <select
            value={ruleset}
            onChange={(e) => {
              setRuleset(e.target.value);
              setShown(PAGE);
            }}
            data-testid="history-ruleset"
            className="bg-bg border-border text-text min-h-11 rounded-md border px-3 font-mono"
          >
            <option value="all">{t('history.allRulesets')}</option>
            {rulesets.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>
      {crossRuleset && (
        <p
          role="note"
          data-testid="history-cross-ruleset"
          className="bg-warning-soft border-warning/40 text-text mt-3 flex gap-2 rounded-md border p-3 text-[13px]"
        >
          <Icon name="alert" className="text-warning mt-0.5 size-4 flex-none" />
          {t('history.crossRuleset')}
        </p>
      )}
      <p className="text-text-2 mt-3 text-[13px]" data-testid="history-count">
        {t('history.count', {
          shown: num(Math.min(shown, list.length)),
          n: num(list.length),
          max: MAX_RECORDS,
        })}
      </p>
      <ul className="mt-3 flex flex-col gap-2" data-testid="history-list">
        {list.slice(0, shown).map((r) => (
          <li key={r.sessionId}>
            <button
              type="button"
              onClick={() => setDetail(r)}
              data-testid="history-row"
              data-session={r.sessionId}
              className="bg-surface border-border can-hover:hover:bg-surface-2 grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-md border px-4 py-3 text-left md:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_auto]"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-semibold">{dateTime(r.completedAt)}</span>
                <span className="text-text-2 truncate text-xs">
                  Number Rush · {t('hud.modeClassic')} ·{' '}
                  <span className="font-mono">{r.rulesetVersion}</span>
                </span>
              </span>
              <span className="text-right font-mono text-lg font-extrabold md:text-left">
                <span className="sr-only">{t('history.col.score')} </span>
                {num(r.finalScore)}
              </span>
              <HistCell label={t('history.col.accuracy')}>{pct(r.accuracy)}</HistCell>
              <HistCell label={t('history.col.level')}>
                {r.highestPassedLevel > 0 ? `Lv.${r.highestPassedLevel}` : '—'}
              </HistCell>
              <HistCell label={t('history.col.combo')}>{num(r.maxCombo)}</HistCell>
              <Icon name="chev" className="text-text-2 hidden size-5 md:block" />
            </button>
          </li>
        ))}
      </ul>
      {shown < list.length && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            onClick={() => setShown((n) => n + PAGE)}
            data-testid="history-more"
          >
            {t('history.loadMore')}
          </Button>
        </div>
      )}
      <Dialog
        open={detail !== null}
        title={t('history.detail.title')}
        icon="layers"
        onClose={() => setDetail(null)}
        testId="history-detail"
        actions={
          <Button onClick={() => setDetail(null)} data-autofocus>
            {t('common.done')}
          </Button>
        }
      >
        {detail && (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <Detail label={t('history.col.completed')}>{dateTime(detail.completedAt)}</Detail>
              <Detail label={t('history.col.mode')}>{t('hud.modeClassic')}</Detail>
              <Detail label={t('history.col.content')}>Number Rush</Detail>
              <Detail label={t('history.col.ruleset')}>{detail.rulesetVersion}</Detail>
              <Detail label={t('history.col.score')}>{num(detail.finalScore)}</Detail>
              <Detail label={t('history.col.accuracy')}>
                {pct(detail.accuracy)} ({detail.correctCount}/{detail.totalAnswered})
              </Detail>
              <Detail label={t('history.col.level')}>
                {detail.highestPassedLevel > 0 ? `Lv.${detail.highestPassedLevel}` : '—'}
              </Detail>
              <Detail label={t('history.col.reached')}>Lv.{detail.reachedLevel}</Detail>
              <Detail label={t('history.col.combo')}>{num(detail.maxCombo)}</Detail>
              <Detail label={t('history.col.fastest')}>
                {detail.fastestSuccessfulBaseDurationMs === null
                  ? '—'
                  : sec(detail.fastestSuccessfulBaseDurationMs)}
              </Detail>
              <Detail label={t('history.col.timeouts')}>{num(detail.timeoutCount)}</Detail>
              <Detail label={t('history.col.duration')}>{duration(detail.gameDurationMs)}</Detail>
            </dl>
            <p className="text-text-2 mt-3 text-[13px]">{t('history.detail.note')}</p>
          </>
        )}
      </Dialog>
    </section>
  );
}

function HistCell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="text-text-2 flex items-baseline gap-1.5 text-sm max-md:col-span-2 max-md:inline-flex">
      <span className="text-text-2 text-xs md:sr-only">{label}</span>
      <span className="font-mono font-semibold">{children}</span>
    </span>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-text-2 text-xs">{label}</dt>
      <dd className="font-mono font-semibold break-words">{children}</dd>
    </div>
  );
}

function PracticeHistory({
  sessions,
  failed,
}: {
  sessions: readonly PracticeSummary[];
  failed: boolean;
}) {
  const { t, num, pct, sec, duration, dateTime } = useI18n();
  const [shown, setShown] = useState(PAGE);
  if (sessions.length === 0)
    return (
      <div
        className="bg-surface border-border rounded-lg border"
        data-testid="practice-history-empty"
      >
        <EmptyState
          icon="target"
          title={t('history.practice.empty')}
          text={failed ? t('history.practice.readFailed') : t('history.practice.emptyText')}
          action={
            <ButtonLink href="/practice" icon="target">
              {t('practice.start')}
            </ButtonLink>
          }
        />
      </div>
    );
  return (
    <section aria-labelledby="ph-title" data-testid="practice-history">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="ph-title" className="text-lg font-bold">
          {t('profile.tab.practice')}
        </h2>
        <Badge tone="blue">{t('practice.notRecorded')}</Badge>
      </div>
      <p className="text-text-2 mt-1 text-[13px]">
        {t('history.practice.note', { n: num(sessions.length), max: MAX_PRACTICE_SESSIONS })}
      </p>
      <ul className="mt-3 flex flex-col gap-2">
        {sessions.slice(0, shown).map((s) => (
          <li
            key={s.id}
            data-testid="practice-history-row"
            className="bg-surface border-border grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-md border px-4 py-3 text-sm md:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]"
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">{dateTime(s.completedAt)}</span>
              <span className="text-text-2 text-xs">
                {sec(s.config.baseDurationMs)} · {t('practice.digitsShort', { n: s.config.digits })}{' '}
                · {t(`practice.answer.${s.config.answerMode}`)}
              </span>
            </span>
            <HistCell label={t('practice.result.accuracy')}>
              {s.rounds === 0 ? '—' : pct(s.accuracy)}
            </HistCell>
            <HistCell label={t('practice.result.rounds')}>{num(s.rounds)}</HistCell>
            <HistCell label={t('practice.result.avgResponse')}>
              {s.averageResponseMs === null ? '—' : sec(s.averageResponseMs)}
            </HistCell>
            <HistCell label={t('practice.result.effective')}>{duration(s.effectiveMs)}</HistCell>
          </li>
        ))}
      </ul>
      {shown < sessions.length && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
            {t('history.loadMore')}
          </Button>
        </div>
      )}
    </section>
  );
}
