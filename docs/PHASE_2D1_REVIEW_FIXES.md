# Phase 2D-1 Review Fixes

Scope: the review of PR #4 (Phase 2D-1 "Engineering Hardening & QA Foundation"). Only review fixes —
no Phase 2D-2 work, no balance, scoring, ruleset or difficulty change. Architecture decision:
[ADR-001](adr/ADR-001-local-storage-architecture.md) — **Option B**, IndexedDB as the single authoritative
store for game records. Migration: [INDEXEDDB_MIGRATION.md](INDEXEDDB_MIGRATION.md).

Evidence conventions: _fake-indexeddb_ = deterministic spec engine in Vitest (fault injection; not
browser evidence). _Real engine_ = Playwright on the browser's own IndexedDB (Chromium locally and in CI;
Firefox / WebKit in CI only). Mobile projects are emulations, not devices.

## Reproduction (before the fix)

Run on `307cab8` with a temporary test (fake-indexeddb, deterministic faults); all three failed as
predicted by the review:

```
× P1-01 an aborted IndexedDB commit is still reported as a coordinated success
× P1-02 a missing mirror is accepted although IndexedDB holds a newer sequence (fail-open)
× P1-03 a failed epoch bump still deletes the records (pending runs could write them back)
AssertionError: expected { ok: true, value: 'saved', … } to deeply equal { ok: false, error: 'lock-failed' }
AssertionError: expected { ok: true, seq: 5 } to deeply equal { ok: false }
AssertionError: expected null not to be null
```

The modules under test (`storage-lock.ts`, `write-sequence.ts`, `coordinated-sinks.ts`) were removed by
the fix, so the reproduction now lives here and in the ADR; the regression tests below assert the same
properties on the new store.

---

## P1-01 — IndexedDB commit failure reported as success

- **Root cause:** records were written to localStorage, then the sequence was committed in IndexedDB;
  the lock wrapper reported success from the request callbacks, not from the transaction's `complete`,
  and nothing could undo the localStorage write when the IndexedDB transaction aborted.
- **Impact:** "saved" (and a new personal best) shown for a run whose coordination failed; the next tab
  could compute freshness from a sequence that never committed and overwrite valid data.
- **Architecture decision:** ADR-001 Option B — the record, stats, best, ledger, epoch check and any
  backup are written in ONE readwrite transaction.
- **Fix:** `local-db.ts` `transact()` — success only on `oncomplete`; `onabort` / `onerror` / thrown
  writes / timeout are typed failures (`unsupported`, `open-failed`, `open-blocked`, `open-timeout`,
  `migration-failed`, `read-failed`, `tx-failed`, `tx-aborted`, `quota-exceeded`, `timeout`,
  `uncertain`). Request errors are not `preventDefault`-ed, so a failed write always aborts the
  transaction. No explicit `commit()`: auto-commit after the writes, `complete` decides.
- **Regression tests:** `local-db.test.ts` — open failed, open blocked, read failure, write failure,
  quota, staging throws, request success then abort, complete, failed save never produces a best, a
  later tab saves on top of intact data, retry is a duplicate. `async-save.test.ts` — result shown on
  storage failure, every failure kind → never "new best". Real engine: `F-1` (Chromium),
  `D-3` (Chromium / Firefox / WebKit), `review-fixes.spec.ts` (quota on the records document).
- **Verification:** each test reads the committed documents (raw IndexedDB) and compares them with the
  state before the failure.
- **Remaining risk / limitations:** a browser can still evict the whole database (storage pressure,
  user clearing site data) — reported as unavailable, never faked.

## P1-02 — write-sequence fail-open / no atomicity

- **Root cause:** a missing or invalid localStorage mirror was treated as "caught up" although
  IndexedDB held a newer sequence; data (localStorage) and sequence (IndexedDB) could not commit together.
- **Impact:** a tab with a stale view could overwrite a newer payload (lost runs, wrong career stats).
- **Architecture decision:** Option B — no mirror, no sequence, no polling: transactions always read
  the last committed state and the browser serialises overlapping readwrite transactions across tabs.
- **Fix:** removed `write-sequence.ts`, `storage-lock.ts`, `coordinated-sinks.ts`, the
  `motion-eye-coordination` database and the `motion-eye:write-seq` key (cleaned up by the migration).
- **Regression tests:** `local-db.test.ts` "concurrent tabs" (60 sessions from 3 connections; the same
  session from 3 tabs); `game-data-store.test.ts` (54 saves + a clear); real engine `C-0` (the old
  read-then-write pattern in separate transactions loses a run; the real save does not), `C-1/2`
  (54 saves, 3 tabs), `C-3`, `C-4/5`, `C-6b`, `C-15`, `D-1` (51 saves, 3 tabs, three engines).
- **Verification:** record count, unique session ids, lifetime totals and the ruleset best of the final
  documents.
- **Remaining risk:** none specific; the old mirror states (missing / invalid) no longer exist.

## P1-03 — data epoch / clear safety

- **Root cause:** the epoch bump and the deletion were two writes; a failed bump still deleted the
  records, so runs started before the clear could write them back.
- **Impact:** cleared data resurrected; a failed clear reported as done.
- **Architecture decision:** Option B — epoch (per-scope random token) and the scope's documents are in
  the same database; a clear replaces the token AND deletes the documents in ONE transaction.
- **Fix:** `data-epoch.ts` (strict parse: missing = `initial`, invalid = no tickets / saves refused until
  a clear rewrites it; legacy v1 counters → `legacy-n`), `GameDataStore.clearScopes`, per-scope Clear All
  in `clearLocalDataCoordinated` (database part first; preferences only for scopes whose database part
  succeeded; each scope reported `cleared` / `failed`), partial-clear toast in Settings. Never
  `localStorage.clear()`.
- **Regression tests:** `game-data-store.test.ts` — corrupted epoch, missing epoch, invalid tickets,
  pending save → clear, clear → save, clear failure (abort / quota / SecurityError / write error) →
  pending save still saves, scope isolation incl. backups, clear all, 54 saves vs a clear (no
  resurrection, stats = records); `local-data-2d1.test.ts` — per-scope results, database failure
  (partial), localStorage unavailable (partial), one stubborn key; `indexeddb-migration.test.ts` — no
  re-import after Clear All. Real engine: `C-6`, `C-6b`, `D-2`, `N-3/4`, `2C-18/19`.
- **Remaining risk / limitation:** Clear All spans IndexedDB and localStorage and is **not** atomic across
  them — reported per scope, shown as a partial clear.

## P2-01 — operations without time bounds

- **Root cause:** lock waits and polling had bounds, but an IndexedDB request / transaction could hang
  ("saving…" forever).
- **Fix:** open timeout (5 s; `open-blocked` vs `open-timeout`), transaction timeout (5 s) that calls
  `abort()`; if abort is no longer possible the result is `uncertain` after a 1 s grace (the transaction
  may have committed). Late events after a result are ignored. Phases: opening → migrating → waiting →
  reading → writing → committing → completed. A later transaction is still ordered after the timed-out
  one by the browser — no unsafe concurrent write. UI: `timeout` = "not saved", `uncertain` = "could not
  be confirmed; check Profile later".
- **Regression tests:** `local-db.test.ts` "timeouts and uncertain results" (queued past the timeout →
  aborted, never committed later; abort impossible → uncertain, late commit ignored, retry = duplicate),
  "versionchange / upgrade"; real engine `F-2`, `C-14` (restart while saving).
- **Remaining risk:** `uncertain` is rare but possible; the session ledger makes a retry idempotent.

## P2-02 — practice setup / settings write ordering

- **Root cause:** the practice setup wrote storage inside a React state updater (double-invoked under
  Strict Mode) and on every slider step; settings wrote a whole in-memory copy (a stale tab could
  overwrite a newer field).
- **Fix:** practice setup — state update is pure; writes coalesced (300 ms), flushed on start / page hide /
  unmount; start writes the setup on screen; a clear (data-changed event) or another tab's change
  (storage event) cancels the pending write and reloads; storage unavailable never blocks play.
  Settings — synchronous field merge with the stored value.
- **Regression tests:** `practice-config-writes.test.tsx` (Strict Mode + rapid changes → one write;
  start before the delay; clear / other tab cancels; unmount / pagehide flush; storage unavailable),
  `settings-runtime.test.ts` (rapid updates in order; other tab's field kept); real engine `C-9`, `C-8`.

## P2-03 — save ticket freshness

- **Root cause:** the ticket was read from localStorage without a consistent epoch and could be replaced
  on retry.
- **Fix:** the ticket `{scope, epoch, sessionId}` is read in a readonly transaction when the run starts
  (asynchronously; the controller hands the promise to the save), is bound to the session id, never
  refreshed on retry; acquisition failure ⇒ not saved, told to the player (`unavailable` when the
  database cannot be opened, otherwise `invalid-ticket`). Debug
  runs take no ticket and never save.
- **Regression tests:** `game-data-store.test.ts` "save tickets" (scope / session binding, null,
  rejected, malformed token, async ticket never refreshed), `async-save.test.ts` (promise ticket,
  rejected ticket, debug runs, controller on the real store: clear during the run → `cleared`, nothing
  written; IndexedDB unavailable → result shown, `unavailable`).

## Reads, export and notifications

- Reads: one readonly transaction per refresh (`local-data-store.ts`): `loading` / `ready` /
  `unavailable`. Pages show loading, never "no records", until the snapshot arrives; unavailable shows
  "records cannot be read right now".
- Export: Classic + practice from one readonly transaction; settings from localStorage (documented: not
  one cross-storage atomic snapshot). Database unreadable ⇒ export fails (never a settings-only file).
- Notifications: `BroadcastChannel('motion-eye:data')` + a same-tab event, sent only after commit,
  carrying scopes only (no data); receivers re-read. Fallback: `storage` events, focus and
  visibilitychange. A generation counter makes the newest read win. Listeners are removed when the last
  subscriber leaves. Tests: `N-1`, `N-2`, `N-3/4`, `D-5`.

## Replaced tests

`storage-coordination.test.ts` (lock lifecycle, write sequence, coordinated sinks) was removed with the
modules. Mapping: lock serialisation / lost updates → "concurrent tabs" + C-0/C-1/2; lock timeout →
transaction timeout tests + F-2; epochs / clear vs save → `game-data-store.test.ts` + C-6/C-6b; mirror
freshness → no longer a failure mode (one store). The repository snapshot tests were kept
(`repository-snapshot.test.ts`).

## Known limitations

- fake-indexeddb is not a browser; real engines are covered by Playwright (Firefox / WebKit in CI only).
- Mobile projects are emulations; no real-device run (see REAL_DEVICE_QA.md).
- Old-version tabs open during the update keep writing localStorage (not imported; documented).
