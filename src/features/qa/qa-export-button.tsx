'use client';
/** "Export QA session (CSV)" — shown only while QA diagnostics are enabled (Phase 2D-1). */
import { useState, useSyncExternalStore } from 'react';
import { useGameSnapshot } from '@/features/game/components/game-context';
import { useSettings } from '@/features/settings/settings-store';
import { useI18n } from '@/i18n/i18n-provider';
import { Button } from '@/ui/button';
import { qaCsv, qaSessionFor, subscribeQa, type QaDevice } from './qa-session';

const DEVICES: readonly QaDevice[] = ['desktop', 'phone', 'tablet', 'other'];

export function QaExportButton() {
  const { t } = useI18n();
  const enabled = useSettings().qaDiagnostics;
  const sessionId = useGameSnapshot((s) => s.sessionId);
  const session = useSyncExternalStore(
    subscribeQa,
    () => qaSessionFor(sessionId),
    () => null,
  );
  const [device, setDevice] = useState<QaDevice>('desktop');
  if (!enabled || !session) return null;
  const download = () => {
    const blob = new Blob([qaCsv(session, device)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `motion-eye-qa-${new Date().toISOString().slice(0, 10)}-${session.qaSessionId}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  return (
    <div
      data-testid="qa-export"
      className="border-border bg-surface mt-4 flex flex-wrap items-center gap-2 rounded-md border p-3 text-[13px]"
    >
      <span className="text-text-2 font-semibold">{t('qa.title')}</span>
      <label className="flex items-center gap-1.5">
        {t('qa.device')}
        <select
          value={device}
          onChange={(e) => setDevice(e.target.value as QaDevice)}
          data-testid="qa-device"
          className="bg-bg border-border text-text min-h-9 rounded-md border px-2"
        >
          {DEVICES.map((d) => (
            <option key={d} value={d}>
              {t(`qa.device.${d}`)}
            </option>
          ))}
        </select>
      </label>
      <Button
        size="sm"
        variant="secondary"
        icon="download"
        onClick={download}
        data-testid="qa-download"
      >
        {t('qa.export', { n: session.rows.filter((r) => r.kind === 'round').length })}
      </Button>
    </div>
  );
}
