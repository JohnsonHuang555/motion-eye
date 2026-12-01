'use client';
/**
 * Interactive first-time tutorial (Prototype V1.1 tutorial intro/outro).
 *
 * Isolation (Phase 2B §8): this screen does NOT create a GameController/GameSession/GameEngine and
 * never touches the record repository, lifetime stats, personal bests, session seeds or lives. It
 * reuses the Phase 2A renderer, motion planner and question generator with its own random source.
 * The only thing it stores is tutorial progress (`motion-eye:tutorial`, versioned).
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClock } from '@/features/game/infrastructure/clock/browser-clock';
import { createDomRenderer } from '@/features/game/infrastructure/renderer/dom-renderer';
import {
  documentFontLoader,
  TARGET_FALLBACK_FAMILY,
  TARGET_FONT,
  TARGET_PRIMARY_FAMILY,
} from '@/features/game/infrastructure/renderer/target-font';
import {
  getDifficulty,
  INPUT_MODE_FROM_LEVEL,
  START_LIVES,
} from '@/features/game/domain/difficulty';
import { planMotion } from '@/features/game/domain/motion';
import {
  generateChoiceOptions,
  generateNumberContent,
} from '@/features/game/domain/question-generator';
import { createRandom } from '@/features/game/domain/random';
import type { Playback, Renderer } from '@/features/game/domain/types';
import { scaleLayerToFrame, StageFrame } from '@/features/game/components/stage-frame';
import { optionAccessibleName, OptionKeyHint } from '@/features/game/components/option-label';
import { mayHandleShortcut } from '@/features/game/hooks/keyboard-policy';
import { useI18n } from '@/i18n/i18n-provider';
import { randomUint32 } from '@/lib/ids';
import { Badge } from '@/ui/badge';
import { Button } from '@/ui/button';
import { cn } from '@/ui/cn';
import { IconButton } from '@/ui/icon-button';
import { Icon, LifeGlyph } from '@/ui/icons';
import { writeTutorialProgress } from './tutorial-progress';

/** Tutorial-only pacing (not a game rule): slower than Lv.1 so the first target is easy to follow. */
export const TUTORIAL_BASE_DURATION_MS = 3000;
export const TUTORIAL_DIGITS = 2;
export const TUTORIAL_FIXATION_MS = 1400;

export type TutorialStep =
  'intro' | 'fixation' | 'moving' | 'answer' | 'feedback' | 'lives' | 'input' | 'finish' | 'error';

/** Builds the tutorial's renderer for the stage target. Injectable for component tests only. */
export type TutorialRendererFactory = (target: HTMLElement) => Renderer;

const createTutorialRenderer: TutorialRendererFactory = (target) => {
  const clock = createBrowserClock();
  return createDomRenderer({
    target,
    frames: clock,
    font: {
      loader: documentFontLoader(TARGET_FONT),
      schedule: (ms, cb) => clock.schedule(ms, cb),
      primaryFamily: TARGET_PRIMARY_FAMILY,
      fallbackFamily: TARGET_FALLBACK_FAMILY,
    },
  });
};

/**
 * One demo attempt (P2-01). Exactly one attempt can be live; cancelling it clears its fixation
 * timer and cancels its playback, and every async continuation checks it is still the live attempt
 * before touching state, so stale callbacks (double Start, skip, unmount, Strict Mode) are inert.
 */
interface Attempt {
  readonly id: number;
  timer: number | null;
  /** Settles the pending fixation wait (so a cancelled attempt never leaves a dangling promise). */
  wake: (() => void) | null;
  playback: Playback | null;
  cancelled: boolean;
}

const STEP_INDEX: Record<TutorialStep, number> = {
  intro: 1,
  fixation: 2,
  moving: 2,
  error: 2,
  answer: 3,
  feedback: 3,
  lives: 4,
  input: 5,
  finish: 6,
};
const STEP_COUNT = 6;

export function TutorialScreen({
  createRenderer = createTutorialRenderer,
  fixationMs = TUTORIAL_FIXATION_MS,
}: {
  createRenderer?: TutorialRendererFactory;
  fixationMs?: number;
} = {}) {
  const { t } = useI18n();
  const router = useRouter();
  const [step, setStep] = useState<TutorialStep>('intro');
  const [round, setRound] = useState<{ answer: string; options: readonly string[] } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const frameRef = useRef<HTMLElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const attemptRef = useRef<Attempt | null>(null);
  const attemptSeqRef = useRef(0);
  const randomRef = useRef(createRandom(randomUint32())); // tutorial-only random source

  const cancelAttempt = useCallback(() => {
    const a = attemptRef.current;
    if (!a) return;
    a.cancelled = true;
    if (a.timer !== null) window.clearTimeout(a.timer);
    a.timer = null;
    a.wake?.(); // end the awaited fixation wait; the attempt is no longer live, so it returns
    a.wake = null;
    a.playback?.cancel();
    attemptRef.current = null;
    rendererRef.current?.clear();
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    const layer = layerRef.current;
    const target = targetRef.current;
    if (!frame || !layer || !target) return;
    const renderer = createRenderer(target);
    renderer.beginSession();
    rendererRef.current = renderer;
    const stopScale = scaleLayerToFrame(frame, layer);
    return () => {
      cancelAttempt();
      stopScale();
      rendererRef.current = null;
      renderer.dispose();
    };
  }, [createRenderer, cancelAttempt]);

  const play = useCallback(async () => {
    const renderer = rendererRef.current;
    // One attempt at a time: a second Start (double click / key repeat) is ignored.
    if (!renderer || attemptRef.current) return;
    const attempt: Attempt = {
      id: ++attemptSeqRef.current,
      timer: null,
      wake: null,
      playback: null,
      cancelled: false,
    };
    attemptRef.current = attempt;
    const live = () => !attempt.cancelled && attemptRef.current === attempt;
    const fail = () => {
      if (!live()) return;
      attemptRef.current = null;
      renderer.clear();
      setStep('error');
    };
    const random = randomRef.current;
    const answer = generateNumberContent(TUTORIAL_DIGITS, random);
    const { options } = generateChoiceOptions(answer, random);
    setRound({ answer, options });
    setPicked(null);
    setStep('fixation');
    renderer.clear();
    try {
      const size = await renderer.prepare(answer);
      if (!live()) return;
      await new Promise<void>((resolve) => {
        attempt.wake = resolve;
        attempt.timer = window.setTimeout(() => {
          attempt.timer = null;
          attempt.wake = null;
          resolve();
        }, fixationMs);
      });
      if (!live()) return;
      setStep('moving');
      attempt.playback = renderer.play(
        planMotion(
          {
            kind: 'horizontal',
            direction: 'ltr',
            baseDurationMs: TUTORIAL_BASE_DURATION_MS,
            yRatio: 0.5,
          },
          size,
        ),
      );
      const outcome = await attempt.playback.done;
      if (!live()) return;
      if (outcome.status !== 'completed') return fail();
      attemptRef.current = null;
      setStep('answer');
    } catch {
      fail();
    }
  }, [fixationMs]);

  const choose = (value: string) => {
    if (step !== 'answer') return;
    setPicked(value);
    setStep('feedback');
  };

  const skip = () => {
    cancelAttempt();
    writeTutorialProgress('skipped', Date.now());
    router.push('/play');
  };
  const finish = () => {
    cancelAttempt();
    writeTutorialProgress('completed', Date.now());
    router.push('/play');
  };

  // Keyboard: 1–4 while answering (same shortcut as the game).
  useEffect(() => {
    if (step !== 'answer' || !round) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      const v = Number.isInteger(n) && n >= 1 && n <= 4 ? round.options[n - 1] : undefined;
      if (v !== undefined && mayHandleShortcut(e, 'shortcut')) {
        e.preventDefault();
        setPicked(v);
        setStep('feedback');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, round]);

  const correct = picked !== null && round !== null && picked === round.answer;
  const lv7 = getDifficulty(INPUT_MODE_FROM_LEVEL);

  return (
    <main
      id="main"
      data-testid="tutorial"
      data-step={step}
      className="short:grid-rows-[auto_minmax(0,1fr)_220px] phone:h-auto phone:min-h-dvh phone:grid-rows-[auto_auto_minmax(300px,1fr)] phone:gap-2 phone:overflow-visible phone:px-3 land-short:grid-cols-[minmax(0,1fr)_min(340px,48%)] land-short:grid-rows-[auto_minmax(0,1fr)] land-short:gap-x-3.5 land-short:pt-1.5 land-short:pb-1.5 mx-auto grid h-svh w-full max-w-[1120px] grid-rows-[auto_minmax(0,1fr)_252px] gap-4 overflow-hidden px-[calc(max(24px,2.4vw)+var(--safe-left))] pt-[calc(var(--safe-top)+14px)] pb-[calc(var(--safe-bottom)+20px)]"
    >
      <header className="land-short:col-span-2 land-short:h-11 phone:h-11 flex h-14 items-center gap-3">
        <IconButton
          icon="exit"
          label={t('tutorial.leave')}
          onClick={() => {
            cancelAttempt();
            router.push('/');
          }}
        />
        <div className="phone:hidden flex flex-col leading-[1.2]">
          <b className="text-sm font-bold">{t('tutorial.title')}</b>
          <span className="text-text-3 text-[12.5px]">{t('tutorial.notRecorded')}</span>
        </div>
        <ol
          aria-label={t('tutorial.progress', { n: STEP_INDEX[step], total: STEP_COUNT })}
          className="mx-auto flex gap-1.5"
        >
          {Array.from({ length: STEP_COUNT }, (_, i) => (
            <li
              key={i}
              aria-hidden="true"
              className={cn(
                'h-1 w-[26px] rounded-full',
                i < STEP_INDEX[step] ? 'bg-primary' : 'bg-surface-3',
              )}
            />
          ))}
        </ol>
        <Button variant="ghost" size="sm" onClick={skip} data-testid="tutorial-skip">
          {t('tutorial.skip')}
        </Button>
      </header>

      <div className="phone:block phone:[container-type:normal] [container-type:size] grid min-h-0 place-items-center">
        <StageFrame
          frameRef={frameRef}
          layerRef={layerRef}
          targetRef={targetRef}
          showFixation={step === 'fixation'}
          label={t('stage.label')}
          phase={step}
        >
          {step === 'fixation' && (
            <div className="text-text-2 pointer-events-none absolute inset-x-0 bottom-[6%] px-3 text-center text-[clamp(12px,2.1cqi,21px)] font-semibold">
              {t('tutorial.watchHint')}
            </div>
          )}
          {step === 'feedback' && round && (
            <div
              role="status"
              className="absolute inset-0 grid place-items-center bg-[rgb(13_21_37/.86)] text-center"
            >
              <div
                data-testid="tutorial-feedback"
                data-correct={correct}
                className="animate-fb-in flex flex-col items-center gap-3 px-3"
              >
                <div
                  className={cn(
                    'flex items-center gap-3 text-[clamp(26px,5.4cqi,54px)] font-extrabold',
                    correct ? 'text-success' : 'text-danger',
                  )}
                >
                  <Icon name={correct ? 'check' : 'x'} className="size-[1em]" strokeWidth={2.6} />
                  {correct ? t('fb.correct') : t('fb.wrong')}
                </div>
                {!correct && (
                  <p className="text-text-2 text-[clamp(14px,2.4cqi,24px)]">
                    {t('fb.answer')}
                    <b className="text-text ml-3 font-mono tracking-[.04em]">{round.answer}</b>
                  </p>
                )}
              </div>
            </div>
          )}
          {(step === 'intro' ||
            step === 'lives' ||
            step === 'input' ||
            step === 'finish' ||
            step === 'error') && (
            <TutorialCard
              step={step}
              lv7Digits={lv7.digits}
              onStart={play}
              onSkip={skip}
              onNext={() => setStep(step === 'lives' ? 'input' : 'finish')}
              onFinish={finish}
              onAgain={play}
            />
          )}
        </StageFrame>
      </div>

      <section aria-label={t('answer.regionLabel')} className="flex min-h-0 flex-col">
        {(step === 'answer' || step === 'feedback') && round ? (
          <div className="phone:gap-2 flex h-full flex-col gap-3.5">
            <div className="flex items-center gap-4">
              <span className="text-[17px] font-bold">{t('answer.choiceQuestion')}</span>
              <Badge>{t('tutorial.noTimeLimit')}</Badge>
            </div>
            <div
              role="group"
              aria-label={t('answer.optionsLabel')}
              className="phone:grid-rows-[repeat(2,minmax(64px,104px))] phone:gap-2.5 grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-3"
            >
              {round.options.map((o, i) => {
                const fb = step === 'feedback';
                const isAnswer = fb && o === round.answer;
                const isWrong = fb && o === picked && !isAnswer;
                return (
                  <button
                    key={o}
                    type="button"
                    data-option={o}
                    disabled={fb}
                    onClick={() => choose(o)}
                    aria-label={optionAccessibleName(t, o, i)}
                    className={cn(
                      'border-border-2 bg-surface text-text can-hover:enabled:hover:bg-surface-2 relative flex min-h-14 items-center justify-center rounded-[14px] border font-mono text-[clamp(28px,3.2vw,40px)] leading-none font-bold tracking-[.06em]',
                      fb && !isAnswer && !isWrong && 'opacity-40',
                      isAnswer && 'border-success bg-success-soft',
                      isWrong && 'border-danger bg-danger-soft',
                    )}
                  >
                    <OptionKeyHint index={i} />
                    {o}
                  </button>
                );
              })}
            </div>
            {step === 'feedback' && (
              <Button
                onClick={() => setStep('lives')}
                data-testid="tutorial-next"
                className="self-end"
              >
                {t('tutorial.next')}
              </Button>
            )}
          </div>
        ) : (
          <div className="border-border text-text-3 grid h-full place-items-center rounded-lg border border-dashed p-4 text-center font-semibold">
            <div className="flex items-center gap-2.5">
              <Icon
                name={step === 'moving' || step === 'fixation' ? 'target' : 'eye'}
                className="size-5 flex-none"
              />
              <span>
                {step === 'moving' || step === 'fixation'
                  ? t('idle.watchChoice')
                  : t('tutorial.idle')}
              </span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function TutorialCard({
  step,
  lv7Digits,
  onStart,
  onSkip,
  onNext,
  onFinish,
  onAgain,
}: {
  step: 'intro' | 'lives' | 'input' | 'finish' | 'error';
  lv7Digits: number;
  onStart: () => void;
  onSkip: () => void;
  onNext: () => void;
  onFinish: () => void;
  onAgain: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="absolute inset-0 z-(--z-stage-overlay) grid place-items-center overflow-y-auto bg-[rgb(5_9_18/.94)] p-[clamp(8px,3cqi,20px)]">
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="tut-card-title"
        data-testid={`tutorial-card-${step}`}
        className="bg-surface border-border-2 shadow-2 animate-pop-in max-h-full w-[min(520px,100%)] overflow-y-auto rounded-[clamp(14px,2.4cqi,24px)] border p-[clamp(14px,2.8cqi,28px)]"
      >
        {step === 'intro' && (
          <>
            <Badge tone="primary">{t('tutorial.badge')}</Badge>
            <h1 id="tut-card-title" className="mt-3 text-[clamp(18px,2.6cqi,26px)] font-extrabold">
              {t('tutorial.intro.title')}
            </h1>
            <p className="text-text-2 mt-2.5 text-[clamp(13px,1.7cqi,16px)]">
              {t('tutorial.intro.text1')}
            </p>
            <p className="text-text-2 mt-2 text-[clamp(13px,1.7cqi,16px)]">
              {t('tutorial.intro.text2')}
            </p>
            <div className="mt-[clamp(12px,2.2cqi,22px)] flex flex-wrap gap-2.5 [&>*]:flex-1">
              <Button
                size="lg"
                icon="play"
                onClick={onStart}
                data-autofocus
                data-testid="tutorial-start"
                autoFocus
              >
                {t('tutorial.start')}
              </Button>
              <Button variant="ghost" size="lg" onClick={onSkip}>
                {t('tutorial.skipPlay')}
              </Button>
            </div>
          </>
        )}
        {step === 'error' && (
          <>
            <Badge tone="warn" icon="alert">
              {t('tutorial.badge')}
            </Badge>
            <h2 id="tut-card-title" className="mt-3 text-[clamp(18px,2.6cqi,26px)] font-extrabold">
              {t('tutorial.error.title')}
            </h2>
            <p role="alert" className="text-text-2 mt-2.5 text-[clamp(13px,1.7cqi,16px)]">
              {t('tutorial.error.text')}
            </p>
            <div className="mt-[clamp(12px,2.2cqi,22px)] flex flex-wrap gap-2.5 [&>*]:flex-1">
              <Button
                size="lg"
                icon="restart"
                onClick={onAgain}
                autoFocus
                data-testid="tutorial-retry"
              >
                {t('tutorial.retry')}
              </Button>
              <Button variant="ghost" size="lg" onClick={onSkip}>
                {t('tutorial.skipPlay')}
              </Button>
            </div>
          </>
        )}
        {step === 'lives' && (
          <>
            <span className="text-primary inline-flex gap-1" aria-hidden="true">
              {Array.from({ length: START_LIVES }, (_, i) => (
                <LifeGlyph key={i} lost={false} className="size-6" />
              ))}
            </span>
            <h2 id="tut-card-title" className="mt-3 text-[clamp(18px,2.6cqi,26px)] font-extrabold">
              {t('tutorial.lives.title', { n: START_LIVES })}
            </h2>
            <p className="text-text-2 mt-2.5 text-[clamp(13px,1.7cqi,16px)]">
              {t('tutorial.lives.text')}
            </p>
            <div className="mt-[clamp(12px,2.2cqi,22px)] flex justify-end">
              <Button onClick={onNext} autoFocus data-testid="tutorial-next">
                {t('tutorial.next')}
              </Button>
            </div>
          </>
        )}
        {step === 'input' && (
          <>
            <Badge tone="blue" icon="keyboard">
              Lv.{INPUT_MODE_FROM_LEVEL}+
            </Badge>
            <h2 id="tut-card-title" className="mt-3 text-[clamp(18px,2.6cqi,26px)] font-extrabold">
              {t('tutorial.input.title')}
            </h2>
            <p className="text-text-2 mt-2.5 text-[clamp(13px,1.7cqi,16px)]">
              {t('tutorial.input.text', { level: INPUT_MODE_FROM_LEVEL, n: lv7Digits })}
            </p>
            <div aria-hidden="true" className="mt-3 flex gap-1.5">
              {Array.from({ length: lv7Digits }, (_, i) => (
                <span
                  key={i}
                  className="bg-bg border-border-2 grid h-11 w-9 place-items-center rounded-[10px] border font-mono text-xl font-extrabold"
                >
                  {['0', '2', '8'][i] ?? ''}
                </span>
              ))}
            </div>
            <div className="mt-[clamp(12px,2.2cqi,22px)] flex justify-end">
              <Button onClick={onNext} autoFocus data-testid="tutorial-next">
                {t('tutorial.next')}
              </Button>
            </div>
          </>
        )}
        {step === 'finish' && (
          <>
            <Badge tone="success" icon="check">
              {t('tutorial.badgeDone')}
            </Badge>
            <h2 id="tut-card-title" className="mt-3 text-[clamp(18px,2.6cqi,26px)] font-extrabold">
              {t('tutorial.finish.title')}
            </h2>
            <p className="text-text-2 mt-2.5 text-[clamp(13px,1.7cqi,16px)]">
              {t('tutorial.finish.text')}
            </p>
            <div className="mt-[clamp(12px,2.2cqi,22px)] flex flex-wrap gap-2.5 [&>*]:flex-1">
              <Button
                size="lg"
                icon="play"
                onClick={onFinish}
                autoFocus
                data-testid="tutorial-finish"
              >
                {t('tutorial.finish.play')}
              </Button>
              <Button
                variant="secondary"
                size="lg"
                icon="restart"
                onClick={onAgain}
                data-testid="tutorial-again"
              >
                {t('tutorial.again')}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
