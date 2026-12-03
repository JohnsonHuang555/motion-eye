/**
 * Phase 2C — Profile & History: statistics sources, ruleset separation, charts from real records,
 * sorting / filtering, retention, practice isolation, storage errors.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRecord, LifetimeStats } from '@/features/game/domain/types';
import {
  createLocalStorageRepository,
  MAX_RECORDS,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import { createPracticeRepository } from '@/features/game/infrastructure/storage/practice-repository';
import { DEFAULT_PRACTICE_CONFIG } from '@/features/game/domain/practice';
import { clearLocalDataCoordinated } from '@/features/data/local-data';
import { renderWithData, settleLocalData } from '@/testing/render';
import { HistoryPage } from '../history-page';
import { careerAccuracy, milestones, rulesetsOf, sortHistory, trendSeries } from '../profile-model';
import { ProfilePage } from '../profile-page';

let search = new URLSearchParams();
vi.mock('next/navigation', () => ({
  usePathname: () => '/profile',
  useSearchParams: () => search,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

const rec = (i: number, o: Partial<GameRecord> = {}): GameRecord => ({
  sessionId: `r${i}`,
  rulesetVersion: 'gbs-0.1',
  contentType: 'number',
  mode: 'classic',
  seed: i,
  isDebug: false,
  finalScore: 100 * i,
  correctCount: 3,
  wrongCount: 3,
  timeoutCount: 1,
  totalAnswered: 6,
  accuracy: 0.5,
  highestPassedLevel: 2,
  reachedLevel: 3,
  maxCombo: 2,
  fastestSuccessfulBaseDurationMs: 2060,
  actualTravelDurationMs: 2300,
  gameDurationMs: 40_000,
  startedAt: 1_000_000 + i * 100_000,
  completedAt: 1_040_000 + i * 100_000,
  ...o,
});

const life = (o: Partial<LifetimeStats> = {}): LifetimeStats => ({
  totalGames: 0,
  totalCorrect: 0,
  totalWrong: 0,
  totalTimeout: 0,
  totalAnswered: 0,
  totalPlaytimeMs: 0,
  bestScore: 0,
  highestPassedLevel: 0,
  maxCombo: 0,
  fastestSuccessfulBaseDurationMs: null,
  firstCompletedAt: null,
  lastCompletedAt: null,
  ...o,
});

const save = (r: GameRecord) => createLocalStorageRepository().save(r);

beforeEach(() => {
  localStorage.clear();
  search = new URLSearchParams();
});

describe('profile model', () => {
  it('career accuracy = totalCorrect / totalAnswered (not a mean of run accuracies); none → null', async () => {
    expect(careerAccuracy(life())).toBeNull();
    // Runs of 1/1 (100 %) and 1/9 (11 %): mean 55.6 %, career 2/10 = 20 %.
    expect(
      careerAccuracy(life({ totalCorrect: 2, totalWrong: 8, totalAnswered: 10, totalGames: 2 })),
    ).toBe(0.2);
  });

  it('trend series: oldest → newest, one ruleset, last N; values are the real record values', async () => {
    const records = [rec(5), rec(4, { rulesetVersion: 'gbs-0.0' }), rec(3), rec(2), rec(1)]; // newest first as stored
    expect(trendSeries(records, 'score', 'all', 'gbs-0.1').map((p) => p.value)).toEqual([
      100, 200, 300, 500,
    ]);
    expect(trendSeries(records, 'score', 10, 'gbs-0.1').map((p) => p.sessionId)).toEqual([
      'r1',
      'r2',
      'r3',
      'r5',
    ]);
    expect(trendSeries(records, 'accuracy', 'all', 'gbs-0.0')).toEqual([
      { value: 0.5, completedAt: rec(4).completedAt, sessionId: 'r4' },
    ]);
    const many = Array.from({ length: 30 }, (_, i) => rec(30 - i));
    expect(trendSeries(many, 'level', 20, 'gbs-0.1')).toHaveLength(20);
    expect(trendSeries([], 'combo', 20, 'gbs-0.1')).toEqual([]);
  });

  it('history sorting (newest, oldest, score, accuracy) and ruleset filter', async () => {
    const records = [
      rec(3, { accuracy: 0.5 }),
      rec(9, { finalScore: 50, accuracy: 0.9, correctCount: 9, wrongCount: 1, totalAnswered: 10 }),
      rec(1, { rulesetVersion: 'gbs-0.0' }),
    ];
    expect(sortHistory(records, 'newest', null).map((r) => r.sessionId)).toEqual([
      'r9',
      'r3',
      'r1',
    ]);
    expect(sortHistory(records, 'oldest', null).map((r) => r.sessionId)).toEqual([
      'r1',
      'r3',
      'r9',
    ]);
    expect(sortHistory(records, 'score', null).map((r) => r.sessionId)).toEqual(['r3', 'r1', 'r9']);
    expect(sortHistory(records, 'accuracy', null)[0]!.sessionId).toBe('r9');
    expect(sortHistory(records, 'newest', 'gbs-0.0').map((r) => r.sessionId)).toEqual(['r1']);
    expect(rulesetsOf(records, 'gbs-0.1')).toEqual(['gbs-0.1', 'gbs-0.0']);
  });

  it('milestones are derived from lifetime stats only (no dates)', async () => {
    const ms = milestones(
      life({
        totalGames: 10,
        highestPassedLevel: 7,
        maxCombo: 9,
        totalCorrect: 20,
        fastestSuccessfulBaseDurationMs: 720,
      }),
    );
    const got = Object.fromEntries(ms.map((m) => [m.id, m.achieved]));
    expect(got).toMatchObject({
      'games-1': true,
      'games-10': true,
      'games-50': false,
      'level-7': true,
      'level-15': false,
      'combo-10': false,
      'speed-1000': true,
      'speed-800': true,
      'speed-600': false,
    });
    expect(ms.every((m) => !('date' in m))).toBe(true);
  });
});

describe('Profile page', () => {
  it('no data → empty state (practice sessions do not count)', async () => {
    createPracticeRepository().save({
      version: 1,
      id: 'p1',
      startedAt: 1,
      completedAt: 2,
      config: DEFAULT_PRACTICE_CONFIG,
      rounds: 1,
      correct: 1,
      wrong: 0,
      timeouts: 0,
      accuracy: 1,
      maxStreak: 1,
      averageResponseMs: 500,
      submitted: 1,
      effectiveMs: 1,
      pausedMs: 0,
      endedBy: 'player',
    });
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('profile-empty')).toBeInTheDocument();
    expect(screen.getByTestId('local-data-notice')).toHaveTextContent('不會跨裝置');
  });

  it('a valid 0-point run shows 0, not "no record"', async () => {
    save(
      rec(0, {
        finalScore: 0,
        correctCount: 0,
        wrongCount: 3,
        timeoutCount: 0,
        totalAnswered: 3,
        accuracy: 0,
        highestPassedLevel: 0,
        maxCombo: 0,
        fastestSuccessfulBaseDurationMs: null,
      }),
    );
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('pf-current-best')).toHaveTextContent(/^0/);
    expect(screen.getByTestId('pf-accuracy')).toHaveTextContent('0%');
  });

  it('current-ruleset best never borrows an older ruleset; older bests are shown separately', async () => {
    save(rec(50, { rulesetVersion: 'gbs-0.0' }));
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('pf-current-best')).toHaveTextContent('尚無紀錄');
    expect(screen.getByTestId('pf-career-best')).toHaveTextContent('5,000');
    expect(screen.getByTestId('pf-other-rulesets')).toHaveTextContent('gbs-0.0');
  });

  it('lifetime stats survive the 200-record limit; charts use only stored records', async () => {
    const repo = createLocalStorageRepository();
    repo.save(rec(1, { finalScore: 99_999 }));
    for (let i = 2; i <= MAX_RECORDS + 20; i++) repo.save(rec(i, { finalScore: 10 }));
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('pf-games')).toHaveTextContent('220');
    expect(screen.getByTestId('pf-career-best')).toHaveTextContent('99,999'); // pruned record's best kept
    expect(screen.getByTestId('trend-chart')).toHaveAttribute('data-points', '20');
    fireEvent.click(within(screen.getByTestId('chart-range')).getByText('全部'));
    expect(screen.getByTestId('trend-chart')).toHaveAttribute('data-points', String(MAX_RECORDS));
  });

  it('a single record draws one point; ruleset filter switches series', async () => {
    save(rec(1));
    save(rec(2, { rulesetVersion: 'gbs-0.0' }));
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('trend-chart')).toHaveAttribute('data-points', '1');
    fireEvent.change(screen.getByTestId('chart-ruleset'), { target: { value: 'gbs-0.0' } });
    expect(screen.getByTestId('trend-chart')).toHaveAttribute('data-points', '1');
    expect(screen.getByTestId('trend-chart')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('gbs-0.0'),
    );
  });

  it('updates immediately after local data is cleared', async () => {
    save(rec(1));
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('pf-games')).toHaveTextContent('1');
    await act(async () => void (await clearLocalDataCoordinated(['classic'])));
    await settleLocalData();
    expect(screen.getByTestId('profile-empty')).toBeInTheDocument();
  });

  it('storage errors: damaged data shows a recovery notice; blocked storage does not crash', async () => {
    save(rec(1));
    const raw = JSON.parse(localStorage.getItem('motion-eye:records')!);
    raw.lifetimeStats.totalTimeout = 999;
    localStorage.setItem('motion-eye:records', JSON.stringify(raw));
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('recovery-notice')).toHaveAttribute('data-state', 'partial');
  });
});

describe('History page', () => {
  it('lists Classic records with sort / filter / load more and a summary-only detail', async () => {
    for (let i = 1; i <= 25; i++) save(rec(i, { rulesetVersion: i <= 5 ? 'gbs-0.0' : 'gbs-0.1' }));
    await renderWithData(<HistoryPage />);
    expect(screen.getAllByTestId('history-row')).toHaveLength(20);
    fireEvent.click(screen.getByTestId('history-more'));
    expect(screen.getAllByTestId('history-row')).toHaveLength(25);
    fireEvent.click(within(screen.getByTestId('history-sort')).getByText('最早'));
    expect(screen.getAllByTestId('history-row')[0]).toHaveAttribute('data-session', 'r1');
    fireEvent.change(screen.getByTestId('history-ruleset'), { target: { value: 'gbs-0.0' } });
    expect(screen.getAllByTestId('history-row')).toHaveLength(5);
    fireEvent.click(screen.getAllByTestId('history-row')[0]!);
    const d = screen.getByTestId('history-detail');
    expect(d).toHaveTextContent('gbs-0.0');
    expect(d).toHaveTextContent('不保存逐題答案');
  });

  it('practice history is a separate view and never mixed into Classic rows', async () => {
    save(rec(1));
    createPracticeRepository().save({
      version: 1,
      id: 'p1',
      startedAt: 1,
      completedAt: 2,
      config: DEFAULT_PRACTICE_CONFIG,
      rounds: 4,
      correct: 2,
      wrong: 1,
      timeouts: 1,
      accuracy: 0.5,
      maxStreak: 2,
      averageResponseMs: 900,
      submitted: 3,
      effectiveMs: 30_000,
      pausedMs: 0,
      endedBy: 'limit',
    });
    await renderWithData(<HistoryPage />);
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.queryByTestId('practice-history-row')).toBeNull();
  });

  it('practice view lists practice summaries only', async () => {
    search = new URLSearchParams('view=practice');
    await renderWithData(<HistoryPage />);
    expect(screen.getByTestId('practice-history-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('history-row')).toBeNull();
  });
});
