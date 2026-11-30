import Link from 'next/link';
import { BestScore } from '@/components/best-score';
import { difficultyTable } from '@/features/game/domain/difficulty';

export default function HomePage() {
  const lv1 = difficultyTable(1)[0];
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-8 px-6 py-12">
      <header className="flex flex-col gap-3">
        <h1 className="text-5xl font-black tracking-tight sm:text-6xl">
          Motion Eye <span className="text-text-2 mt-1 block text-2xl font-bold">極速之眼</span>
        </h1>
        <p className="text-primary font-mono text-lg font-bold">See Fast. Think Fast. Rank Up.</p>
      </header>
      <section className="text-text-2 flex flex-col gap-2" aria-label="玩法">
        <p>數字會從畫面外飛過一次，完全離開後才能作答。</p>
        <ul className="list-inside list-disc text-sm">
          <li>三條生命，答錯或超時扣一條。</li>
          <li>
            每累計答對兩題升一級，速度越來越快（Lv.1 基準橫越{' '}
            {lv1 ? (lv1.baseDurationMs / 1000).toFixed(2) : '2.40'} 秒）。
          </li>
          <li>Lv.1–6 四選一，Lv.7 起改為輸入完整數字。</li>
        </ul>
      </section>
      <div className="flex flex-wrap items-center gap-6">
        <Link
          href="/play"
          data-testid="start"
          className="bg-primary text-primary-ink grid h-14 place-items-center rounded-2xl px-10 text-lg font-bold"
        >
          開始挑戰
        </Link>
        <BestScore />
      </div>
      <p className="text-text-3 text-xs">Phase 2A 引擎驗證版 · 本遊戲不是醫療級視力測試工具。</p>
    </main>
  );
}
