'use client';
import { comboMultiplier } from '../domain/scoring';
import { useGame, useGameSnapshot } from './game-context';

export function Hud() {
  const { commands } = useGame();
  const stats = useGameSnapshot((s) => s.stats);
  const isDebug = useGameSnapshot((s) => s.isDebug);
  const lives = stats?.lives ?? 3;
  return (
    <header className="flex items-center gap-3" aria-label="HUD">
      <button
        type="button"
        onClick={commands.exit}
        data-testid="exit"
        className="border-border text-text-2 hover:bg-surface h-11 rounded-xl border px-3 text-sm"
      >
        離開
      </button>
      <div className="flex flex-1 items-center justify-center gap-4 sm:gap-6">
        <span
          data-testid="lives"
          aria-label={`生命 ${lives}`}
          className={`font-mono text-lg ${lives === 1 ? 'text-danger' : 'text-primary'}`}
        >
          {'●'.repeat(lives)}
          <span className="text-surface-3">{'●'.repeat(Math.max(0, 3 - lives))}</span>
        </span>
        <span
          data-testid="level"
          className="bg-secondary/15 text-secondary rounded-lg px-2 py-1 font-mono font-bold"
        >
          Lv.{stats?.level ?? 1}
        </span>
        <span data-testid="combo" className="text-text-2 font-mono text-sm">
          Combo <b className="text-warning">{stats?.combo ?? 0}</b> ×
          {comboMultiplier(stats?.combo ?? 0).toFixed(2)}
        </span>
      </div>
      <div className="text-right">
        <div className="text-text-3 text-xs">{isDebug ? 'DEBUG · 不記錄' : 'Score'}</div>
        <div data-testid="score" className="font-mono text-2xl font-extrabold">
          {stats?.score ?? 0}
        </div>
      </div>
    </header>
  );
}
