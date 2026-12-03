# IndexedDB migration (legacy localStorage → `motion-eye-local`)

Decision: [ADR-001](adr/ADR-001-local-storage-architecture.md) (Option B). Code:
`src/features/game/infrastructure/storage/local-db.ts` (`migrate`) and `local-db-repository.ts`
(`createAppLocalDb`). Tests: `src/features/game/infrastructure/__tests__/indexeddb-migration.test.ts`
(fake-indexeddb) and the real-engine tests `M-1` (tests/e2e/concurrency.spec.ts) and `D-4`
(tests/smoke/data-integrity.spec.ts, Chromium / Firefox / WebKit).

## What moves

| Legacy localStorage key                    | Database document                     | Notes                                                   |
| ------------------------------------------ | ------------------------------------- | ------------------------------------------------------- |
| `motion-eye:records`                       | same key                              | raw string — V1, V2, corrupted or unknown version as is |
| `motion-eye:records:corrupted:*`           | same key                              | recovery backups                                        |
| `motion-eye:records:quarantine:*`          | same key                              | quarantine backups                                      |
| `motion-eye:practice:history` (+ backups)  | same key                              | raw string                                              |
| `motion-eye:data-epoch` (Phase 2D-1 v1)    | same key, converted to `{version: 2}` | counters become tokens `legacy-<n>`                     |
| `motion-eye:write-seq`                     | — (removed after migration)           | obsolete coordination marker                            |
| database `motion-eye-coordination`         | — (deleted after migration)           | obsolete coordination database                          |
| settings, practice setup, tutorial, locale | stay in localStorage / cookie         | preferences, not game records                           |

Documents are imported **byte for byte**. Validation, V1 → V2 upgrade, recovery and backups stay where
they were: in the repositories, which now run inside the save transaction. So a migrated corrupted or
unknown-version payload behaves exactly as it did in localStorage (recovered on the next save with a
verified backup / never overwritten).

## Lifecycle

1. **Detect** — on every database open, inside the first readwrite transaction: if the marker
   `motion-eye:migration` exists, stop (already migrated, by this tab or another).
2. **Read** — every owned legacy key is read from localStorage in that transaction's callback. A read
   failure aborts the transaction: unknown legacy data is never treated as "empty".
3. **Write + marker (one transaction)** — each document is added; a key that already exists in the
   database is **never overwritten** — the legacy copy is stored as a backup (`…:corrupted:*`) instead.
   The marker `{version: 1, at, from: 'localStorage', keys}` is written in the **same** transaction.
4. **Commit** — success only on the transaction's `complete`. Abort / error / timeout ⇒ nothing was
   imported, no marker, the open fails with `migration-failed`, legacy data untouched; retried on the
   next open (next page load).
5. **Verify** — a new readonly transaction reads the marker back.
6. **Authoritative** — from now on only the database is read and written for game records.
7. **Cleanup** — the imported legacy keys and the obsolete `motion-eye:write-seq` key are removed;
   the obsolete coordination database is deleted. Cleanup is best effort: a key that cannot be removed
   stays as an inert copy and is **never imported again** (the marker exists).

## Guarantees

- **Idempotent / multi-tab safe** — the marker check and the import are one readwrite transaction;
  IndexedDB serialises readwrite transactions, so with several tabs opening at once exactly one imports
  and the others see the marker (test: three tabs at once, counts unchanged).
- **No double counting** — the marker prevents re-import after success, after an interrupted cleanup and
  after a clear (Clear All deletes documents but keeps the marker).
- **No dual write** — after migration nothing writes game records to localStorage.
- **Never overwrites newer database data** — conflicts are kept as backups.
- **Failure keeps legacy data** — nothing is removed from localStorage unless the import committed and was
  read back.

## IndexedDB unavailable

No migration runs and localStorage is left untouched. The game stays playable; results say "could not
be saved"; Profile / History say records cannot be read right now. There is **no** fallback write to
localStorage (that would recreate a second writable source).

## Old-version tabs

A tab still running pre-ADR code after the deploy keeps reading / writing localStorage. Its writes after
the migration are not imported (the marker exists) and not merged; they stay inert until the player
clears data. Reloading old tabs after the update avoids this. Rolling the code back shows the localStorage
state at migration time (or nothing after cleanup): runs played since live only in IndexedDB.

## Database upgrades

`LOCAL_DB_VERSION` (1) is independent of the record schema (V2) and the ruleset. A future upgrade opens
with a higher version; open connections close themselves on `versionchange` so the upgrade is not
blocked, and an open that stays blocked fails after the open timeout (`open-blocked`) instead of hanging.

## Test matrix

| Case                                                    | Where                                 |
| ------------------------------------------------------- | ------------------------------------- |
| first-time user, V1, V2 > 200 games, several rulesets   | indexeddb-migration.test.ts           |
| practice history, recovery note, corrupted, unknown     | indexeddb-migration.test.ts           |
| migration abort / write error / interrupted / retry     | indexeddb-migration.test.ts           |
| three tabs, refresh after migration, legacy present     | indexeddb-migration.test.ts, M-1, D-4 |
| no overwrite of newer data, Clear All without re-import | indexeddb-migration.test.ts           |
| upgrade / versionchange / blocked                       | local-db.test.ts                      |
| IndexedDB unavailable                                   | indexeddb-migration.test.ts, F-3      |
| old-version tab coexisting                              | documented above (not automated)      |
