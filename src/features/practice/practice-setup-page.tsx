'use client';
/**
 * Practice setup (Prototype V1.1 Page 10). Edits a PracticeConfig (always validated), remembers it,
 * and starts /practice/play. Numbers for presets come from the domain (Classic levels from the
 * single difficulty table).
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DATA_CHANGED_EVENT } from '@/features/data/data-events';
import { useHydrated } from '@/lib/use-hydrated';
import { STAGE_WIDTH } from '@/features/game/domain/difficulty';
import {
  applyClassicLevel,
  applyPreset,
  matchesClassicLevel,
  PRACTICE_BASE_STEP_MS,
  PRACTICE_LEVEL_PRESETS,
  PRACTICE_MAX_BASE_MS,
  PRACTICE_MAX_CUSTOM_SECONDS,
  PRACTICE_MIN_BASE_MS,
  PRACTICE_MIN_CUSTOM_SECONDS,
  PRACTICE_PRESETS,
  practiceAnswerTimeMs,
  validatePracticeConfig,
  type PracticeConfig,
  type PracticeRoundLimit,
} from '@/features/game/domain/practice';
import {
  createPracticeRepository,
  PRACTICE_CONFIG_KEY,
} from '@/features/game/infrastructure/storage/practice-repository';

/** Coalescing delay for setup writes (slider drags → one write). */
export const CONFIG_WRITE_DELAY_MS = 300;
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { SiteFooter, SitePage } from '@/site/site-footer';
import { SiteHeader } from '@/site/site-header';
import { Badge } from '@/ui/badge';
import { Button } from '@/ui/button';
import { cn } from '@/ui/cn';
import { Segmented, Slider } from '@/ui/form-controls';
import { Icon } from '@/ui/icons';

/** Approximate target width (logical px) at the stage font size — for the travel-time estimate only. */
const approxTargetWidth = (digits: number) => digits * 67 + 8;

export function PracticeSetupPage() {
  // The stored config is read only after hydration (the server has no localStorage).
  const hydrated = useHydrated();
  return (
    <SitePage>
      <SiteHeader />
      {/* The placeholder reserves a full viewport so the footer does not jump when the form (read from
          local storage after hydration) appears — Phase 2D-1 lab CLS 0.28 → 0 on a 390 × 844 phone. */}
      {hydrated ? <PracticeSetup /> : <main id="main" className="min-h-svh flex-1" />}
      <SiteFooter />
    </SitePage>
  );
}

function PracticeSetup() {
  const { t, sec } = useI18n();
  const router = useRouter();
  const [repo] = useState(() => createPracticeRepository());
  const [config, setConfig] = useState<PracticeConfig>(() => repo.loadConfig());

  // Phase 2D-1 review P2-02 — persistence is NOT a side effect of a state updater (pure under Strict
  // Mode). Changes are coalesced (one localStorage write per pause in slider movement) and flushed on
  // start, unmount and page hide; the play page therefore always reads the last confirmed setup.
  const pending = useRef<PracticeConfig | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    pending.current = null;
    if (next) repo.saveConfig(next); // storage unavailable → kept in memory, practice still playable
  }, [repo]);
  const cancelPending = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
  }, []);
  const schedule = (next: PracticeConfig) => {
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, CONFIG_WRITE_DELAY_MS);
  };
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  // A clear (this tab) or a change / clear of the setup in another tab wins over a pending local write:
  // the pending write is dropped (a cleared setup is never written back) and the setup is re-read.
  useEffect(() => {
    const reload = () => {
      cancelPending();
      setConfig(repo.loadConfig());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === PRACTICE_CONFIG_KEY) reload();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(DATA_CHANGED_EVENT, reload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(DATA_CHANGED_EVENT, reload);
    };
  }, [repo, cancelPending]);

  const update = (patch: Partial<PracticeConfig>) => {
    const next = validatePracticeConfig({ ...config, ...patch });
    setConfig(next);
    schedule(next);
  };
  const replace = (next: PracticeConfig) => {
    setConfig(next);
    schedule(next);
  };

  const travel = config.baseDurationMs * (1 + approxTargetWidth(config.digits) / STAGE_WIDTH);
  const answerMs = practiceAnswerTimeMs(config);
  const dir = { ltr: '→', rtl: '←', random: '⇄' }[config.direction];

  const start = () => {
    cancelPending();
    repo.saveConfig(config); // the setup on screen is the one played (written before navigating)
    router.push('/practice/play');
  };

  return (
    <main
      id="main"
      data-testid="practice-setup"
      className="mx-auto w-full max-w-(--content) flex-1 px-4 pt-6 pb-32 sm:px-[max(24px,3vw)] sm:pt-10"
    >
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(28px,3.4vw,44px)] font-extrabold">{t('practice.title')}</h1>
          <p className="text-text-2 mt-2 max-w-[62ch]">{t('practice.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="blue" icon="info">
            {t('practice.notRecorded')}
          </Badge>
          <Badge tone="primary" icon="pause">
            {t('practice.pausable')}
          </Badge>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <form
          className="bg-surface border-border flex flex-col gap-7 rounded-lg border p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          <Segmented
            legend={t('practice.contentType')}
            value="number"
            onChange={() => undefined}
            options={[
              { value: 'number', label: t('practice.content.number') },
              {
                value: 'word',
                label: t('practice.content.word'),
                disabled: true,
                hint: (
                  <span className="text-warning ml-1.5 text-[10.5px] font-bold">
                    {t('common.soonShort')}
                  </span>
                ),
              },
              {
                value: 'shape',
                label: t('practice.content.shape'),
                disabled: true,
                hint: (
                  <span className="text-warning ml-1.5 text-[10.5px] font-bold">
                    {t('common.soonShort')}
                  </span>
                ),
              },
            ]}
          />

          <section aria-labelledby="pr-presets" className="flex flex-col gap-3">
            <h2 id="pr-presets" className="text-sm font-bold">
              {t('practice.presets')}
            </h2>
            <div className="flex flex-wrap gap-2" data-testid="practice-presets">
              {PRACTICE_PRESETS.map((p) => {
                const on =
                  config.sourceLevel === null &&
                  config.digits === p.digits &&
                  config.baseDurationMs === p.baseDurationMs &&
                  config.answerMode === p.answerMode;
                return (
                  <PresetChip
                    key={p.id}
                    on={on}
                    onClick={() => replace(applyPreset(config, p.id))}
                    testId={`preset-${p.id}`}
                  >
                    {t(`practice.preset.${p.id}` as MessageKey)}
                    <span className="text-text-2 font-mono text-xs">
                      {t('practice.digitsShort', { n: p.digits })} · {sec(p.baseDurationMs)}
                    </span>
                  </PresetChip>
                );
              })}
            </div>
            <h3 className="text-text-2 mt-1 text-[13px] font-semibold">
              {t('practice.levelPresets')}
            </h3>
            <div className="flex flex-wrap gap-2">
              {PRACTICE_LEVEL_PRESETS.map((lv) => (
                <PresetChip
                  key={lv}
                  on={config.sourceLevel === lv && matchesClassicLevel(config, lv)}
                  onClick={() => replace(applyClassicLevel(config, lv))}
                  testId={`level-preset-${lv}`}
                >
                  {t('practice.levelPreset', { level: lv })}
                </PresetChip>
              ))}
            </div>
            <p className="text-text-2 text-[13px]">{t('practice.presetsNote')}</p>
          </section>

          <Slider
            label={t('practice.baseDuration')}
            value={config.baseDurationMs}
            min={PRACTICE_MIN_BASE_MS}
            max={PRACTICE_MAX_BASE_MS}
            step={PRACTICE_BASE_STEP_MS}
            format={(v) => sec(v)}
            onChange={(v) => update({ baseDurationMs: v, sourceLevel: null })}
            testId="practice-speed"
            hint={t('practice.baseDurationHint')}
          />
          <Slider
            label={t('practice.digits')}
            value={config.digits}
            min={2}
            max={8}
            step={1}
            format={(v) => t('practice.digitsShort', { n: v })}
            onChange={(v) => update({ digits: v, sourceLevel: null })}
            testId="practice-digits"
          />

          <div className="grid gap-6 sm:grid-cols-2">
            <Segmented
              legend={t('practice.direction')}
              value={config.direction}
              onChange={(v) => update({ direction: v, sourceLevel: null })}
              testId="practice-direction"
              options={[
                { value: 'ltr', label: t('practice.dir.ltr') },
                { value: 'rtl', label: t('practice.dir.rtl') },
                { value: 'random', label: t('practice.random') },
              ]}
            />
            <Segmented
              legend={t('practice.height')}
              value={config.height}
              onChange={(v) => update({ height: v, sourceLevel: null })}
              testId="practice-height"
              options={[
                { value: 'center', label: t('practice.height.center') },
                { value: 'random', label: t('practice.random') },
              ]}
            />
            <Segmented
              legend={t('practice.answerMode')}
              value={config.answerMode}
              onChange={(v) => update({ answerMode: v, sourceLevel: null })}
              testId="practice-answer"
              options={[
                { value: 'choice', label: t('practice.answer.choice') },
                { value: 'input', label: t('practice.answer.input') },
              ]}
            />
            <Segmented
              legend={t('practice.rounds')}
              value={String(config.roundLimit ?? 'unlimited')}
              onChange={(v) =>
                update({
                  roundLimit: (v === 'unlimited' ? null : Number(v)) as PracticeRoundLimit,
                })
              }
              testId="practice-rounds"
              options={[
                { value: '10', label: '10' },
                { value: '20', label: '20' },
                { value: '50', label: '50' },
                { value: 'unlimited', label: t('practice.unlimited') },
              ]}
            />
          </div>

          <div className="flex flex-col gap-4">
            <Segmented
              legend={t('practice.timer')}
              value={config.timer}
              onChange={(v) => update({ timer: v })}
              testId="practice-timer"
              options={[
                { value: 'off', label: t('practice.timer.off') },
                { value: 'standard', label: t('practice.timer.standard') },
                { value: 'custom', label: t('practice.timer.custom') },
              ]}
            />
            {config.timer === 'custom' && (
              <Slider
                label={t('practice.customSeconds')}
                value={config.customAnswerSeconds}
                min={PRACTICE_MIN_CUSTOM_SECONDS}
                max={PRACTICE_MAX_CUSTOM_SECONDS}
                step={1}
                format={(v) => t('unit.secOnly', { s: v })}
                onChange={(v) => update({ customAnswerSeconds: v })}
                testId="practice-custom-seconds"
              />
            )}
            <p className="text-text-2 text-[13px]">{t('practice.timerHint')}</p>
          </div>
        </form>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--nav-h)+16px)]">
          <section
            aria-labelledby="pr-summary"
            className="bg-surface border-border rounded-lg border p-5"
            data-testid="practice-summary"
          >
            <h2 id="pr-summary" className="flex items-center gap-2 font-bold">
              <Icon name="eye" className="text-primary size-5" />
              {t('practice.summary')}
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <SummaryRow label={t('practice.baseDuration')}>
                {sec(config.baseDurationMs)}
              </SummaryRow>
              <SummaryRow label={t('practice.digits')}>
                {t('practice.digitsShort', { n: config.digits })}
              </SummaryRow>
              <SummaryRow label={t('practice.direction')}>{dir}</SummaryRow>
              <SummaryRow label={t('practice.answerMode')}>
                {t(`practice.answer.${config.answerMode}`)}
              </SummaryRow>
              <SummaryRow label={t('practice.timer')}>
                {Number.isFinite(answerMs) ? sec(answerMs, 0) : t('practice.noLimit')}
              </SummaryRow>
              <SummaryRow label={t('practice.rounds')}>
                {config.roundLimit ?? t('practice.unlimited')}
              </SummaryRow>
              <SummaryRow label={t('practice.travel')} wide>
                ≈ {sec(travel)}
              </SummaryRow>
            </dl>
            {config.sourceLevel !== null && (
              <p className="text-text-2 mt-3 text-[13px]">
                {t('practice.fromLevel', { level: config.sourceLevel })}
              </p>
            )}
          </section>
          <Button
            size="xl"
            icon="play"
            block
            type="button"
            onClick={start}
            data-testid="practice-start"
          >
            {t('practice.start')}
          </Button>
          <p className="bg-surface border-border text-text-2 flex gap-2.5 rounded-md border p-4 text-sm">
            <Icon name="info" className="text-secondary mt-0.5 size-5 flex-none" />
            <span>{t('practice.pauseNote')}</span>
          </p>
        </aside>
      </div>
    </main>
  );
}

function PresetChip({
  on,
  onClick,
  children,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'border-border-2 bg-bg text-text-2 can-hover:hover:text-text flex min-h-11 flex-col items-start justify-center rounded-[10px] border px-3 py-1.5 text-left text-sm font-semibold',
        on && 'border-primary text-primary bg-primary-soft',
      )}
    >
      {children}
    </button>
  );
}

function SummaryRow({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={cn('flex flex-col', wide && 'col-span-2')}>
      <dt className="text-text-2 text-xs">{label}</dt>
      <dd className="font-mono font-bold">{children}</dd>
    </div>
  );
}
