'use client';
/**
 * Answer feedback inside the stage (shown for the engine's fixed feedback time — never extended).
 * Correct / Wrong / Time-out each have an icon + text (not colour alone). Extra chips: level up,
 * combo milestone, speed milestone, new personal best, life lost / last life / out of lives.
 * No screen shake, no full-screen flash.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { cn } from '@/ui/cn';
import { Icon, type IconName } from '@/ui/icons';
import { getDifficulty } from '../domain/difficulty';
import { comboMultiplier } from '../domain/scoring';
import { useGameSnapshot, usePresentation } from './game-context';

export function FeedbackOverlay() {
  const { t, num, sec } = useI18n();
  const fb = useGameSnapshot((s) => (s.phase === 'FEEDBACK' ? s.feedback : null));
  const practice = useGameSnapshot((s) => s.mode === 'practice');
  const streak = useGameSnapshot((s) => s.stats?.combo ?? 0);
  const events = usePresentation((s) => (fb ? s.milestones.seen.get(fb.questionId) : undefined));
  if (!fb) return null;
  const ok = fb.outcome === 'correct';
  const late = fb.outcome === 'timeout';
  const chips: { key: string; tone: string; icon: IconName; text: React.ReactNode }[] = [];
  if (fb.leveledUp) {
    const spec = getDifficulty(fb.levelAfter);
    chips.push({
      key: 'up',
      tone: 'bg-secondary-soft text-secondary',
      icon: 'up',
      text: t('fb.levelUp', {
        level: fb.levelAfter,
        digits: spec.digits,
        sec: sec(spec.baseDurationMs),
      }),
    });
  }
  if (events?.comboMilestone)
    chips.push({
      key: 'combo',
      tone: 'bg-warning-soft text-warning',
      icon: 'flame',
      text: t('fb.combo', {
        n: events.comboMilestone,
        mult: comboMultiplier(events.comboMilestone).toFixed(2),
      }),
    });
  if (events?.speedMilestone)
    chips.push({
      key: 'speed',
      tone: 'bg-primary-soft text-primary',
      icon: 'bolt',
      text: t('fb.speed', { sec: sec(events.speedMilestone, 1) }),
    });
  if (events?.newPersonalBest)
    chips.push({
      key: 'pb',
      tone: 'bg-warning-soft text-warning',
      icon: 'star',
      text: t('fb.newBest'),
    });
  if (practice) {
    // Practice: no lives, no level-up, no score — only the current streak.
    if (ok && streak >= 2)
      chips.push({
        key: 'streak',
        tone: 'bg-warning-soft text-warning',
        icon: 'flame',
        text: t('practice.streakChip', { n: streak }),
      });
  } else if (!ok) {
    if (fb.final)
      chips.push({
        key: 'out',
        tone: 'bg-danger-soft text-danger',
        icon: 'x',
        text: t('fb.outOfLives'),
      });
    else if (fb.livesAfter === 1)
      chips.push({
        key: 'last',
        tone: 'bg-danger-soft text-danger',
        icon: 'alert',
        text: t('fb.lastLife'),
      });
    else
      chips.push({
        key: 'life',
        tone: 'bg-surface-2 text-text-2',
        icon: 'minus',
        text: t('fb.lifeLost'),
      });
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 grid place-items-center bg-[rgb(13_21_37/.86)] text-center"
      role="status"
      aria-live="assertive"
    >
      <div
        data-testid="feedback"
        data-outcome={fb.outcome}
        className="animate-fb-in flex flex-col items-center gap-[clamp(8px,1.6cqi,16px)] px-3"
      >
        <div className="flex items-center gap-[clamp(10px,2cqi,20px)]">
          <span
            className={cn(
              'grid place-items-center',
              ok && 'bg-success-soft text-success size-[clamp(40px,8cqi,80px)] rounded-[28%]',
              late && 'bg-warning-soft text-warning size-[clamp(40px,8cqi,80px)] rounded-[28%]',
              !ok &&
                !late &&
                'bg-danger-soft text-danger size-[clamp(48px,9.6cqi,96px)] [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]',
            )}
          >
            <Icon
              name={ok ? 'check' : late ? 'clock' : 'x'}
              className="size-[58%]"
              strokeWidth={2.6}
            />
          </span>
          <span
            className={cn(
              'text-[clamp(26px,5.4cqi,54px)] leading-none font-extrabold',
              ok ? 'text-success' : late ? 'text-warning' : 'text-danger',
            )}
          >
            {ok ? t('fb.correct') : late ? t('fb.timeout') : t('fb.wrong')}
          </span>
          {ok && fb.pointsAwarded > 0 && (
            <span
              data-testid="points"
              className="text-primary font-mono text-[clamp(26px,5.4cqi,54px)] leading-none font-extrabold"
            >
              +{num(fb.pointsAwarded)}
            </span>
          )}
        </div>
        {!ok && (
          <div className="text-text-2 flex flex-wrap items-baseline justify-center text-[clamp(14px,2.4cqi,24px)]">
            {t('fb.answer')}
            {/* Raw ASCII digits — never number-formatted. */}
            <b
              data-testid="expected"
              className="text-text ml-3 font-mono text-[clamp(22px,4cqi,40px)] leading-none font-extrabold tracking-[.04em]"
            >
              {fb.expected}
            </b>
          </div>
        )}
        {chips.length > 0 && (
          <div className="flex flex-wrap justify-center gap-[clamp(6px,1.2cqi,12px)]">
            {chips.map((c) => (
              <span
                key={c.key}
                data-testid={`chip-${c.key}`}
                className={cn(
                  'inline-flex h-[clamp(28px,4.4cqi,44px)] items-center gap-[clamp(5px,1cqi,10px)] rounded-[10px] px-[clamp(9px,1.7cqi,17px)] text-[clamp(12px,2cqi,20px)] font-bold whitespace-nowrap',
                  c.tone,
                )}
              >
                <Icon name={c.icon} className="size-[1.2em]" />
                {c.text}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
