'use client';
/** Development-only Game Debug Panel. Not rendered in production builds (see game-screen.tsx). */
import { useEffect, useState } from 'react';
import { useI18n } from '@/i18n/i18n-provider';
import { useGame, useGameSnapshot, usePresentation, usePresentationStore } from './game-context';
import { getDifficulty } from '../domain/difficulty';

type Auto = 'off' | 'correct' | 'wrong' | 'timeout';

export default function DebugPanel() {
  const { commands } = useGame();
  const s = useGameSnapshot((x) => x);
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(1);
  const [seed, setSeed] = useState('');
  const [content, setContent] = useState('');
  const [lives, setLives] = useState(3);
  const [auto, setAuto] = useState<Auto>('off');
  const { locale, setLocale } = useI18n();
  const presentation = usePresentationStore();
  const previewSaveFailed = usePresentation((p) => p.previewSaveFailed);

  // Auto-settle (debug sessions only): builds high combos, reaches game over, shows each feedback.
  useEffect(() => {
    if (auto === 'off' || !s.isDebug || s.phase !== 'ANSWERING') return;
    const id = window.setTimeout(() => commands.debugSettle(auto), 250);
    return () => window.clearTimeout(id);
  }, [auto, s.isDebug, s.phase, s.question?.id, commands]);

  const start = (lv = level, lifeCount = lives) =>
    commands.start({
      isDebug: true,
      startLevel: lv,
      startLives: lifeCount,
      ...(seed.trim() !== '' && /^\d+$/.test(seed.trim()) ? { seed: Number(seed.trim()) } : {}),
      ...(content.trim()
        ? {
            forcedContents: content
              .split(',')
              .map((c) => c.trim())
              .filter(Boolean),
          }
        : {}),
    });

  const fmt = (n: number | null | undefined) => (n == null ? '—' : `${n.toFixed(1)}ms`);
  const now = commands.now();

  return (
    <aside
      className={`border-warning text-text-2 fixed top-1/2 right-0 z-(--z-debug) -translate-y-1/2 rounded-l-xl border border-r-0 border-dashed bg-[#0A0E17]/95 text-xs ${open ? 'w-[min(340px,calc(100vw-16px))]' : 'w-auto'}`}
      aria-label="Game Debug Panel"
      data-testid="debug-panel"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Game Debug Panel"
        className="text-warning flex h-10 w-full items-center justify-between gap-2 px-3 font-bold"
      >
        <span>{open ? 'Game Debug Panel · dev only' : 'DBG'}</span>
        <span aria-hidden="true">{open ? '▸' : '◂'}</span>
      </button>
      {open && (
        <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto p-3 pt-0">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono">
            <dt>Session</dt>
            <dd className="truncate" data-testid="dbg-session">
              {s.sessionId ?? '—'}
              {s.isDebug ? ' (debug)' : ''}
            </dd>
            <dt>Seed</dt>
            <dd>{s.seed ?? '—'}</dd>
            <dt>Question</dt>
            <dd className="truncate">{s.question?.id ?? '—'}</dd>
            <dt>Phase</dt>
            <dd data-testid="dbg-phase">{s.phase}</dd>
            <dt>Content</dt>
            <dd>{s.isDebug ? (commands.debugContent() ?? '—') : '（僅 debug 場次）'}</dd>
            <dt>Base</dt>
            <dd>{fmt(s.motion?.baseDurationMs)}</dd>
            <dt>Planned</dt>
            <dd>{fmt(s.motion?.plannedTravelMs)}</dd>
            <dt>Actual</dt>
            <dd>{fmt(s.motion?.actualTravelMs)}</dd>
            <dt>Frames</dt>
            <dd>
              {s.motion?.frames ?? '—'} · mean {fmt(s.motion?.meanFrameGapMs)} · max{' '}
              {fmt(s.motion?.maxFrameGapMs)}
            </dd>
            <dt>Font</dt>
            <dd data-testid="dbg-font">{s.motion?.font ?? '—'}</dd>
            <dt>Deadline</dt>
            <dd>
              {s.answerWindow
                ? `${s.answerWindow.deadline.toFixed(0)} (in ${(s.answerWindow.deadline - now).toFixed(0)}ms)`
                : '—'}
            </dd>
          </dl>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              開始等級
              <input
                type="number"
                min={1}
                max={99}
                value={level}
                onChange={(e) => setLevel(Math.max(1, Number(e.target.value) || 1))}
                className="border-border-2 bg-bg text-text h-8 rounded border px-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              剩餘生命
              <input
                type="number"
                min={1}
                max={3}
                value={lives}
                onChange={(e) => setLives(Math.min(3, Math.max(1, Number(e.target.value) || 1)))}
                className="border-border-2 bg-bg text-text h-8 rounded border px-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              Seed
              <input
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder="random"
                className="border-border-2 bg-bg text-text h-8 rounded border px-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              題目內容（逗號分隔）
              <input
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="0281,12"
                className="border-border-2 bg-bg text-text h-8 rounded border px-2"
              />
            </label>
          </div>
          <div className="grid grid-cols-6 gap-1">
            <button type="button" onClick={() => start()} className="bg-surface-2 h-8 rounded">
              開始
            </button>
            {[1, 6, 7, 15, 21].map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => {
                  setLevel(lv);
                  start(lv);
                }}
                className="bg-surface-2 h-8 rounded"
              >
                Lv.{lv}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['correct', 'wrong', 'timeout'] as const).map((k) => (
              <button
                key={k}
                type="button"
                disabled={!s.isDebug || s.phase !== 'ANSWERING'}
                onClick={() => commands.debugSettle(k)}
                className="bg-surface-2 h-8 rounded disabled:opacity-40"
              >
                {k === 'correct' ? '模擬答對' : k === 'wrong' ? '模擬答錯' : '模擬超時'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Auto settle">
            {(['off', 'correct', 'wrong', 'timeout'] as const).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={auto === a}
                data-testid={`dbg-auto-${a}`}
                onClick={() => setAuto(a)}
                className="bg-surface-2 aria-pressed:bg-warning-soft aria-pressed:text-warning h-8 rounded"
              >
                {a === 'off'
                  ? '自動:關'
                  : a === 'correct'
                    ? '連續答對'
                    : a === 'wrong'
                      ? '連續答錯'
                      : '連續超時'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => {
                setLives(1);
                start(level, 1);
              }}
              className="bg-surface-2 h-8 rounded"
            >
              剩 1 條生命
            </button>
            <button
              type="button"
              disabled={!s.isDebug}
              onClick={() => commands.debugInterrupt('visibility-hidden')}
              className="bg-surface-2 h-8 rounded disabled:opacity-40"
            >
              模擬中止
            </button>
            <button
              type="button"
              aria-pressed={previewSaveFailed}
              onClick={() => presentation.setPreviewSaveFailed(!previewSaveFailed)}
              className="bg-surface-2 aria-pressed:bg-danger-soft aria-pressed:text-danger h-8 rounded"
            >
              結算：模擬保存失敗
            </button>
            <button
              type="button"
              data-testid="dbg-locale"
              onClick={() => setLocale(locale === 'zh-TW' ? 'en' : 'zh-TW')}
              className="bg-surface-2 h-8 rounded"
            >
              語言：{locale}
            </button>
          </div>
          <p>
            Debug 場次不寫入正式紀錄、LifetimeStats、Ruleset Best
            與教學狀態；預覽選項只影響畫面。Lv.{level}: {getDifficulty(level).digits} 位 ·{' '}
            {getDifficulty(level).baseDurationMs}ms · {getDifficulty(level).answerMode}
          </p>
        </div>
      )}
    </aside>
  );
}
