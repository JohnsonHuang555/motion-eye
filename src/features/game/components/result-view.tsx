'use client';
import Link from 'next/link';
import { useGame, useGameSnapshot } from './game-context';

const SAVE_TEXT: Record<string, string> = {
  saved: '已保存到本機紀錄',
  duplicate: '此場紀錄已保存',
  'skipped-debug': 'Debug / 測試場次：不寫入正式紀錄',
  pending: '保存中…',
  'not-saved': '尚未保存',
};
const SAVE_ERROR: Record<string, string> = {
  unavailable: '瀏覽器不允許本機儲存',
  'quota-exceeded': '本機儲存空間已滿',
  corrupted: '既有紀錄損毀',
  'backup-failed': '既有紀錄損毀且無法備份，為保護原始資料未寫入',
  'unknown-version': '偵測到較新版本的紀錄格式，為避免覆蓋未保存',
  'invalid-record': '成績資料不合法',
  unknown: '未知錯誤',
};

export function ResultView() {
  const { commands } = useGame();
  const result = useGameSnapshot((s) => s.result);
  const save = useGameSnapshot((s) => s.save);
  if (!result) return null;
  const pct = `${Math.round(result.accuracy * 100)}%`;
  const fastest =
    result.fastestSuccessfulBaseDurationMs === null
      ? '—'
      : `${(result.fastestSuccessfulBaseDurationMs / 1000).toFixed(2)}s`;
  const items: [string, string, string][] = [
    ['correct', '答對', String(result.correctCount)],
    [
      'wrong',
      '答錯（含超時）',
      `${result.wrongCount}${result.timeoutCount ? `（超時 ${result.timeoutCount}）` : ''}`,
    ],
    ['accuracy', '正確率', pct],
    [
      'highest-level',
      '最高成功通過等級',
      result.highestPassedLevel ? `Lv.${result.highestPassedLevel}` : '—',
    ],
    ['max-combo', '最高 Combo', String(result.maxCombo)],
    ['fastest', '最快成功辨識（基準橫越時間）', fastest],
  ];
  return (
    <section
      data-testid="result"
      className="border-border bg-surface mx-auto flex w-full max-w-xl flex-col gap-5 rounded-2xl border p-6"
      aria-labelledby="result-title"
    >
      <div>
        <h2 id="result-title" className="text-text-2 text-sm">
          最終分數
        </h2>
        <p data-testid="final-score" className="font-mono text-6xl font-extrabold">
          {result.finalScore}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {items.map(([id, label, value]) => (
          <div key={id} className="bg-bg rounded-xl p-3">
            <dt className="text-text-3 text-xs">{label}</dt>
            <dd data-testid={`result-${id}`} className="font-mono text-xl font-bold">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p
        data-testid="save-status"
        data-status={save.status}
        className={`text-sm ${save.status === 'failed' ? 'text-danger' : 'text-text-3'}`}
      >
        {save.status === 'failed'
          ? `紀錄保存失敗：${SAVE_ERROR[save.error] ?? save.error}`
          : SAVE_TEXT[save.status]}
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          data-testid="retry"
          onClick={() => commands.start()}
          className="bg-primary text-primary-ink h-12 flex-1 rounded-xl px-6 font-bold"
        >
          再挑戰一次
        </button>
        <Link
          href="/"
          data-testid="home-link"
          className="border-border-2 grid h-12 flex-1 place-items-center rounded-xl border px-6 font-bold"
        >
          返回首頁
        </Link>
      </div>
      <p className="text-text-3 text-xs">Motion Eye 為休閒競技遊戲，成績不代表醫療級視力評估。</p>
    </section>
  );
}

const REASON: Record<string, string> = {
  'user-exit': '你已離開挑戰',
  'visibility-hidden': '偵測到切換分頁或離開視窗',
  'stage-resized': '遊戲區域尺寸改變',
  'orientation-change': '裝置方向改變',
  'route-change': '頁面切換',
  'renderer-error': '畫面播放發生錯誤',
  unmount: '遊戲已關閉',
};

export function InterruptedView() {
  const { commands } = useGame();
  const reason = useGameSnapshot((s) => s.interruption);
  if (!reason) return null;
  return (
    <section
      data-testid="interrupted"
      data-reason={reason}
      className="border-border bg-surface mx-auto flex w-full max-w-xl flex-col gap-4 rounded-2xl border p-6 text-center"
    >
      <h2 className="text-2xl font-extrabold">挑戰已中止</h2>
      <p className="text-text-2">{REASON[reason]}。本局不計入正式紀錄。</p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          data-testid="retry"
          onClick={() => commands.start()}
          className="bg-primary text-primary-ink h-12 flex-1 rounded-xl px-6 font-bold"
        >
          重新挑戰
        </button>
        <Link
          href="/"
          className="border-border-2 grid h-12 flex-1 place-items-center rounded-xl border px-6 font-bold"
        >
          返回首頁
        </Link>
      </div>
    </section>
  );
}
