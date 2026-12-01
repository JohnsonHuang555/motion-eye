'use client';
/** Run interrupted (Prototype Page 19). Interrupted runs are never recorded. */
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { Badge } from '@/ui/badge';
import { Button, ButtonLink } from '@/ui/button';
import { Icon, type IconName } from '@/ui/icons';
import type { InterruptionReason } from '../domain/types';
import { useGame, useGameSnapshot } from './game-context';

const REASON_ICON: Record<InterruptionReason, IconName> = {
  'user-exit': 'exit',
  'visibility-hidden': 'tab',
  'stage-resized': 'rotate',
  'orientation-change': 'rotate',
  'route-change': 'exit',
  'renderer-error': 'bug',
  unmount: 'exit',
};

export function InterruptedView() {
  const { commands } = useGame();
  const { t, num } = useI18n();
  const reason = useGameSnapshot((s) => s.interruption) ?? 'user-exit';
  const score = useGameSnapshot((s) => s.stats?.score ?? 0);
  const debug = useGameSnapshot((s) => s.isDebug);
  return (
    <section
      data-testid="interrupted"
      data-reason={reason}
      aria-labelledby="intr-title"
      className="animate-view-in mx-auto flex w-full max-w-[720px] flex-col items-center gap-3.5 px-4 py-10 text-center"
    >
      <div className="bg-warning-soft text-warning grid size-[72px] place-items-center rounded-[20px]">
        <Icon name={REASON_ICON[reason]} className="size-9" />
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Badge tone="warn">Number Rush · {t('hud.modeClassic')}</Badge>
        {debug && <Badge tone="neutral">Debug</Badge>}
      </div>
      <h1 id="intr-title" className="text-[clamp(26px,3.4vw,40px)] font-extrabold">
        {t(`intr.${reason}.title` as MessageKey)}
      </h1>
      <p className="text-text-2 max-w-[52ch]">{t(`intr.${reason}.text` as MessageKey)}</p>
      <div className="bg-surface border-border text-text-2 flex items-start gap-3 rounded-md border px-4 py-3.5 text-left text-sm">
        <Icon name="info" className="text-secondary mt-px size-5 flex-none" />
        <span>{t('intr.notRecorded', { score: num(score) })}</span>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-2.5">
        <Button
          size="lg"
          icon="restart"
          onClick={() => commands.start()}
          data-testid="retry"
          data-autofocus
        >
          {t('intr.retry')}
        </Button>
        <ButtonLink href="/" variant="ghost" size="lg" icon="home" data-testid="home-link">
          {t('common.backHome')}
        </ButtonLink>
      </div>
      {(reason === 'stage-resized' || reason === 'orientation-change') && (
        <p className="text-text-3 text-[13px]">{t('intr.resizeNote')}</p>
      )}
    </section>
  );
}
