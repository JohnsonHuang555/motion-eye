'use client';
/**
 * Practice HUD (Phase 2C). Shows practice progress — never a Classic score, level or lives, so a
 * practice session cannot be mistaken for an official result. Fixed height like the Classic HUD.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { Badge } from '@/ui/badge';
import { IconButton } from '@/ui/icon-button';
import { Icon } from '@/ui/icons';
import { useGameSnapshot } from './game-context';

export function PracticeHud({ onPause, onEnd }: { onPause: () => void; onEnd: () => void }) {
  const { t, sec, pct } = useI18n();
  const config = useGameSnapshot((s) => s.practice?.config ?? null);
  const done = useGameSnapshot((s) => s.stats?.totalAnswered ?? 0);
  const correct = useGameSnapshot((s) => s.stats?.correctCount ?? 0);
  const streak = useGameSnapshot((s) => s.stats?.combo ?? 0);
  const paused = useGameSnapshot((s) => s.phase === 'PAUSED');
  if (!config) return null;
  const limit = config.roundLimit;
  return (
    <header
      aria-label={t('practice.hud.label')}
      data-testid="practice-hud"
      className="phone:h-11 land-short:h-11 phone:gap-2 grid h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4"
    >
      <div className="phone:gap-1.5 flex items-center gap-2">
        <IconButton
          icon="stop"
          label={t('practice.end')}
          onClick={onEnd}
          data-testid="practice-end"
        />
        <IconButton
          icon="pause"
          label={t('practice.pause')}
          onClick={onPause}
          disabled={paused}
          data-testid="practice-pause"
        />
        <Badge tone="blue" icon="target">
          <span className="phone:sr-only">{t('practice.badge')}</span>
        </Badge>
      </div>
      <dl className="phone:gap-3 flex min-w-0 items-center justify-center gap-6 overflow-hidden">
        <HudStat label={t('practice.hud.rounds')} testId="practice-rounds-done">
          {limit === null ? done : `${done} / ${limit}`}
        </HudStat>
        <HudStat label={t('practice.hud.accuracy')} testId="practice-accuracy">
          {done === 0 ? '—' : pct(correct / done)}
        </HudStat>
        <HudStat label={t('practice.hud.streak')} testId="practice-streak" icon>
          {streak}
        </HudStat>
      </dl>
      <div className="text-text-2 flex flex-col items-end font-mono text-[13px] leading-tight font-bold">
        <span data-testid="practice-speed-label">{sec(config.baseDurationMs)}</span>
        <span>{t('practice.digitsShort', { n: config.digits })}</span>
      </div>
    </header>
  );
}

function HudStat({
  label,
  children,
  testId,
  icon,
}: {
  label: string;
  children: React.ReactNode;
  testId: string;
  icon?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center leading-none">
      <dt className="text-text-3 phone:text-[10.5px] mb-1 text-xs font-semibold whitespace-nowrap">
        {label}
      </dt>
      <dd
        className="phone:text-[17px] flex items-center gap-1 font-mono text-[22px] font-extrabold whitespace-nowrap tabular-nums"
        data-testid={testId}
      >
        {icon && <Icon name="flame" className="text-warning size-4" />}
        {children}
      </dd>
    </div>
  );
}
