'use client';
/**
 * Game result (Prototype Page 09) — built only from the finished run's real data. Saving status is
 * always visible; a failed or skipped save never claims a new personal best was recorded, and never
 * blocks viewing the result or retrying.
 */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/i18n-provider';
import { Badge } from '@/ui/badge';
import { Button, ButtonLink } from '@/ui/button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/dialog';
import { Icon } from '@/ui/icons';
import { StatCard } from '@/ui/stat-card';
import { Toast } from '@/ui/toast';
import type { SaveStatus } from '../application/game-controller';
import { prefersReducedMotion } from '@/features/settings/settings-store';
import { mayHandleShortcut } from '../hooks/keyboard-policy';
import { buildResultModel } from '../presentation/result-model';
import { useGame, useGameSnapshot, usePresentation } from './game-context';
import { ScoreChart } from './score-chart';
import { QaExportButton } from '@/features/qa/qa-export-button';

export function GameResult() {
  const { commands } = useGame();
  const { t, num, pct, sec, duration } = useI18n();
  const result = useGameSnapshot((s) => s.result);
  const log = useGameSnapshot((s) => s.answerLog);
  const realSave = useGameSnapshot((s) => s.save);
  const previousBest = usePresentation((s) => s.previousBest);
  const previewFailed = usePresentation((s) => s.previewSaveFailed);
  const [toast, setToast] = useState<string | null>(null);
  const [shareText, setShareText] = useState<string | null>(null);
  const retryRef = useRef<HTMLButtonElement>(null);

  // Development preview only (debug runs are never saved anyway).
  const save: SaveStatus =
    result?.isDebug && previewFailed ? { status: 'failed', error: 'quota-exceeded' } : realSave;

  useEffect(() => {
    retryRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'r' || e.key === 'R') && mayHandleShortcut(e, 'shortcut')) {
        e.preventDefault();
        commands.start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commands]);

  if (!result) return null;
  const model = buildResultModel(result, log ?? [], previousBest, save);

  const share = async () => {
    const url = window.location.origin;
    const text = t('share.text', {
      score: num(result.finalScore),
      level: result.highestPassedLevel > 0 ? `Lv.${result.highestPassedLevel}` : '—',
      combo: num(result.maxCombo),
      accuracy: pct(result.accuracy),
      url,
    });
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Motion Eye', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setToast(t('share.copied'));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return; // user cancelled
      setShareText(text); // manual copy fallback
    }
  };

  return (
    <section
      data-testid="result"
      aria-labelledby="result-title"
      className="animate-view-in mx-auto w-full max-w-(--content) px-4 pt-8 pb-24 sm:px-[max(24px,3vw)] md:pb-12"
    >
      <h1 id="result-title" className="sr-only">
        {t('result.title')}
      </h1>
      <div className="grid items-stretch gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="@container flex flex-col gap-2.5 py-2">
          <div className="flex flex-wrap gap-2">
            <Badge tone="primary">Number Rush · {t('hud.modeClassic')}</Badge>
            <Badge>{t('result.outOfLives')}</Badge>
            {result.isDebug && <Badge tone="neutral">Debug</Badge>}
          </div>
          <span className="text-text-2 mt-2.5 font-semibold">{t('result.finalScore')}</span>
          <CountUp value={result.finalScore} />
          <BestBanner model={model} score={result.finalScore} />
          <SaveLine save={save} />
          <QaExportButton />
          <div className="mt-4 flex flex-col items-start gap-3 max-sm:items-stretch">
            <Button
              ref={retryRef}
              size="xl"
              icon="restart"
              kbd="R"
              onClick={() => commands.start()}
              data-testid="retry"
            >
              {t('result.retry')}
            </Button>
            <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
              <Button variant="secondary" icon="share" onClick={share} data-testid="share">
                {t('result.share')}
              </Button>
              <ButtonLink href="/" variant="ghost" icon="home" data-testid="home-link">
                {t('common.backHome')}
              </ButtonLink>
            </div>
          </div>
        </div>
        <section
          className="bg-surface border-border flex flex-col overflow-hidden rounded-lg border"
          aria-labelledby="chart-title"
        >
          <header className="border-border flex items-center justify-between gap-3 border-b px-5 py-4">
            <h2 id="chart-title" className="flex items-center gap-2 text-base font-bold">
              <Icon name="trend" className="text-text-2 size-[18px]" />
              {t('result.chartTitle')}
            </h2>
            <span className="text-text-3 text-[13px]">{t('result.chartLegend')}</span>
          </header>
          <div className="min-h-[220px] flex-1 p-3">
            <ScoreChart points={model.curve} />
          </div>
        </section>
      </div>

      <dl className="mt-5 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-4 max-sm:gap-3 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
        <StatCard
          icon="target"
          label={t('result.accuracy')}
          value={pct(result.accuracy)}
          testId="result-accuracy"
          sub={t('result.accuracySub', {
            correct: num(result.correctCount),
            total: num(result.totalAnswered),
          })}
        />
        <StatCard
          icon="up"
          label={t('result.highestPassed')}
          value={result.highestPassedLevel > 0 ? `Lv.${result.highestPassedLevel}` : '—'}
          testId="result-highest-level"
          sub={t('result.reached', { level: result.reachedLevel })}
        />
        <StatCard
          icon="bolt"
          label={t('result.fastest')}
          value={model.fastestMs === null ? '—' : sec(model.fastestMs)}
          testId="result-fastest"
          sub={
            model.fastestSpeedMilestone
              ? t('result.fastestMilestone', { sec: sec(model.fastestSpeedMilestone, 1) })
              : t('result.fastestSub')
          }
        />
        <StatCard
          icon="flame"
          label={t('result.maxCombo')}
          value={num(result.maxCombo)}
          testId="result-combo"
        />
        <StatCard
          icon="check"
          label={t('result.correct')}
          value={num(result.correctCount)}
          testId="result-correct"
        />
        <StatCard
          icon="x"
          label={t('result.wrong')}
          value={num(result.wrongCount - result.timeoutCount)}
          testId="result-wrong"
          sub={t('result.wrongSub', { n: num(result.wrongCount) })}
        />
        <StatCard
          icon="clock"
          label={t('result.timeouts')}
          value={num(result.timeoutCount)}
          testId="result-timeouts"
        />
        <StatCard
          icon="timer"
          label={t('result.playTime')}
          value={duration(result.gameDurationMs)}
          testId="result-duration"
        />
      </dl>
      <p className="text-text-3 mt-6 flex items-start gap-1.5 text-[13px]">
        <Icon name="info" className="mt-0.5 size-4 flex-none" />
        {t('result.disclaimer')}
      </p>
      <Toast message={toast} onDone={() => setToast(null)} />
      <Dialog
        open={shareText !== null}
        title={t('result.share')}
        icon="share"
        onClose={() => setShareText(null)}
        actions={
          <Button onClick={() => setShareText(null)} data-autofocus>
            {t('common.done')}
          </Button>
        }
      >
        <p className="bg-bg text-text rounded-[10px] p-3 select-all">{shareText}</p>
        <p className="mt-2">{t('share.manual')}</p>
      </Dialog>
    </section>
  );
}

/** Final score with a short count-up (UI only; skipped with reduced motion). */
function CountUp({ value }: { value: number }) {
  const { num, t } = useI18n();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || value <= 0 || prefersReducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    const D = 900;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / D);
      el.textContent = num(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      el.textContent = num(value);
    };
  }, [value, num]);
  return (
    <>
      <span className="sr-only" data-testid="final-score-full">
        {t('result.finalScoreAria', { score: num(value) })}
      </span>
      <span
        ref={ref}
        data-testid="final-score"
        aria-hidden="true"
        className="font-mono leading-[.95] font-black tracking-[-.03em] whitespace-nowrap tabular-nums"
        // Full score always (no compact form here): the size shrinks only when a long score would
        // not fit the column (≈0.6em per monospace glyph incl. tracking) — P2-02.
        style={{
          fontSize: `min(clamp(64px, 9vw, 112px), calc(100cqi / ${(num(value).length * 0.6).toFixed(2)}))`,
        }}
      >
        {num(value)}
      </span>
    </>
  );
}

function BestBanner({
  model,
  score,
}: {
  model: ReturnType<typeof buildResultModel>;
  score: number;
}) {
  const { t, num } = useI18n();
  const b = model.best;
  if (b.kind === 'below')
    return (
      <p className="text-text-2" data-testid="best-gap">
        {b.gap === 0
          ? t('result.tieBest', { best: num(b.previous) })
          : t('result.gapToBest', { best: num(b.previous), gap: num(b.gap) })}
      </p>
    );
  const saved = b.kind === 'new-best';
  return (
    <div
      role="status"
      data-testid="new-best"
      data-saved={saved}
      className={cn(
        'animate-pb-in inline-flex items-center gap-3 self-start rounded-md border px-4 py-3',
        saved
          ? 'bg-warning-soft text-warning border-warning/35'
          : 'bg-surface border-border text-text-2',
      )}
    >
      <Icon name="star" className="size-6 fill-current" />
      <span className="text-text">
        <b className={cn('mr-1.5', saved ? 'text-warning' : 'text-text-2')}>
          {saved ? t('result.newBest') : t('result.newBestUnsaved')}
        </b>
        {saved
          ? b.previous === null
            ? t('result.firstRecord')
            : t('result.aboveBest', { diff: num(score - b.previous), best: num(b.previous) })
          : b.reason === 'debug'
            ? t('result.unsavedDebug')
            : b.reason === 'pending'
              ? t('result.unsavedPending')
              : b.reason === 'uncertain'
                ? t('result.unsavedUncertain')
                : t('result.unsavedFailed')}
      </span>
    </div>
  );
}

const SAVE_KEY = {
  saved: 'save.saved',
  duplicate: 'save.duplicate',
  'skipped-debug': 'save.skippedDebug',
  'not-saved': 'save.notSaved',
  pending: 'save.pending',
} as const;

function SaveLine({ save }: { save: SaveStatus }) {
  const { t } = useI18n();
  const failed = save.status === 'failed';
  return (
    <p
      data-testid="save-status"
      data-status={save.status}
      className={cn('flex items-center gap-1.5 text-sm', failed ? 'text-danger' : 'text-text-3')}
    >
      <Icon
        name={failed ? 'alert' : save.status === 'saved' ? 'check' : 'info'}
        className="size-4 flex-none"
      />
      {failed && save.error === 'uncertain'
        ? t('save.uncertain') // may have been saved — never "not saved"
        : failed
          ? t('save.failed', { reason: t(`save.error.${save.error}`) })
          : t(SAVE_KEY[save.status])}
    </p>
  );
}
