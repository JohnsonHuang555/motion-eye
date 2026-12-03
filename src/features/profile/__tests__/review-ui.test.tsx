/**
 * Phase 2C Review Fixes — UI:
 *   P2-04  History: score sort starts with the current ruleset; "all versions" + score / accuracy sort
 *          shows the cross-ruleset notice; every row keeps its ruleset; 0-point runs are valid.
 *   P1-02  Profile: the recovery notice says "may be incomplete" only when statistics may have been
 *          lost, and keeps saying it after later saves.
 *   P2-02  Settings: failed export → error, no download; partial → explicit confirmation; success /
 *          empty → "download started" wording (never "backup complete"); the clear dialog stays open.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RULESET_VERSION, type GameRecord } from '@/features/game/domain/types';
import {
  createLocalStorageRepository,
  STORAGE_KEY,
} from '@/features/game/infrastructure/storage/local-storage-repository';
import { SETTINGS_KEY } from '@/features/settings/settings-model';
import { SettingsPage } from '@/features/settings/settings-page';
import { breakIndexedDB, readDocs, renderWithData } from '@/testing/render';
import { HistoryPage } from '../history-page';
import { ProfilePage } from '../profile-page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/history',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

const rec = (i: number, o: Partial<GameRecord> = {}): GameRecord => ({
  sessionId: `r${i}`,
  rulesetVersion: RULESET_VERSION,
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

const zero = (i: number, o: Partial<GameRecord> = {}) =>
  rec(i, {
    finalScore: 0,
    correctCount: 0,
    wrongCount: 3,
    totalAnswered: 3,
    accuracy: 0,
    maxCombo: 0,
    highestPassedLevel: 0,
    fastestSuccessfulBaseDurationMs: null,
    ...o,
  });

const repo = () => createLocalStorageRepository({ getStorage: () => window.localStorage });

beforeEach(() => window.localStorage.clear()); // test isolation (jsdom only)
afterEach(() => vi.restoreAllMocks());

const rows = () => screen.getAllByTestId('history-row').map((r) => r.getAttribute('data-session'));

describe('P2-04 — cross-ruleset score comparison', () => {
  function seed() {
    repo().save(rec(1, { rulesetVersion: 'gbs-0.0', finalScore: 9_000 })); // old ruleset, high score
    repo().save(rec(2));
    repo().save(zero(3)); // a valid 0-point run of the current ruleset
    repo().save(rec(4, { finalScore: 700 }));
  }

  it('date sort over all versions: every record, ruleset tag on every row, no notice', async () => {
    seed();
    await renderWithData(<HistoryPage />);
    expect(rows()).toEqual(['r4', 'r3', 'r2', 'r1']);
    expect(screen.queryByTestId('history-cross-ruleset')).toBeNull();
    for (const row of screen.getAllByTestId('history-row'))
      expect(row.textContent).toMatch(/gbs-0\.[01]/);
  });

  it('score sort starts with the current ruleset (0-point run included, old record kept)', async () => {
    seed();
    await renderWithData(<HistoryPage />);
    fireEvent.click(within(screen.getByTestId('history-sort')).getByText('分數最高'));
    expect((screen.getByTestId('history-ruleset') as HTMLSelectElement).value).toBe(
      RULESET_VERSION,
    );
    expect(rows()).toEqual(['r4', 'r2', 'r3']);
    expect(screen.queryByTestId('history-cross-ruleset')).toBeNull();
  });

  it('all versions + score sort → shown, with the cross-ruleset notice (zh-TW)', async () => {
    seed();
    await renderWithData(<HistoryPage />);
    fireEvent.click(within(screen.getByTestId('history-sort')).getByText('分數最高'));
    fireEvent.change(screen.getByTestId('history-ruleset'), { target: { value: 'all' } });
    expect(rows()).toEqual(['r1', 'r4', 'r2', 'r3']); // old score is not re-calculated or removed
    expect(screen.getByTestId('history-cross-ruleset').textContent).toBe(
      '不同遊戲規則版本的難度與計分條件可能不同，分數僅供歷史紀錄參考。',
    );
  });

  it('the notice in English, also for accuracy sort', async () => {
    seed();
    await renderWithData(<HistoryPage />, 'en');
    fireEvent.click(within(screen.getByTestId('history-sort')).getByText('Top accuracy'));
    expect(screen.getByTestId('history-cross-ruleset').textContent).toBe(
      'Scores from different ruleset versions may reflect different difficulty and scoring conditions and are shown for historical reference only.',
    );
  });

  it('only one ruleset → no notice and no forced filter change', async () => {
    repo().save(rec(1));
    repo().save(zero(2));
    await renderWithData(<HistoryPage />);
    fireEvent.click(within(screen.getByTestId('history-sort')).getByText('分數最高'));
    expect(rows()).toEqual(['r1', 'r2']);
    expect(screen.queryByTestId('history-cross-ruleset')).toBeNull();
  });

  it('the all-time best explains it is historical reference only; lifetime stats unchanged', async () => {
    seed();
    await renderWithData(<ProfilePage />);
    expect(screen.getByText('含所有規則版本，僅供歷史參考')).toBeTruthy();
    // The legacy data was imported into IndexedDB unchanged.
    expect(JSON.parse((await readDocs()).get(STORAGE_KEY)!).lifetimeStats.totalGames).toBe(4);
  });
});

describe('P1-02 — profile recovery notice', () => {
  it('statistics lifted from records → "may be incomplete", still after later saves', async () => {
    for (let i = 1; i <= 3; i++) repo().save(rec(i));
    const p = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...p,
        lifetimeStats: { ...p.lifetimeStats, totalCorrect: 1, totalAnswered: 10 },
      }),
    );
    repo().save(rec(4)); // recovery write
    repo().save(rec(5));
    await renderWithData(<ProfilePage />);
    const n = screen.getByTestId('recovery-notice');
    expect(n.getAttribute('data-state')).toBe('ok');
    expect(n.textContent).toContain('部分生涯統計可能不完整');
  });

  it('a repair that lost nothing → "repaired, no career stats lost"', async () => {
    repo().save(rec(1));
    const p = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...p, recentSessionIds: 'x' }));
    repo().save(rec(2));
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('recovery-notice').textContent).toContain('生涯統計未受影響');
  });

  it('a damaged recovery note never crashes the profile', async () => {
    repo().save(rec(1));
    const p = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...p, meta: { ...p.meta, recovery: { issues: 123 } } }),
    );
    await renderWithData(<ProfilePage />);
    expect(screen.getByTestId('recovery-notice').getAttribute('data-state')).toBe('partial');
    expect(screen.getByTestId('profile-lifetime')).toBeTruthy(); // valid data still shown
  });
});

describe('P2-02 — settings export outcome', () => {
  function stubDownload() {
    const created: Blob[] = [];
    Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => {
        created.push(b);
        return 'blob:x';
      }),
      revokeObjectURL: vi.fn(),
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    return { created, click };
  }

  it('success → download started, wording never claims a verified / complete backup', async () => {
    repo().save(rec(1));
    const { click } = stubDownload();
    await renderWithData(<SettingsPage />);
    fireEvent.click(screen.getByTestId('data-export'));
    const status = await screen.findByTestId('export-status');
    expect(click).toHaveBeenCalledTimes(1);
    expect(status.getAttribute('data-state')).toBe('success');
    expect(status.textContent).toMatch(/motion-eye-export-\d{4}-\d{2}-\d{2}\.json/);
    expect(status.textContent).toContain('未驗證');
    expect(status.textContent).not.toContain('備份完成');
  });

  it('no records → empty export with an explicit "no game records" message', async () => {
    stubDownload();
    await renderWithData(<SettingsPage />, 'en');
    fireEvent.click(screen.getByTestId('data-export'));
    const status = await screen.findByTestId('export-status');
    expect(status.getAttribute('data-state')).toBe('empty');
    expect(status.textContent).toContain('There are no game records yet');
  });

  it('storage unreadable → failed: no download, error shown, data untouched', async () => {
    const { click } = stubDownload();
    await renderWithData(<SettingsPage />);
    breakIndexedDB(); // game records cannot be read any more
    fireEvent.click(screen.getByTestId('data-export'));
    expect(click).not.toHaveBeenCalled();
    const status = await screen.findByTestId('export-status');
    expect(status.getAttribute('data-state')).toBe('failed');
    expect(status.textContent).toContain('匯出失敗');
    expect(status.textContent).toContain('請勿把這次操作當成已備份');
  });

  it('partial → explicit confirmation; cancel downloads nothing, continue downloads a marked file', async () => {
    repo().save(rec(1));
    window.localStorage.setItem(SETTINGS_KEY, '{broken');
    const { click, created } = stubDownload();
    await renderWithData(<SettingsPage />);
    fireEvent.click(screen.getByTestId('data-export'));
    expect((await screen.findByTestId('export-partial')).textContent).toContain('偏好設定');
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('export-partial-cancel'));
    expect(screen.queryByTestId('export-partial')).toBeNull();
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('data-export'));
    fireEvent.click(await screen.findByTestId('export-partial-continue'));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    const json = JSON.parse(await created[0]!.text());
    expect(json).toMatchObject({
      completeness: 'partial',
      issues: [{ block: 'settings', kind: 'parse-error' }],
      verification: 'local-unverified',
    });
    expect((await screen.findByTestId('export-status')).getAttribute('data-state')).toBe(
      'partial-done',
    );
  });

  it('download initiation error → failed, not success', async () => {
    repo().save(rec(1));
    Object.assign(URL, {
      createObjectURL: vi.fn(() => {
        throw new Error('blocked');
      }),
      revokeObjectURL: vi.fn(),
    });
    await renderWithData(<SettingsPage />);
    fireEvent.click(screen.getByTestId('data-export'));
    expect((await screen.findByTestId('export-status')).getAttribute('data-state')).toBe('failed');
  });

  it('export from the clear dialog never clears and never closes the dialog', async () => {
    repo().save(rec(1));
    const { click } = stubDownload();
    await renderWithData(<SettingsPage />);
    fireEvent.click(screen.getByTestId('data-clear-classic'));
    const dialog = screen.getByTestId('clear-dialog');
    fireEvent.click(within(dialog).getByTestId('clear-export'));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('clear-dialog')).toBeTruthy();
    expect((await within(dialog).findByTestId('export-status')).getAttribute('data-state')).toBe(
      'success',
    );
    expect((await readDocs()).get(STORAGE_KEY)).toBeDefined();
    await act(async () => fireEvent.click(within(dialog).getByTestId('clear-confirm')));
    await waitFor(async () => expect((await readDocs()).get(STORAGE_KEY)).toBeUndefined());
  });

  it('export failure inside the clear dialog → error shown, data kept, dialog open', async () => {
    repo().save(rec(1));
    stubDownload();
    await renderWithData(<SettingsPage />);
    fireEvent.click(screen.getByTestId('data-clear-all'));
    const restore = breakIndexedDB();
    fireEvent.click(within(screen.getByTestId('clear-dialog')).getByTestId('clear-export'));
    expect(
      (await within(screen.getByTestId('clear-dialog')).findByTestId('export-status')).getAttribute(
        'data-state',
      ),
    ).toBe('failed');
    restore();
    expect((await readDocs()).get(STORAGE_KEY)).toBeDefined();
  });
});
