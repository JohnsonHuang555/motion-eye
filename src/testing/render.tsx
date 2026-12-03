/** Test helpers: render UI inside the i18n provider and a fake game context (no controller). */
import { act, render, waitFor, type RenderResult } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { EMPTY_SNAPSHOT, type GameSnapshot } from '@/features/game/application/game-controller';
import { GameContext, PresentationContext } from '@/features/game/components/game-context';
import type { GameCommands, GameSessionHandle } from '@/features/game/hooks/use-game-session';
import { createGameStore } from '@/features/game/stores/game-store';
import { createPresentationStore } from '@/features/game/stores/presentation-store';
import type { Locale } from '@/i18n/config';
import { I18nProvider } from '@/i18n/i18n-provider';
import { refreshLocalData } from '@/features/data/local-data-store';
import {
  createGameDataStore,
  resetAppLocalDbForTests,
} from '@/features/game/infrastructure/storage/local-db-repository';

export function renderWithI18n(ui: ReactNode, locale: Locale = 'zh-TW'): RenderResult {
  return render(<I18nProvider initialLocale={locale}>{ui}</I18nProvider>);
}

/**
 * Renders UI that reads local game data (ADR-001: async, from IndexedDB) and waits until the first
 * snapshot is shown. localStorage seeded before the call is imported by the one-time migration, as in a
 * browser with legacy data.
 */
export async function renderWithData(
  ui: ReactNode,
  locale: Locale = 'zh-TW',
): Promise<RenderResult> {
  const result = renderWithI18n(ui, locale);
  await settleLocalData();
  return result;
}

/** Re-reads the documents and lets React commit the new snapshot. */
export async function settleLocalData(): Promise<void> {
  await act(async () => {
    await refreshLocalData();
  });
  await waitFor(() => undefined);
}

/** The committed documents (one readonly transaction). */
export async function readDocs(): Promise<Map<string, string>> {
  const r = await createGameDataStore().readDocuments();
  if (!r.ok) throw new Error(`documents unreadable: ${r.error}`);
  return new Map(r.docs);
}

/**
 * Makes the game database unopenable from now on (the next open fails) — models IndexedDB being
 * blocked / unavailable. Returns a restore function that brings the original factory back.
 */
export function breakIndexedDB(): () => void {
  const original = globalThis.indexedDB;
  resetAppLocalDbForTests();
  globalThis.indexedDB = {
    open: () => {
      throw new DOMException('denied', 'SecurityError');
    },
  } as unknown as IDBFactory;
  return () => {
    resetAppLocalDbForTests();
    globalThis.indexedDB = original;
  };
}

export function fakeCommands(): {
  [K in keyof GameCommands]: GameCommands[K] & ReturnType<typeof vi.fn>;
} {
  return {
    start: vi.fn(),
    submitChoice: vi.fn(),
    inputKey: vi.fn(),
    submitInput: vi.fn(),
    exit: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    finishPractice: vi.fn(),
    attachStage: vi.fn(() => ({ report: vi.fn(), detach: vi.fn() })),
    now: vi.fn(() => 0),
    debugSettle: vi.fn(),
    debugContent: vi.fn(() => null),
    debugInterrupt: vi.fn(),
  } as never;
}

export function renderGameUi(
  ui: ReactNode,
  snapshot: Partial<GameSnapshot>,
  opts: { locale?: Locale; previousBest?: number | null } = {},
) {
  const store = createGameStore();
  store.getState().setSnapshot({ ...EMPTY_SNAPSHOT, ...snapshot });
  const commands = fakeCommands();
  const handle: GameSessionHandle = { store, commands, rendererRef: { current: null } };
  const presentation = createPresentationStore();
  presentation.beginRun(snapshot.sessionId ?? 's-test', opts.previousBest ?? null);
  const result = render(
    <I18nProvider initialLocale={opts.locale ?? 'zh-TW'}>
      <GameContext.Provider value={handle}>
        <PresentationContext.Provider value={presentation}>{ui}</PresentationContext.Provider>
      </GameContext.Provider>
    </I18nProvider>,
  );
  const set = (patch: Partial<GameSnapshot>) =>
    store.getState().setSnapshot({ ...store.getState().snapshot, ...patch });
  return { ...result, store, commands, presentation, set };
}
