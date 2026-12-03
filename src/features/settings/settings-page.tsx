'use client';
/**
 * Settings (Prototype V1.1 Page 18) + local data management (Phase 2C).
 * Language uses the existing locale cookie policy (same as the navigation switcher). Settings changes
 * never touch records; data clearing is separate, scoped, confirmed and reported.
 */
import { useCallback, useState } from 'react';
import { useHydrated } from '@/lib/use-hydrated';
import {
  buildExportCoordinated,
  clearLocalDataCoordinated,
  downloadExport,
  type DataScope,
  type ExportIssue,
  type LocalDataExport,
} from '@/features/data/local-data';
import { useLocalProfile } from '@/features/profile/use-local-profile';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { audioSupported, playSound, unlockAudio } from '@/lib/audio';
import { hapticsSupported, vibrate } from '@/lib/haptics';
import { SiteFooter, SitePage } from '@/site/site-footer';
import { SiteHeader } from '@/site/site-header';
import { Button, ButtonLink } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { Segmented, Slider, Switch } from '@/ui/form-controls';
import { Icon, type IconName } from '@/ui/icons';
import { Toast } from '@/ui/toast';
import { updateSettings, useSettings } from './settings-store';

type ClearAction = 'classic' | 'practice' | 'tutorial' | 'settings' | 'all';

const SCOPES: Record<ClearAction, readonly DataScope[]> = {
  classic: ['classic'],
  practice: ['practice'],
  tutorial: ['tutorial'],
  settings: ['settings'],
  all: ['classic', 'practice', 'tutorial', 'settings'],
};

export function SettingsPage() {
  const { t, locale, setLocale, num } = useI18n();
  const s = useSettings();
  const profile = useLocalProfile();
  const mounted = useHydrated();
  const canVibrate = mounted && hapticsSupported();
  const canAudio = mounted && audioSupported();
  const [confirm, setConfirm] = useState<ClearAction | null>(null);
  /** Result of the last export attempt (shown inline; inside the clear dialog too). */
  const [exportState, setExportState] = useState<ExportState | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const testSound = () => {
    if (!unlockAudio() || !playSound('test', s.masterVolume))
      setToast({ text: t('settings.sound.failed'), tone: 'error' });
  };

  const [busy, setBusy] = useState(false);
  const runClear = async (action: ClearAction) => {
    setBusy(true);
    // Game data: one database transaction per clear; runs started before it are never written back.
    const r = await clearLocalDataCoordinated(SCOPES[action]);
    setBusy(false);
    setConfirm(null);
    setExportState(null);
    const cleared = Object.values(r.scopes).filter((x) => x === 'cleared').length;
    const names = r.failed.map((x) => t(`settings.data.${x}.title` as MessageKey)).join('、');
    setToast(
      r.ok
        ? { text: t(`settings.data.done.${action}` as MessageKey), tone: 'success' }
        : cleared > 0
          ? { text: t('settings.data.partialClear', { failed: names }), tone: 'error' }
          : { text: t('settings.data.failed'), tone: 'error' },
    );
  };

  /** Starts the download; a failure to START it is reported (a started one is not proof of a file). */
  const download = (data: LocalDataExport, empty: boolean) => {
    try {
      const name = downloadExport(data);
      setExportState({
        kind: 'done',
        name,
        empty,
        partial: data.completeness === 'partial',
        historyIncomplete: data.historicalDataStatus === 'possibly-incomplete',
      });
      setToast({ text: t('settings.data.exported', { name }), tone: 'success' });
    } catch {
      setExportState({ kind: 'failed', issues: [{ block: 'storage', kind: 'unavailable' }] });
      setToast({ text: t('settings.data.exportFailed'), tone: 'error' });
    }
  };

  /** Export never clears anything and never closes the clear dialog: two separate player actions. */
  const exportData = async () => {
    const outcome = await buildExportCoordinated(); // one consistent moment across keys
    if (outcome.status === 'failed') {
      setExportState({ kind: 'failed', issues: outcome.issues });
      setToast({ text: t('settings.data.exportFailed'), tone: 'error' });
    } else if (outcome.status === 'partial')
      setExportState({ kind: 'partial', data: outcome.data, issues: outcome.issues });
    else download(outcome.data, outcome.empty);
  };
  const exportPanel = exportState && (
    <ExportStatus
      state={exportState}
      onContinue={(data) => download(data, false)}
      onCancel={() => setExportState(null)}
    />
  );

  return (
    <SitePage>
      <SiteHeader />
      <main
        id="main"
        data-testid="settings"
        className="mx-auto w-full max-w-[860px] flex-1 px-4 pt-6 pb-32 sm:px-[max(24px,3vw)] sm:pt-10"
      >
        <h1 className="text-[clamp(28px,3.4vw,44px)] font-extrabold">{t('settings.title')}</h1>
        <p className="text-text-2 mt-2">{t('settings.subtitle')}</p>

        <Group title={t('settings.general')}>
          <Row icon="globe" title={t('settings.language')} hint={t('settings.languageHint')}>
            <Segmented
              legend={t('settings.language')}
              hideLegend
              value={locale}
              onChange={setLocale}
              testId="settings-language"
              options={[
                { value: 'zh-TW', label: <span lang="zh-Hant">繁體中文</span> },
                { value: 'en', label: <span lang="en">English</span> },
              ]}
            />
          </Row>
        </Group>

        <Group title={t('settings.soundGroup')}>
          <Row
            icon="sound"
            title={t('settings.sound')}
            hint={canAudio || !mounted ? t('settings.soundHint') : t('settings.sound.unsupported')}
          >
            <Switch
              label={t('settings.sound')}
              checked={s.soundEnabled}
              disabled={mounted && !canAudio}
              testId="settings-sound"
              onChange={(on) => {
                if (on) unlockAudio(); // inside the user gesture (autoplay policy)
                updateSettings({ soundEnabled: on });
              }}
            />
          </Row>
          <Row icon="sound" title={t('settings.volume')} hint={null}>
            <div className="flex w-full min-w-[220px] items-end gap-3">
              <div className="flex-1">
                <Slider
                  label={<span className="sr-only">{t('settings.volume')}</span>}
                  value={Math.round(s.masterVolume * 100)}
                  min={0}
                  max={100}
                  step={5}
                  format={(v) => `${v}%`}
                  onChange={(v) => updateSettings({ masterVolume: v / 100 })}
                  testId="settings-volume"
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon="play"
                onClick={testSound}
                disabled={!s.soundEnabled}
                data-testid="settings-sound-test"
              >
                {t('settings.sound.test')}
              </Button>
            </div>
          </Row>
          <Row
            icon="vibrate"
            title={t('settings.haptics')}
            hint={
              canVibrate || !mounted ? t('settings.hapticsHint') : t('settings.haptics.unsupported')
            }
          >
            <Switch
              label={t('settings.haptics')}
              checked={s.hapticEnabled && (canVibrate || !mounted)}
              disabled={mounted && !canVibrate}
              testId="settings-haptics"
              onChange={(on) => {
                updateSettings({ hapticEnabled: on });
                if (on) vibrate('test');
              }}
            />
          </Row>
        </Group>

        <Group title={t('settings.display')}>
          <Row icon="motion" title={t('settings.motion')} hint={t('settings.motionHint')}>
            <Segmented
              legend={t('settings.motion')}
              hideLegend
              value={s.reducedMotion}
              onChange={(v) => updateSettings({ reducedMotion: v })}
              testId="settings-motion"
              options={[
                { value: 'system', label: t('settings.motion.system') },
                { value: 'reduced', label: t('settings.motion.reduced') },
              ]}
            />
          </Row>
          <Row icon="contrast" title={t('settings.contrast')} hint={t('settings.contrastHint')}>
            <Switch
              label={t('settings.contrast')}
              checked={s.highContrast}
              testId="settings-contrast"
              onChange={(on) => updateSettings({ highContrast: on })}
            />
          </Row>
          <div className="mt-2 flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              icon="restart"
              onClick={() => setConfirm('settings')}
              data-testid="settings-reset"
            >
              {t('settings.reset')}
            </Button>
          </div>
        </Group>

        <Group title={t('settings.controls')}>
          <dl className="grid gap-2 text-sm sm:grid-cols-2" data-testid="settings-keys">
            {(
              [
                ['settings.keys.choice', ['1', '2', '3', '4']],
                ['settings.keys.digits', ['0–9']],
                ['settings.keys.delete', ['Backspace', 'Delete']],
                ['settings.keys.confirm', ['Enter']],
                ['settings.keys.pause', ['Esc', 'P']],
                ['settings.keys.retry', ['R']],
              ] as const
            ).map(([k, keys]) => (
              <div
                key={k}
                className="bg-bg border-border flex items-center justify-between gap-3 rounded-md border px-3 py-2"
              >
                <dt>{t(k)}</dt>
                <dd className="flex gap-1">
                  {keys.map((x) => (
                    <kbd key={x}>{x}</kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <ButtonLink href="/how-to-play" variant="secondary" size="sm" icon="help">
              {t('nav.howTo')}
            </ButtonLink>
            <ButtonLink href="/tutorial" variant="secondary" size="sm" icon="play">
              {t('settings.replayTutorial')}
            </ButtonLink>
          </div>
        </Group>

        <Group title={t('settings.data')} testId="settings-data">
          <p className="text-text-2 text-sm">{t('settings.data.intro')}</p>
          <p className="text-text-2 mt-1 text-[13px]" data-testid="settings-data-summary">
            {profile?.health.state === 'unavailable'
              ? t('profile.unavailable.title') // never "0 games" when records cannot be read
              : profile
                ? t('settings.data.summary', {
                    games: num(profile.lifetime.totalGames),
                    records: num(profile.records.length),
                    practice: num(profile.practice.length),
                  })
                : t('common.loading')}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button icon="download" onClick={() => void exportData()} data-testid="data-export">
              {t('settings.data.export')}
            </Button>
          </div>
          <p className="text-text-2 mt-2 text-[13px]">{t('settings.data.exportNote')}</p>
          {confirm === null && exportPanel}
          <ul className="mt-5 flex flex-col gap-2">
            {(['classic', 'practice', 'tutorial', 'all'] as const).map((a) => (
              <li
                key={a}
                className="bg-bg border-border flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3"
              >
                <span className="min-w-0 flex-1 text-sm">
                  <b className="block">{t(`settings.data.${a}.title` as MessageKey)}</b>
                  <span className="text-text-2">{t(`settings.data.${a}.desc` as MessageKey)}</span>
                </span>
                <Button
                  variant="danger"
                  size="sm"
                  icon={a === 'tutorial' ? 'restart' : 'trash'}
                  onClick={() => setConfirm(a)}
                  data-testid={`data-clear-${a}`}
                >
                  {t(`settings.data.${a}.action` as MessageKey)}
                </Button>
              </li>
            ))}
          </ul>
        </Group>

        <Group title={t('settings.qa')} testId="settings-qa">
          <Row icon="bug" title={t('settings.qa.title')} hint={t('settings.qa.hint')}>
            <Switch
              label={t('settings.qa.title')}
              checked={s.qaDiagnostics}
              testId="settings-qa-toggle"
              onChange={(on) => void updateSettings({ qaDiagnostics: on })}
            />
          </Row>
        </Group>

        <Group title={t('settings.account')}>
          <Row icon="user" title={t('profile.guest')} hint={t('settings.accountHint')}>
            <span className="text-warning text-sm font-bold">{t('common.comingSoon')}</span>
          </Row>
        </Group>
      </main>
      <SiteFooter />

      <Dialog
        open={confirm !== null}
        title={confirm ? t(`settings.data.${confirm}.confirmTitle` as MessageKey) : ''}
        icon="alert"
        tone={confirm === 'settings' || confirm === 'tutorial' ? 'warn' : 'danger'}
        onClose={() => {
          setConfirm(null);
          setExportState(null);
        }}
        testId="clear-dialog"
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirm(null);
                setExportState(null);
              }}
              data-autofocus
              data-testid="clear-cancel"
            >
              {t('settings.data.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => confirm && void runClear(confirm)}
              disabled={busy}
              data-testid="clear-confirm"
            >
              {confirm ? t(`settings.data.${confirm}.action` as MessageKey) : ''}
            </Button>
          </>
        }
      >
        {confirm && (
          <>
            <p data-testid="clear-scope">
              {t(`settings.data.${confirm}.confirmBody` as MessageKey)}
            </p>
            {confirm !== 'settings' && confirm !== 'tutorial' && (
              <p className="text-danger mt-2 font-semibold">{t('settings.data.irreversible')}</p>
            )}
            {confirm !== 'settings' && confirm !== 'tutorial' && (
              <button
                type="button"
                onClick={() => void exportData()}
                data-testid="clear-export"
                className="text-secondary mt-3 inline-flex min-h-11 items-center gap-1.5 font-semibold underline"
              >
                <Icon name="download" className="size-4" />
                {t('settings.data.exportFirst')}
              </button>
            )}
            {exportPanel}
          </>
        )}
      </Dialog>
      <Toast message={toast?.text ?? null} tone={toast?.tone ?? 'success'} onDone={clearToast} />
    </SitePage>
  );
}

type ExportState =
  | { kind: 'done'; name: string; empty: boolean; partial: boolean; historyIncomplete: boolean }
  | { kind: 'failed'; issues: readonly ExportIssue[] }
  | { kind: 'partial'; data: LocalDataExport; issues: readonly ExportIssue[] };

/** Inline export result: success / empty / failed, or the explicit partial-export confirmation. */
function ExportStatus({
  state,
  onContinue,
  onCancel,
}: {
  state: ExportState;
  onContinue: (data: LocalDataExport) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const blocks = (issues: readonly ExportIssue[]) =>
    [...new Set(issues.map((i) => t(`settings.data.block.${i.block}` as MessageKey)))].join('、');
  if (state.kind === 'done')
    return (
      <p
        role="status"
        data-testid="export-status"
        data-state={state.partial ? 'partial-done' : state.empty ? 'empty' : 'success'}
        className="bg-success-soft text-text mt-3 rounded-md p-3 text-[13px]"
      >
        {t('settings.data.exportStarted', { name: state.name })}{' '}
        {state.empty && t('settings.data.exportEmpty')}{' '}
        {state.partial && t('settings.data.exportPartialDone')}{' '}
        {state.historyIncomplete && (
          <span data-testid="export-history-incomplete">
            {t('settings.data.exportHistoryIncomplete')}{' '}
          </span>
        )}
        {t('settings.data.exportUnverified')}
      </p>
    );
  if (state.kind === 'failed')
    return (
      <div
        role="alert"
        data-testid="export-status"
        data-state="failed"
        className="bg-danger-soft border-danger/40 text-text mt-3 flex gap-2 rounded-md border p-3 text-[13px]"
      >
        <Icon name="alert" className="text-danger mt-0.5 size-4 flex-none" />
        <p>
          <b className="block">{t('settings.data.exportFailedTitle')}</b>
          {t('settings.data.exportFailedBody', { blocks: blocks(state.issues) })}
        </p>
      </div>
    );
  return (
    <div
      role="alert"
      data-testid="export-partial"
      className="bg-warning-soft border-warning/40 text-text mt-3 rounded-md border p-3 text-[13px]"
    >
      <p className="flex gap-2">
        <Icon name="alert" className="text-warning mt-0.5 size-4 flex-none" />
        <span>
          <b className="block">{t('settings.data.exportPartialTitle')}</b>
          {t('settings.data.exportPartialBody', { blocks: blocks(state.issues) })}
        </span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={onCancel}
          data-testid="export-partial-cancel"
        >
          {t('settings.data.cancel')}
        </Button>
        <Button
          size="sm"
          icon="download"
          onClick={() => onContinue(state.data)}
          data-testid="export-partial-continue"
        >
          {t('settings.data.exportPartialContinue')}
        </Button>
      </div>
    </div>
  );
}

function Group({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section className="mt-10" data-testid={testId} aria-label={title}>
      <h2 className="text-text-2 mb-3 text-sm font-bold tracking-[.04em] uppercase">{title}</h2>
      <div className="bg-surface border-border rounded-lg border p-4 sm:p-5">{children}</div>
    </section>
  );
}

function Row({
  icon,
  title,
  hint,
  children,
}: {
  icon: IconName;
  title: string;
  hint: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="border-border flex flex-wrap items-center gap-x-4 gap-y-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
      <span className="bg-bg text-text-2 grid size-10 flex-none place-items-center rounded-md">
        <Icon name={icon} className="size-5" />
      </span>
      <div className="min-w-[180px] flex-1">
        <b className="block text-[15px]">{title}</b>
        {hint && <span className="text-text-2 text-[13px]">{hint}</span>}
      </div>
      <div className="flex max-w-full min-w-0 items-center max-sm:w-full">{children}</div>
    </div>
  );
}
