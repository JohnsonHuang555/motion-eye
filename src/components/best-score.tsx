'use client';
import { useSyncExternalStore } from 'react';
import { createLocalStorageRepository } from '@/features/game/infrastructure/storage/local-storage-repository';

const subscribe = () => () => undefined;
const read = () => {
  const r = createLocalStorageRepository().bestScore();
  return r.status === 'ok' ? String(r.value) : `!${r.value}`;
};

/** Local best score (client only; rendered as "—" on the server to avoid hydration mismatch). */
export function BestScore() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  if (raw === null) return <BestScoreView value="—" />;
  const failed = raw.startsWith('!');
  const value = failed ? raw.slice(1) : raw;
  return (
    <BestScoreView
      value={value === '0' ? '—' : value}
      note={failed ? '本機紀錄無法讀取' : undefined}
    />
  );
}

function BestScoreView({ value, note }: { value: string; note?: string | undefined }) {
  return (
    <div className="flex flex-col" data-testid="best-score">
      <span className="text-text-3 text-xs">本機最高分</span>
      <span className="font-mono text-2xl font-extrabold" data-testid="best-score-value">
        {value}
      </span>
      {note && <span className="text-danger text-xs">{note}</span>}
    </div>
  );
}
