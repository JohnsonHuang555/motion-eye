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
