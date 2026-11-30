'use client';
import { useSyncExternalStore } from 'react';
import { APP_VERSION } from '@/config/app';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { createLocalStorageRepository } from '@/features/game/infrastructure/storage/local-storage-repository';

const subscribe = () => () => undefined;
/** Snapshot as a string so useSyncExternalStore gets a stable, comparable value. */
const read = () => {
  const r = createLocalStorageRepository({ appVersion: APP_VERSION }).personalBest(RULESET_VERSION);
  return JSON.stringify({ failed: r.status === 'failed', best: r.value?.bestScore ?? null });
};

/**
 * Personal best of the CURRENT ruleset (client only; "—" on the server to avoid hydration mismatch).
 * Scores of other rulesets are kept in storage but are not shown here: they are not comparable.
 */
export function BestScore() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  if (raw === null) return <BestScoreView value="—" />;
  const { failed, best } = JSON.parse(raw) as { failed: boolean; best: number | null };
  return (
    <BestScoreView
      value={best === null ? '尚無紀錄' : String(best)}
      empty={best === null}
      note={failed ? '本機紀錄無法完整讀取' : undefined}
    />
  );
}

function BestScoreView({
  value,
  note,
  empty = false,
}: {
  value: string;
  note?: string | undefined;
  empty?: boolean;
}) {
  return (
    <div className="flex flex-col" data-testid="best-score">
      <span className="text-text-3 text-xs">本機最高分（{RULESET_VERSION}）</span>
      <span
        className={empty ? 'text-text-3 text-lg font-bold' : 'font-mono text-2xl font-extrabold'}
        data-testid="best-score-value"
        data-empty={empty || undefined}
      >
        {value}
      </span>
      {note && <span className="text-danger text-xs">{note}</span>}
    </div>
  );
}
