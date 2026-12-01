'use client';
/**
 * Game HUD (Prototype V1.1 `.hud`). Priority: lives · level · score first, then combo and personal
 * best, then mode label. Lives are three lens icons; lost ones are outlined + struck through, and the
 * last life is also labelled in text (never colour alone). The HUD has a fixed height so updates never
 * move the stage.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { COMPACT_FROM, COMPACT_FROM_NARROW } from '@/i18n/translate';
import { NARROW_HUD_QUERY, useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/icon-button';
import { Icon, LifeGlyph } from '@/ui/icons';
import { START_LIVES } from '../domain/difficulty';
import { comboMultiplier } from '../domain/scoring';
import { useGameSnapshot, usePresentation } from './game-context';

export function GameHud({ onExit }: { onExit: () => void }) {
  const { t } = useI18n();
  return (
    <header
      aria-label={t('hud.label')}
      className="phone:h-11 phone:grid-cols-[auto_minmax(0,1fr)_auto] phone:gap-1.5 land-short:h-11 land-short:grid-cols-[auto_minmax(0,1fr)_auto] land-short:gap-3 grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-4 md:max-lg:grid-cols-[auto_1fr_auto]"
    >
      <div className="phone:gap-2 flex items-center gap-[18px]">
        <IconButton icon="exit" label={t('hud.exit')} onClick={onExit} data-testid="exit" />
        <div className="phone:hidden flex flex-col leading-[1.2]">
          <b className="text-sm font-bold">Number Rush</b>
          <span className="text-text-3 land-short:hidden text-[12.5px]">
            {t('hud.modeClassic')}
          </span>
        </div>
      </div>
      <div className="phone:gap-1.5 land-short:gap-3 flex min-w-0 items-center justify-center gap-[18px]">
        <LifeIndicator />
        <Sep />
        <LevelIndicator />
        <Sep />
        <ComboIndicator />
      </div>
      <div className="flex items-center justify-end gap-[18px]">
        <PersonalBestIndicator />
        <ScoreDisplay />
      </div>
    </header>
  );
}

function Sep() {
  return <span aria-hidden="true" className="bg-border phone:hidden h-7 w-px" />;
}

export function LifeIndicator() {
  const { t } = useI18n();
  const lives = useGameSnapshot((s) => s.stats?.lives ?? START_LIVES);
  const last = lives === 1;
  return (
    <span
      data-testid="lives"
      data-lives={lives}
      role="img"
      aria-label={
        last
          ? t('hud.livesLast', { n: lives, max: START_LIVES })
          : t('hud.lives', { n: lives, max: START_LIVES })
      }
      className="phone:gap-[3px] inline-flex items-center gap-1.5"
    >
      {Array.from({ length: START_LIVES }, (_, i) => {
        const lost = i >= lives;
        return (
          <LifeGlyph
            key={i}
            lost={lost}
            className={cn(
              'phone:size-5 size-[26px] transition-colors duration-(--dur)',
              lost ? 'text-surface-3' : last ? 'text-danger' : 'text-primary',
            )}
          />
        );
      })}
      {last && (
        <span className="text-danger phone:sr-only land-short:sr-only ml-1 text-xs font-bold whitespace-nowrap">
          {t('hud.lastLife')}
        </span>
      )}
    </span>
  );
}

export function LevelIndicator() {
  const level = useGameSnapshot((s) => s.stats?.level ?? s.question?.level ?? 1);
  return (
    <span
      data-testid="level"
      className="bg-secondary-soft text-secondary phone:h-[30px] phone:px-2 inline-flex h-[34px] items-center gap-[3px] rounded-[9px] px-3 font-bold"
    >
      <small className="phone:text-[11px] text-xs font-bold opacity-85">Lv.</small>
      <b className="phone:text-base font-mono text-[19px] leading-none font-extrabold">{level}</b>
    </span>
  );
}

export function ComboIndicator() {
  const { t } = useI18n();
  const combo = useGameSnapshot((s) => s.stats?.combo ?? 0);
  const mult = comboMultiplier(combo);
  const on = combo >= 2;
  return (
    <span
      data-testid="combo"
      className={cn(
        'phone:gap-1 inline-flex items-center gap-2 font-bold',
        on ? 'text-warning' : 'text-text-3',
      )}
    >
      {/* Accessible text instead of aria-label on a generic element (not allowed by ARIA). */}
      <span className="sr-only">{t('hud.combo', { n: combo, mult: mult.toFixed(2) })}</span>
      <Icon name="flame" className="phone:size-4 size-[18px]" />
      <b
        key={combo}
        aria-hidden="true"
        className={cn(
          'phone:text-[17px] font-mono text-[22px] leading-none font-extrabold',
          on ? 'text-warning animate-bump' : 'text-text-2',
        )}
      >
        {combo}
      </b>
      <span
        aria-hidden="true"
        className={cn(
          'phone:hidden land-short:hidden rounded-[6px] px-1.5 py-1 font-mono text-[13px] leading-none font-bold',
          on ? 'bg-warning-soft text-warning' : 'bg-surface-3 text-text-2',
        )}
      >
        ×{mult.toFixed(2)}
      </span>
    </span>
  );
}

export function PersonalBestIndicator() {
  const { t, num, compact } = useI18n();
  const previous = usePresentation((s) => s.previousBest);
  const score = useGameSnapshot((s) => s.stats?.score ?? 0);
  const beaten = previous !== null && score > previous;
  return (
    <span
      data-testid="hud-best"
      className="text-text-3 phone:hidden land-short:hidden flex flex-col text-right text-[12.5px] leading-[1.2] md:max-lg:hidden"
    >
      {beaten ? <span className="text-warning font-bold">{t('hud.newBest')}</span> : t('hud.best')}
      <b
        className={cn(
          'font-mono text-[15px] leading-[1.2] font-bold',
          beaten ? 'text-warning' : 'text-text-2',
        )}
      >
        {previous === null && score === 0 ? (
          '—'
        ) : (
          <>
            <span className="sr-only">{num(Math.max(previous ?? 0, score))}</span>
            <span aria-hidden="true">{compact(Math.max(previous ?? 0, score))}</span>
          </>
        )}
      </b>
    </span>
  );
}

export function ScoreDisplay() {
  const { t, num, compact } = useI18n();
  const narrow = useMediaQuery(NARROW_HUD_QUERY);
  const score = useGameSnapshot((s) => s.stats?.score ?? 0);
  return (
    <span className="flex flex-col leading-none">
      <span
        aria-hidden="true"
        className="text-text-3 phone:hidden land-short:hidden mb-[5px] text-xs font-semibold"
      >
        {t('hud.score')}
      </span>
      {/* The full value is always in the screen-reader text; the visible number is the full
          grouped number, or a compact form for very large values (from 100,000 on narrow HUDs,
          1,000,000 otherwise). The result screen always shows the full score. */}
      <span className="sr-only" data-testid="score-full">
        {t('hud.scoreAria', { score: num(score) })}
      </span>
      <span
        key={score}
        data-testid="score"
        aria-hidden="true"
        className="animate-bump phone:text-[22px] land-short:text-[22px] font-mono text-[30px] leading-none font-extrabold whitespace-nowrap tabular-nums"
      >
        {compact(score, narrow ? COMPACT_FROM_NARROW : COMPACT_FROM)}
      </span>
    </span>
  );
}
