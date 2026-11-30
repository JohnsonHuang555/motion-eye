'use client';
/** Development-only Game Debug Panel. Not rendered in production builds (see game-screen.tsx). */
import { useState } from 'react';
import { useGame, useGameSnapshot } from './game-context';
import { getDifficulty } from '../domain/difficulty';

export default function DebugPanel() {
  const { commands } = useGame();
  const s = useGameSnapshot((x) => x);
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(1);
  const [seed, setSeed] = useState('');
  const [content, setContent] = useState('');
  const [lives, setLives] = useState(3);

  const start = (lv = level) =>
    commands.start({
      isDebug: true,
      startLevel: lv,
      startLives: lives,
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
      className="border-warning text-text-2 fixed right-2 bottom-2 z-50 w-[min(340px,calc(100vw-16px))] rounded-xl border border-dashed bg-[#0A0E17]/95 text-xs"
      aria-label="Game Debug Panel"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="text-warning flex h-10 w-full items-center justify-between px-3 font-bold"
      >
        <span>Game Debug Panel · dev only</span>
        <span>{open ? '▾' : '▸'}</span>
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
          <div className="grid grid-cols-5 gap-1">
            <button type="button" onClick={() => start()} className="bg-surface-2 h-8 rounded">
              開始
            </button>
            {[6, 7, 15, 21].map((lv) => (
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
          <p>
            Debug 場次不寫入正式紀錄。Lv.{level}: {getDifficulty(level).digits} 位 ·{' '}
            {getDifficulty(level).baseDurationMs}ms · {getDifficulty(level).answerMode}
          </p>
        </div>
      )}
    </aside>
  );
}
