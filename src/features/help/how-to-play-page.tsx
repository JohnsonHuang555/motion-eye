'use client';
/**
 * How to Play (Prototype V1.1 Page 20). Every rule number is read from the domain configuration
 * (difficulty.ts, scoring.ts, practice.ts) — there is no second, hand-maintained table.
 */
import {
  CHOICE_ANSWER_MS,
  CORRECT_ANSWERS_PER_LEVEL,
  COUNTDOWN_STEPS,
  difficultyTable,
  FEEDBACK_MS,
  INPUT_ANSWER_MS,
  INPUT_MODE_FROM_LEVEL,
  MAX_DIGITS,
  MIN_BASE_DURATION_MS,
  MODE_SWITCH_NOTICE_MS,
  READY_MAX_MS,
  READY_MIN_MS,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  START_LIVES,
} from '@/features/game/domain/difficulty';
import { MAX_PRACTICE_SESSIONS } from '@/features/game/infrastructure/storage/practice-repository';
import { MAX_RECORDS } from '@/features/game/infrastructure/storage/local-storage-repository';
import {
  COMBO_STEPS_MAX,
  comboMultiplier,
  MAX_COMBO_MULTIPLIER,
  pointsFor,
} from '@/features/game/domain/scoring';
import { RULESET_VERSION } from '@/features/game/domain/types';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { SiteFooter, SitePage } from '@/site/site-footer';
import { SiteHeader } from '@/site/site-header';
import { ButtonLink } from '@/ui/button';
import { Icon, type IconName } from '@/ui/icons';

const SECTIONS = [
  'goal',
  'classic',
  'lives',
  'answers',
  'zeros',
  'timing',
  'combo',
  'levels',
  'speed',
  'controls',
  'interrupt',
  'practice',
  'data',
  'rest',
] as const;

/** Combo at which the multiplier reaches its cap (derived from scoring.ts). */
const MAX_COMBO_STEP = COMBO_STEPS_MAX + 1;

export function HowToPlayPage() {
  const { t, sec } = useI18n();
  const rows = difficultyTable(21);
  const capMult = MAX_COMBO_MULTIPLIER;
  const h = (id: (typeof SECTIONS)[number]) => t(`how.${id}.title` as MessageKey);

  return (
    <SitePage>
      <SiteHeader />
      <main
        id="main"
        data-testid="how-to-play"
        className="mx-auto w-full max-w-[920px] flex-1 px-4 pt-6 pb-32 sm:px-[max(24px,3vw)] sm:pt-10"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[clamp(28px,3.4vw,44px)] font-extrabold">{t('how.title')}</h1>
            <p className="text-text-2 mt-2 max-w-[62ch]">{t('how.subtitle')}</p>
          </div>
          <ButtonLink href="/tutorial" variant="secondary" icon="play">
            {t('how.tryTutorial')}
          </ButtonLink>
        </div>

        <nav aria-label={t('how.sections')} className="mt-6 flex flex-wrap gap-2">
          {SECTIONS.map((id) => (
            <a
              key={id}
              href={`#how-${id}`}
              className="bg-surface border-border text-text-2 can-hover:hover:text-text inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-semibold no-underline"
            >
              {h(id)}
            </a>
          ))}
        </nav>

        <Sec id="goal" icon="eye" title={h('goal')}>
          <p>{t('how.goal.text')}</p>
        </Sec>

        <Sec id="classic" icon="eye" title={h('classic')}>
          <ol className="list-decimal space-y-2 pl-5">
            <li>{t('how.classic.r1', { steps: COUNTDOWN_STEPS })}</li>
            <li>{t('how.classic.r2', { min: sec(READY_MIN_MS, 1), max: sec(READY_MAX_MS, 1) })}</li>
            <li>{t('how.classic.r3')}</li>
            <li>{t('how.classic.r4', { n: CORRECT_ANSWERS_PER_LEVEL })}</li>
          </ol>
          <p className="text-text-2 mt-3">{t('how.classic.note')}</p>
        </Sec>

        <Sec id="lives" icon="target" title={h('lives')}>
          <p>{t('how.lives.text', { n: START_LIVES })}</p>
        </Sec>

        <Sec id="answers" icon="keyboard" title={h('answers')}>
          <p>
            {t('how.answers.choice', {
              to: INPUT_MODE_FROM_LEVEL - 1,
              sec: sec(CHOICE_ANSWER_MS, 0),
            })}
          </p>
          <p className="mt-2">
            {t('how.answers.input', {
              from: INPUT_MODE_FROM_LEVEL,
              sec: sec(INPUT_ANSWER_MS, 0),
              notice: sec(MODE_SWITCH_NOTICE_MS, 1),
            })}
          </p>
        </Sec>

        <Sec id="zeros" icon="hash" title={h('zeros')}>
          <p>{t('how.zeros.text', { max: MAX_DIGITS })}</p>
          <div aria-hidden="true" className="mt-3 flex gap-1.5">
            {['0', '4', '2', '7'].map((d, i) => (
              <span
                key={i}
                className="bg-bg border-border-2 grid h-12 w-10 place-items-center rounded-[10px] border font-mono text-xl font-extrabold"
              >
                {d}
              </span>
            ))}
          </div>
        </Sec>

        <Sec id="timing" icon="timer" title={h('timing')}>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>{t('how.timing.choice', { sec: sec(CHOICE_ANSWER_MS, 0) })}</li>
            <li>{t('how.timing.input', { sec: sec(INPUT_ANSWER_MS, 0) })}</li>
            <li>{t('how.timing.deadline')}</li>
            <li>{t('how.timing.feedback', { sec: sec(FEEDBACK_MS, 1) })}</li>
          </ul>
        </Sec>

        <Sec id="combo" icon="flame" title={h('combo')}>
          <p
            className="bg-bg border-border rounded-md border px-4 py-3 font-mono text-sm"
            data-testid="score-formula"
          >
            Score = round(100 × Level × ComboMultiplier)
            <br />
            ComboMultiplier = 1 + min(Combo − 1, 10) × 0.05 ≤ {capMult.toFixed(2)}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[320px] text-sm">
              <thead className="text-text-3 text-left">
                <tr>
                  <th className="py-2 font-semibold">{t('how.combo.case')}</th>
                  <th className="py-2 text-right font-semibold">{t('how.combo.mult')}</th>
                  <th className="py-2 text-right font-semibold">{t('how.combo.points')}</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {(
                  [
                    [5, 1],
                    [5, 5],
                    [5, MAX_COMBO_STEP],
                    [10, MAX_COMBO_STEP],
                  ] as const
                ).map(([lv, c]) => (
                  <tr key={`${lv}-${c}`} className="border-border border-t">
                    <td className="py-2">
                      Lv.{lv} · Combo {c}
                    </td>
                    <td className="py-2 text-right">×{comboMultiplier(c).toFixed(2)}</td>
                    <td className="py-2 text-right">{pointsFor(lv, c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-text-2 mt-3">{t('how.combo.note', { cap: capMult.toFixed(2) })}</p>
        </Sec>

        <Sec id="levels" icon="up" title={h('levels')}>
          <p className="text-text-2">{t('how.levels.intro', { ruleset: RULESET_VERSION })}</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm" data-testid="difficulty-table">
              <thead className="text-text-3 text-left">
                <tr>
                  <th className="py-2 font-semibold">Lv</th>
                  <th className="py-2 font-semibold">{t('how.levels.digits')}</th>
                  <th className="py-2 text-right font-semibold">{t('how.levels.base')}</th>
                  <th className="py-2 font-semibold">{t('how.levels.direction')}</th>
                  <th className="py-2 font-semibold">{t('how.levels.height')}</th>
                  <th className="py-2 font-semibold">{t('how.levels.answer')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.level} className="border-border border-t">
                    <td className="py-1.5 font-mono">
                      {r.level}
                      {i === rows.length - 1 ? '+' : ''}
                    </td>
                    <td className="py-1.5 font-mono">{r.digits}</td>
                    <td className="py-1.5 text-right font-mono">{sec(r.baseDurationMs)}</td>
                    <td className="py-1.5">
                      {r.direction === 'ltr' ? t('practice.dir.ltr') : t('practice.random')}
                    </td>
                    <td className="py-1.5">
                      {r.height === 'center' ? t('practice.height.center') : t('practice.random')}
                    </td>
                    <td className="py-1.5">{t(`practice.answer.${r.answerMode}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-text-3 mt-3 text-[13px]">
            {t('how.levels.note', { min: sec(MIN_BASE_DURATION_MS) })}
          </p>
        </Sec>

        <Sec id="speed" icon="bolt" title={h('speed')}>
          <dl className="space-y-3">
            <div>
              <dt className="font-bold">{t('how.speed.baseTitle')}</dt>
              <dd className="text-text-2">
                {t('how.speed.base', { w: STAGE_WIDTH, h: STAGE_HEIGHT })}
              </dd>
            </div>
            <div>
              <dt className="font-bold">{t('how.speed.actualTitle')}</dt>
              <dd className="text-text-2">{t('how.speed.actual')}</dd>
            </div>
          </dl>
        </Sec>

        <Sec id="controls" icon="desktop" title={h('controls')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="bg-bg border-border rounded-md border p-4">
              <h3 className="flex items-center gap-2 font-bold">
                <Icon name="desktop" className="size-5" />
                {t('how.controls.desktop')}
              </h3>
              <p className="text-text-2 mt-2 text-sm">{t('how.controls.desktopText')}</p>
            </div>
            <div className="bg-bg border-border rounded-md border p-4">
              <h3 className="flex items-center gap-2 font-bold">
                <Icon name="mobile" className="size-5" />
                {t('how.controls.mobile')}
              </h3>
              <p className="text-text-2 mt-2 text-sm">{t('how.controls.mobileText')}</p>
            </div>
          </div>
        </Sec>

        <Sec id="interrupt" icon="alert" title={h('interrupt')}>
          <p>{t('how.interrupt.text')}</p>
        </Sec>

        <Sec id="practice" icon="target" title={h('practice')}>
          <p>{t('how.practice.text')}</p>
          <p className="text-text-2 mt-2">{t('how.practice.pause')}</p>
        </Sec>

        <Sec id="data" icon="database" title={h('data')}>
          <p>{t('how.data.text', { records: MAX_RECORDS, practice: MAX_PRACTICE_SESSIONS })}</p>
        </Sec>

        <Sec id="rest" icon="coffee" title={h('rest')}>
          <p
            className="bg-warning-soft border-warning/40 rounded-md border p-4"
            data-testid="how-disclaimer"
          >
            {t('how.rest.text')}
          </p>
        </Sec>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/play" size="lg" icon="play">
            {t('home.cta.play')}
          </ButtonLink>
          <ButtonLink href="/practice" size="lg" variant="secondary" icon="target">
            {t('practice.title')}
          </ButtonLink>
        </div>
      </main>
      <SiteFooter />
    </SitePage>
  );
}

function Sec({
  id,
  icon,
  title,
  children,
}: {
  id: string;
  icon: IconName;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={`how-${id}`} aria-labelledby={`how-${id}-h`} className="mt-10 scroll-mt-24">
      <h2 id={`how-${id}-h`} className="flex items-center gap-2.5 text-xl font-bold">
        <span className="bg-primary-soft text-primary grid size-9 place-items-center rounded-md">
          <Icon name={icon} className="size-5" />
        </span>
        {title}
      </h2>
      <div className="mt-3 leading-relaxed">{children}</div>
    </section>
  );
}
