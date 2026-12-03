/** Client for the harness-only page /dev/storage-harness (see src/features/qa/storage-harness.tsx). */
import { expect, type BrowserContext, type Page } from '@playwright/test';

type Outcome = { status: string; error?: string };
type Ticket = { scope: string; epoch: string; sessionId: string } | null;

export type Harness = {
  indexedDBSupported(): boolean;
  openTicket(id: string): Promise<Ticket>;
  openPracticeTicket(id: string): Promise<Ticket>;
  saveClassic(id: string, ticket?: Ticket, score?: number): Promise<string>;
  saveClassicOutcome(id: string, ticket?: Ticket): Promise<Outcome>;
  savePractice(id: string, ticket?: Ticket): Promise<string>;
  prepareTimedSave(id: string, txTimeoutMs: number): Promise<boolean>;
  runTimedSave(id: string): Promise<Outcome>;
  saveAborted(id: string): Promise<Outcome>;
  saveWithoutIndexedDB(id: string): Promise<Outcome>;
  clear(scopes: string[]): Promise<{ ok: boolean; scopes: Record<string, string> }>;
  snapshot(): Promise<Snapshot>;
  damageRecoveryNote(): Promise<void>;
  unsafeSlowSave(id: string, delayMs: number): Promise<string>;
  holdTransaction(ms: number): Promise<string>;
};

export type Snapshot = {
  ok: boolean;
  sessionIds: string[];
  lifetimeStats: { totalGames: number };
  bests: { rulesetVersion: string; bestScore: number }[];
  health: { state: string };
  epoch: string | null;
  backups: number;
  practiceCount: number;
};

export async function harness(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/dev/storage-harness');
  await expect(page.getByTestId('storage-harness')).toHaveAttribute('data-ready', 'true');
  return page;
}

/** Runs `fn(api, arg)` inside the page (the function is serialised; it must be self-contained). */
export const h = <T>(
  page: Page,
  fn: (api: Harness, arg: unknown) => T | Promise<T>,
  arg?: unknown,
) =>
  page.evaluate(
    ([src, a]) => {
      const api = (window as unknown as { __meStorageHarness: Harness }).__meStorageHarness;
      return new Function('api', 'arg', `return (${src})(api, arg);`)(api, a);
    },
    [fn.toString(), arg] as const,
  ) as Promise<T>;

export const snapshot = (page: Page) => h(page, (api) => api.snapshot());
