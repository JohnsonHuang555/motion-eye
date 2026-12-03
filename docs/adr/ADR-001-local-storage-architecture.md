# ADR-001 — Local game data storage architecture

- **Status:** Accepted (Phase 2D-1 review fixes, PR #4)
- **Date:** 2026-12-03
- **Scope:** where the official local game records live and how they are mutated. UI preferences
  (settings, practice setup, tutorial flag, locale cookie) are out of scope and stay in `localStorage`.

## Context

Phase 2D-1 made cross-tab saves coordinated with: `localStorage` records + an exclusive Web Lock + an
IndexedDB write-sequence number + a `localStorage` sequence mirror + a `localStorage` data epoch +
freshness polling. The review (P1-01…P1-03) found failures that all share one root cause: **the data
and the coordination metadata live in two storage systems that cannot commit together.** Reproduced on
`307cab8` (deterministic fault injection with `fake-indexeddb`):

| Issue | Reproduction                                                                       | Observed                                    |
| ----- | ---------------------------------------------------------------------------------- | ------------------------------------------- |
| P1-01 | records + mirror written to `localStorage`, IndexedDB sequence transaction aborted | `{ ok: true, coordinated: true }` (success) |
| P1-02 | IndexedDB holds sequence 5, this tab's mirror is missing                           | `catchUp → { ok: true }` (fail-open)        |
| P1-03 | data-epoch write throws (`QuotaExceededError`) during "clear Classic"              | records deleted anyway                      |

A Web Lock gives mutual exclusion, not atomicity: nothing makes "records written" and "sequence
committed" (or "epoch bumped" and "records deleted") succeed or fail together, and a tab closed between
the two leaves a state the next tab cannot classify.

## Options

**Option A — keep localStorage + Web Locks + IndexedDB sequence, add a recovery protocol.** Would need:
a durable "write intent" record before every write, roll-forward / roll-back on the next open, a
classification of missing / invalid / unavailable mirrors, epoch-before-delete ordering with its own
intent, bounded waits for three different primitives, and fail-closed behaviour whenever any of the
three states disagree. Every rule adds a new cross-system window (intent written but data not, data
written but intent not cleared…), so the protocol is a home-made two-phase commit over two stores with
no shared log.

**Option B — IndexedDB is the single authoritative store for game records.** One database
(`motion-eye-local`), one object store holding whole documents: the Classic Schema V2 payload, the
practice history, the data epochs, recovery / quarantine backups, the migration marker. Every mutation
is **one readwrite transaction**: read → validate / recover → modify → write → commit. IndexedDB
guarantees all-or-nothing commits and serialises overlapping readwrite transactions across tabs, so
no lock, sequence number, mirror or polling is needed.

## Comparison

| Criterion                | Option A                                                                  | Option B                                                                                    |
| ------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Atomicity                | None across systems; emulated with intents                                | Native: record + stats + bests + ledger + epoch + backup in one transaction                 |
| Cross-tab consistency    | Lock + freshness polling + mirror; every tab must cooperate               | Transactions serialised by the browser; every transaction sees the last committed state     |
| Commit failure           | Data may already be in localStorage → "uncertain" state to repair         | Abort = nothing written; failure reported; retry is idempotent (session ledger)             |
| Tab close mid-write      | Leaves half-applied state for the next tab to diagnose                    | Uncommitted transaction is discarded by the browser                                         |
| Migration cost           | None                                                                      | One-time, idempotent import of the V2 payload (same document format)                        |
| Browser support          | Web Locks need a secure context; IndexedDB needed anyway for the sequence | IndexedDB in every target engine (probe: Chromium, Firefox, WebKit); no secure-context need |
| Runtime complexity       | Lock + sequence + mirror + epoch + polling + recovery protocol            | Open / migrate / one transaction helper; existing validation logic reused unchanged         |
| Test complexity          | Fault matrix over 3 primitives × interleavings                            | Fault injection on one transaction boundary (open, read, write, abort, timeout)             |
| Maintenance cost         | High — invariants spread over modules and storage systems                 | Low — one place where records are written                                                   |
| Future cloud integration | Hard to reason about what was committed locally                           | Clear local commit point; a sync layer can read / write the same documents transactionally  |

## Decision

**Option B.** Option A cannot give a reliable guarantee under an explicit failure model (commit
failure, tab termination, partial writes) without re-implementing transactions on top of two stores.
Option B gets atomicity and cross-tab ordering from the platform with a smaller change, because the
existing Schema V2 payload is kept **as one document**: the 770-line validation / recovery / backup
logic (`local-storage-repository.ts`, `practice-repository.ts`) runs unchanged on an in-memory view of
the documents loaded inside the transaction, and the transaction writes back exactly what changed.

## Consequences

- Removed: `storage-lock.ts` (Web Locks), `write-sequence.ts` (sequence + mirror + polling),
  `coordinated-sinks.ts`, the `motion-eye-coordination` database, the `motion-eye:write-seq` and
  `motion-eye:data-epoch` localStorage keys. Web Locks are no longer required for data consistency.
- New: `local-db.ts` (open, upgrade, migration, transaction helper with timeouts and typed failures),
  `local-db-repository.ts` (tickets, saves, clears, snapshots), BroadcastChannel change notifications.
- Repository reads are asynchronous: Home / Profile / History / Settings show "loading" until the
  snapshot arrives and "cannot read" when the database is unavailable — never "no records".
- Data epochs become per-scope random tokens in the same transaction as the data; a clear replaces the
  token and deletes the scope in one transaction; a ticket is read in a transaction at run start.
- Settings and practice setup stay in `localStorage` (single-key preferences, written synchronously).
- Clear All spans two storage systems and is reported per scope (no cross-system atomicity claimed).

## Failure modes (Option B)

| Failure                                                   | Behaviour                                                                                                                                      |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| IndexedDB missing / `open()` throws                       | `unsupported` / `open-failed`: game playable, result "could not be saved", Profile "cannot read"                                               |
| Open blocked (older connection in another tab)            | waits up to the open timeout, then `open-blocked`; connections close on `versionchange`                                                        |
| Read / write request error, quota exceeded                | transaction aborts → `read-failed` / `tx-failed` / `quota-exceeded`; nothing written                                                           |
| Transaction aborted (incl. request succeeded, then abort) | `tx-aborted`; nothing written; success only on `complete`                                                                                      |
| Transaction exceeds its timeout                           | `abort()` is called → `timeout` (nothing written); if abort is no longer possible the result is `uncertain` until `complete` / `abort` arrives |
| Tab closed during a transaction                           | browser discards the uncommitted transaction; the next save works normally                                                                     |
| Migration fails                                           | legacy localStorage data kept untouched; reads report `migration-failed`; retried on next open                                                 |

## Migration strategy

See `docs/INDEXEDDB_MIGRATION.md`: on first open, one readwrite transaction imports the legacy keys
**as raw strings** (so unknown versions, corruption and recovery notes are handled exactly as before)
together with a migration marker; after commit and read-back the legacy keys are removed. The marker
makes the import run at most once — a clear can never be undone by a re-import.

## Rollback limitations

Data written after migration exists only in IndexedDB. Rolling the code back to a localStorage version
would show the legacy state at migration time (or nothing, after cleanup) — runs played since are not
visible to old code. A tab still running the **old** code keeps writing `localStorage`; the new code
neither imports nor deletes those writes automatically (no merging of overlapping statistics); they are
removed by "clear data" like other legacy keys. Reload old tabs after deploying.

## Remaining risks

- IndexedDB disabled or evicted (private modes, storage pressure, user clearing site data): records
  unavailable / lost like any browser storage; reported, never faked.
- `uncertain` saves after a timeout that could no longer be aborted (rare; idempotent retry).
- Clear All is not atomic across IndexedDB and localStorage (per-scope results).
- `fake-indexeddb` is used for fault injection; it is not the browser. Real-engine evidence comes from
  the multi-tab E2E on Chromium, Firefox and WebKit.
