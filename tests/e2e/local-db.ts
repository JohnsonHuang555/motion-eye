/**
 * Test-only access to the app's game documents (ADR-001: IndexedDB `motion-eye-local`, store
 * `documents`, keys = the former localStorage key names, values = the same JSON strings). Uses the raw
 * browser IndexedDB API inside the page — no app code — so seeding / inspecting works on any page of the
 * origin and never goes through the code under test. Writes only into the test's browser context.
 */
import type { Page } from '@playwright/test';

export const RECORDS_KEY = 'motion-eye:records';
export const PRACTICE_HISTORY_KEY = 'motion-eye:practice:history';
export const DATA_EPOCH_KEY = 'motion-eye:data-epoch';

type Op =
  | { kind: 'put'; entries: Record<string, string> }
  | { kind: 'get'; key: string }
  | { kind: 'delete'; keys: string[] }
  | { kind: 'keys' };

function run<T>(page: Page, op: Op): Promise<T> {
  return page.evaluate(
    (o) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('motion-eye-local', 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('documents'))
            req.result.createObjectStore('documents');
        };
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(
            'documents',
            o.kind === 'get' || o.kind === 'keys' ? 'readonly' : 'readwrite',
          );
          const store = tx.objectStore('documents');
          let out: unknown = null;
          if (o.kind === 'put') for (const [k, v] of Object.entries(o.entries)) store.put(v, k);
          if (o.kind === 'delete') for (const k of o.keys) store.delete(k);
          if (o.kind === 'get') {
            const g = store.get(o.key);
            g.onsuccess = () => (out = g.result ?? null);
          }
          if (o.kind === 'keys') {
            const g = store.getAllKeys();
            g.onsuccess = () => (out = (g.result as string[]).sort());
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out as never);
          };
          tx.onabort = () => {
            db.close();
            reject(new Error('transaction aborted'));
          };
        };
      }),
    op,
  ) as Promise<T>;
}

/** Puts raw documents (e.g. `{ 'motion-eye:records': JSON.stringify(payload) }`). */
export const putDocuments = (page: Page, entries: Record<string, string>) =>
  run<null>(page, { kind: 'put', entries });
export const getDocument = (page: Page, key: string) =>
  run<string | null>(page, { kind: 'get', key });
export const deleteDocuments = (page: Page, keys: string[]) =>
  run<null>(page, { kind: 'delete', keys });
export const documentKeys = (page: Page) => run<string[]>(page, { kind: 'keys' });

/** Parsed Classic payload (or null). */
export async function classicPayload(page: Page): Promise<{
  records: { sessionId: string }[];
  lifetimeStats: { totalGames: number };
} | null> {
  const raw = await getDocument(page, RECORDS_KEY);
  return raw === null ? null : JSON.parse(raw);
}

/**
 * Deletes the game database of this origin (the open app connection closes on versionchange). The next
 * app open recreates it and imports any legacy localStorage game keys present at that moment — i.e. the
 * same path a browser with pre-ADR-001 data takes.
 */
export async function deleteGameDb(page: Page): Promise<void> {
  const r = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.deleteDatabase('motion-eye-local');
        req.onsuccess = () => resolve('deleted');
        req.onerror = () => resolve('error');
        setTimeout(() => resolve('timeout'), 5000);
      }),
  );
  if (r !== 'deleted') throw new Error(`game database not deleted: ${r}`);
}

/** Test isolation: this context's localStorage + game database emptied (never another origin's data). */
export async function resetLocalData(page: Page): Promise<void> {
  await page.evaluate(() => localStorage.clear()); // isolated test context only
  await deleteGameDb(page);
}

/**
 * Seeds legacy localStorage game data (as written before ADR-001) and deletes the database, so the next
 * page load migrates exactly these documents.
 */
export async function seedLegacy(page: Page, entries: Record<string, string>): Promise<void> {
  await page.evaluate((e) => {
    for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v);
  }, entries);
  await deleteGameDb(page);
}

/** Parsed committed document (null when absent). */
export async function readStored<T = unknown>(page: Page, key: string): Promise<T | null> {
  const raw = await getDocument(page, key);
  return raw === null ? null : (JSON.parse(raw) as T);
}
