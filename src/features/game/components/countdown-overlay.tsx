'use client';
/** 3 · 2 · 1 (1 s each — timing owned by the engine; this only draws it). */
import { useI18n } from '@/i18n/i18n-provider';
import { useGameSnapshot } from './game-context';

export function CountdownOverlay() {
  const { t } = useI18n();
  const countdown = useGameSnapshot((s) => (s.phase === 'COUNTDOWN' ? s.countdown : null));
  const level = useGameSnapshot((s) => s.stats?.level ?? 1);
  // Practice has a fixed difficulty: no Classic label and no level (Review regression check).
  const practice = useGameSnapshot((s) => s.mode === 'practice');
  if (countdown === null) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 grid place-items-center text-center"
      role="status"
    >
      <div className="flex flex-col items-center gap-[clamp(6px,1.6cqi,16px)] px-3">
        <div
          className="text-text-2 text-[clamp(14px,2.4cqi,24px)] font-bold"
          data-testid="countdown-mode"
        >
          Number Rush · {practice ? t('practice.title') : t('hud.modeClassic')}
        </div>
        {!practice && (
          <div className="text-secondary font-mono text-[clamp(16px,3cqi,30px)] leading-none font-extrabold">
            Lv.{level}
          </div>
        )}
        <span className="sr-only">{t('countdown.aria', { n: countdown })}</span>
        <div
          key={countdown}
          data-testid="countdown"
          aria-hidden="true"
          className="animate-count-in font-mono text-[clamp(72px,19cqi,190px)] leading-none font-extrabold"
        >
          {countdown}
        </div>
        <div className="text-text-3 mt-[clamp(0px,1cqi,10px)] flex flex-wrap justify-center gap-x-[clamp(12px,3cqi,32px)] gap-y-1 text-[clamp(12px,2cqi,20px)]">
          <span>{t('countdown.tip1')}</span>
          <span>{t('countdown.tip2')}</span>
          <span>{t('countdown.tip3')}</span>
        </div>
      </div>
    </div>
  );
}
