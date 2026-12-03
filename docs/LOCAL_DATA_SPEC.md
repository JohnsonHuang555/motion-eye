# Local data specification (Phase 2C; storage architecture updated by ADR-001)

All player data lives in the browser of this origin: **game records** (Classic records, practice
history, their backups, data epochs) in the IndexedDB database `motion-eye-local` — the single
authoritative store since the Phase 2D-1 review ([ADR-001](adr/ADR-001-local-storage-architecture.md));
**preferences** (settings, practice setup, tutorial progress) in `localStorage`. There are no accounts
and no sync. All of it is **unverified client data** (see `docs/ANTI_CHEAT_SPEC.md`).

## 1. Keys owned by Motion Eye

Game documents (IndexedDB `motion-eye-local` v1, object store `documents`, key = document name,
value = the same JSON string format as before):

| Document                                          | Schema            | Content                                                                                                                          | Scope (clear action) |
| ------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `motion-eye:records`                              | V2 (`version: 2`) | Classic records (≤ 200), `lifetimeStats`, `rulesetBests`, ledger (≤ 1000 ids), quarantine (≤ 50), `meta` (+ optional `recovery`) | classic              |
| `motion-eye:records:corrupted:<ts>:<id>`          | raw copy          | verified backup taken before a damaged payload is rewritten (legacy `…:<ts>` still recognised)                                   | classic              |
| `motion-eye:records:quarantine:<ts>:<id>`         | JSON array        | quarantine overflow backup (legacy `…:<ts>` still recognised)                                                                    | classic              |
| `motion-eye:practice:history`                     | `version: 1`      | practice summaries (≤ 100), aggregate numbers only                                                                               | practice             |
| `motion-eye:practice:history:corrupted:<ts>:<id>` | raw copy          | verified backup of a damaged practice history (legacy `…:<ts>` still recognised)                                                 | practice             |
| `motion-eye:data-epoch`                           | `version: 2`      | per-scope tokens (`classic`, `practice`) replaced by every clear — no player data (§8)                                           | replaced by a clear  |
| `motion-eye:migration`                            | `version: 1`      | one-time migration marker (`docs/INDEXEDDB_MIGRATION.md`) — no player data                                                       | kept                 |

Preferences (`localStorage`):

| Key                          | Schema       | Content                              | Scope (clear action) |
| ---------------------------- | ------------ | ------------------------------------ | -------------------- |
| `motion-eye:practice:config` | `version: 1` | last practice setup                  | practice             |
| `motion-eye:tutorial`        | `version: 1` | tutorial completed / skipped + time  | tutorial             |
| `motion-eye:settings`        | `version: 1` | settings (below)                     | settings             |
| cookie `motion-eye-locale`   | —            | interface language (Phase 2B policy) | not managed here     |

Legacy `localStorage` copies of the game documents (and the obsolete `motion-eye:write-seq` key) are
imported once and then removed (`docs/INDEXEDDB_MIGRATION.md`); a copy that could not be removed is
never imported again and is removed by the matching clear action. The obsolete IndexedDB database
`motion-eye-coordination` is deleted after the migration.

Backup keys (Review P2-03, `backup-key.ts`): `<prefix><timestamp>:<id>` with a random id
(`crypto.randomUUID`, injectable in tests); an existing key is never reused or overwritten — if no free
key can be produced the recovery is refused (`backup-failed`) and the original stays untouched. The
prefixes are unchanged, so legacy `<prefix><timestamp>` backups are still owned and cleared. This does
not by itself address concurrent writes from several tabs — see §8 (one transaction per mutation).

The registry lives in `src/features/data/local-data.ts` (`OWNED_KEYS`). Only exact keys and the listed
backup prefixes are ever touched; `localStorage.clear()` is never used; keys of other apps on the same
origin (even `motion-eyeball`) are never read, exported or removed.

## 2. Settings schema (`motion-eye:settings`, v1)

| Field           | Type                 | Default  | Effect                                                                                                                                             |
| --------------- | -------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `soundEnabled`  | boolean              | `false`  | Web Audio effects (countdown digits, answer results, level-up, game over / new best); never during motion                                          |
| `masterVolume`  | 0–1                  | 0.6      | effect volume                                                                                                                                      |
| `hapticEnabled` | boolean              | `false`  | Vibration API on answer results / end of run, where supported                                                                                      |
| `reducedMotion` | `system` · `reduced` | `system` | `system` follows `prefers-reduced-motion` (always respected); `reduced` forces UI-only reduction. Never changes target speed (Classic or Practice) |
| `highContrast`  | boolean              | `false`  | UI tokens only; the stage and target keep the standard look                                                                                        |
| `qaDiagnostics` | boolean (optional)   | `false`  | Phase 2D-1 local QA diagnostics: per-round timing kept in the tab's memory for a CSV export (`HUMAN_PLAYTEST_GUIDE.md` §6); missing = off          |

Field-by-field validation; a wrong `version` → defaults. Storage failures never break the site (values
stay in memory). Applied before first paint by a tiny inline script (`html[data-motion]`,
`html[data-contrast]`). Audio contexts are created only inside a user gesture.

## 3. Profile statistics sources

| Shown                                                          | Source                          | Note                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Current-ruleset best                                           | `rulesetBests[RULESET_VERSION]` | "No record yet" when absent; never borrows an older ruleset; 0 is a valid best                                                     |
| Other rulesets' bests                                          | other `rulesetBests` entries    | shown separately (not comparable)                                                                                                  |
| All-time best, highest level, longest combo, fastest base time | `lifetimeStats`                 | across rulesets                                                                                                                    |
| Career totals, accuracy, play time, first / last completed     | `lifetimeStats`                 | accuracy = totalCorrect / totalAnswered; never derived from the ≤ 200 recent records, so totals never drop when records are pruned |
| Last run, history, charts                                      | `records` (≤ 200)               | charts only from stored records; one ruleset per score line by default; no back-filled or estimated data                           |
| Milestones                                                     | `lifetimeStats`                 | achieved / not yet only; no dates (never stored)                                                                                   |
| Practice history                                               | `motion-eye:practice:history`   | separate tab; never mixed or co-sorted with Classic                                                                                |

## 4. History retention

- Classic: the newest 200 full records; older records are pruned from the list but stay counted in
  `lifetimeStats` and `rulesetBests`. Stored records have **no answer log**, so past runs show only their
  summary (no per-question chart, answers or timings).
- Practice: newest 100 summaries.

## 5. Local game data export (`motion-eye-export-YYYY-MM-DD.json`) — Review P2-02

**What it is:** a _local game data export_ — the validated Classic records, lifetime stats and ruleset
bests, the practice history and the settings. **What it is not:** a system backup that can restore
everything. Not included: corrupted / quarantine backups, the full session ledger, raw storage
payloads, tutorial progress, cookies, debug data, other keys. There is **no import**.

`buildExport()` reads through the same validating repositories the game uses (reads never write) and
returns an outcome:

| Outcome   | When                                                         | UI                                                                                      |
| --------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `success` | every block read and valid (`empty: true` = no game records) | download starts; "file created, download started"; empty → "no game records yet"        |
| `partial` | some blocks could not be read / were recovered               | warning lists the blocks; the player must choose "Export partial data anyway" or cancel |
| `failed`  | storage unavailable, or no block could be read               | error, **no file**, never a success message, data untouched                             |

Issues (`block` × `kind`): blocks `storage · classic · practice · settings`; kinds `unavailable ·
read-error · parse-error · invalid · unsupported-schema · partial-recovery`. A missing key is empty
data; an unreadable key is an issue and its block is `null` in the file — never `[]`. A failure to
_start_ the download is reported as failed. Starting a download does not prove that a file was saved, so
the UI says "download started" and never "backup complete".

```json
{
  "exportSchemaVersion": 1,
  "kind": "motion-eye-local-data",
  "verification": "local-unverified",
  "scope": "game-data-export",
  "completeness": "complete",
  "issues": [],
  "notice": "Local, unverified game data … not a complete system backup …",
  "exportedAt": "2026-12-01T03:00:00.000Z",
  "appVersion": "0.2.0",
  "classic": { "schemaVersion": 2, "records": [], "lifetimeStats": {}, "rulesetBests": {} },
  "practice": { "history": [] },
  "settings": { "version": 1, "soundEnabled": false }
}
```

Export and clear are two separate player actions: exporting from a clear dialog never closes the dialog
and never deletes anything. A future import could only restore local, unverified data — never verified
or leaderboard results.

### 5.1 Historical data completeness (Phase 2D-1)

Two independent statements are exported:

- `completeness` (`complete` / `partial`) — whether everything **currently stored** could be read and
  exported;
- `historicalDataStatus` (`complete` / `possibly-incomplete` / `unknown`) — whether the career
  statistics were **ever** damaged and only partly recovered. A kept recovery note (health `ok` with
  `incomplete`) or a recovery happening now gives `possibly-incomplete`; unreadable data gives
  `unknown`. A later game never resets it.

`recovery` carries a summary of the kept note (`at`, `state`, `issues`) — never backup contents or raw
data. The Settings export message explains the second status separately ("this export contains
everything currently stored but cannot restore lost history"). The export is read from one snapshot
under the storage lock (§8); if another tab holds the lock past the timeout the export fails with
`busy` (no file).

## 6. Clear data policy

| Action                    | Removes                                                                                        | Keeps                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Clear Classic records     | `motion-eye:records` + its corrupted / quarantine backups                                      | practice, tutorial, settings                     |
| Clear practice data       | practice history (+ backups) and last practice config, including the in-memory config fallback | Classic, tutorial, settings                      |
| Reset tutorial progress   | `motion-eye:tutorial`                                                                          | everything else                                  |
| Reset settings            | `motion-eye:settings`                                                                          | all records, practice, tutorial; language cookie |
| Clear all Motion Eye data | every owned key above, backups included                                                        | other apps' keys; language cookie                |

Game documents are removed in one IndexedDB transaction that also replaces the scope's epoch token
(§8); preferences are removed from localStorage; Clear All reports each scope separately.

Every action has a confirmation dialog that lists exactly what is removed, states that it cannot be
undone (data actions) and offers "Export game data first". The practice scope is one unit (history,
its backups and the setup); there is no history-only action. Clearing it also forgets the in-memory
PracticeConfig fallback of every repository instance (`resetPracticeConfigMemory`, Review P2-01) unless
the stored config could not be removed. Other module caches are keyed by the raw stored strings
(Profile, Records summary) or reload on `motion-eye:data-changed` (Settings), so they follow a clear
without a page reload. Each removal is verified (read back); failures
are reported. A same-tab `motion-eye:data-changed` event (plus the cross-tab `storage` event) refreshes
Home, Profile, History and Settings immediately. Data management lives on `/settings`, a separate page:
no Classic session is running there.

## 7. Recovery policy (TD-03, `local-storage-repository.ts`; Review P1-01 / P1-02)

States reported by `health()`:

1. **ok** — complete valid data; `lastRecovery` and `incomplete` if it was recovered earlier;
2. **partial** — some blocks damaged; valid, consistent blocks kept (`issues`, `incomplete`);
3. **unrecoverable** — unreadable JSON / structure;
4. **unsupported** — newer schema version (read-only).

### 7.1 Runtime validation (P1-01)

No persisted value is trusted by type assertion. Each block is validated on its own:

| Block           | Rule                                                                                                                | Invalid →                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `meta`          | plain object; `appVersion` 1–64 chars; `updatedAt` finite epoch ≥ 0; `migratedFrom` absent or `1`                   | field rebuilt, issue `meta`                      |
| `meta.recovery` | optional; plain object; `at` epoch; `state` ∈ partial/unrecoverable; `issues` unique known issues; valid backup key | dropped, issues `meta` + `recovery-note`         |
| `records`       | array; each record validated; duplicates by session id removed; > 200 trimmed                                       | invalid → quarantine                             |
| `rulesetBests`  | plain object (not an array); each entry validated, key = its ruleset                                                | entry dropped / rebuilt, issue `rulesetBests`    |
| `lifetimeStats` | validated incl. invariants                                                                                          | rebuilt lower bound, issue `lifetimeStats`       |
| ledger          | array of ≤ 1000 unique session ids (1–128 chars)                                                                    | rebuilt from records + valid ids, issue `ledger` |
| `quarantine`    | array of `{ reason ≤ 2000 chars, at epoch, value }`                                                                 | invalid entries dropped, issue `quarantine`      |

Only a **validated** note may acknowledge (suppress re-reporting of) `stats-mismatch` / `stats-conflict`.
An unvalidated note acknowledges nothing; because what it said is lost, `recovery-note` counts as
"possibly incomplete".

### 7.2 Cross-block consistency (P1-02)

The valid, de-duplicated records (before the retention trim) are a **provable lower bound**:

- per ruleset: `games`, `bestScore` (+ its session / time), `highestPassedLevel`, `maxCombo` (max) and
  `fastestSuccessfulBaseDurationMs` (min). A best behind on any field is lifted field by field;
- career: `totalGames`, `totalCorrect`, `totalWrong`, `totalTimeout`, `totalPlaytimeMs` (max per counter),
  `bestScore`, `highestPassedLevel`, `maxCombo` (max), fastest (min), `firstCompletedAt` (min),
  `lastCompletedAt` (max); ruleset bests lift the career best values too.

Two lower bounds are combined per field — never added. `totalAnswered` is not taken from either side but
set to `totalCorrect + totalWrong`. With two self-consistent inputs this keeps every invariant
(`timeout ≤ wrong`, `maxCombo ≤ correct`, `first ≤ last`, fastest only with a success); the result is
validated again. A best value that the career counters cannot hold (e.g. a ruleset combo larger than all
known correct answers) is **not forced in**: the stored value is kept and `stats-conflict` is reported.
A best naming a surviving session whose record disagrees with it is kept as stored and reported
(`stats-conflict`). Lifetime vs. the sum of ruleset game counts that disagree are both kept
(`stats-mismatch`).

Recovery classes: (1) complete and consistent → `ok`; (2) valid blocks kept as they are; (3) values the
records prove → lifted lower bounds, flagged `incomplete`; (4) history beyond the records that cannot be
confirmed → kept as stored, flagged; (5) unreadable → `unrecoverable`, original backed up first. Nothing
is invented: no lost run, no answer count, no record made from a ruleset-best summary.

### 7.3 Writing a recovery and keeping the notice

Before any recovered payload is written the raw value is copied to a new
`motion-eye:records:corrupted:<ts>:<id>` key and read back; if that fails nothing is written
(`backup-failed`). Unknown newer schema versions are never written. The payload records
`meta.recovery = { at, state, issues, backupKey }` (optional field — Schema V2 stays compatible). The
issues of an earlier note are **merged** into a later one and the note is carried by every later save,
so "career statistics may be incomplete" is not cleared by the next game; it disappears only when the
player clears Classic data. Profile shows "may be incomplete" for incomplete notes and "repaired, no
career stats lost" otherwise — never low-level details. Recovery is idempotent: reads never write, a
second read finds nothing new, a reload sees the same state.

## 8. Cross-tab consistency (Phase 2D-1 review, ADR-001 — replaces the Phase 2D-1 lock design)

**Problem.** Every mutation is read → validate / recover → modify → write. Two tabs doing it at the
same time could both read 100 runs and both write 101 (TD-01). The Phase 2D-1 design (Web Lock +
IndexedDB write sequence + localStorage mirror + localStorage epochs) could not make the data and its
coordination metadata commit together (review P1-01…P1-03, reproduced in
`docs/PHASE_2D1_REVIEW_FIXES.md`). It was replaced.

**One transaction per mutation.** Every save (Classic incl. recovery and backups, practice) and every
clear is ONE IndexedDB readwrite transaction (`local-db.ts` / `local-db-repository.ts`): all documents
are read, the unchanged Schema V2 repository runs on that in-memory view, the changed documents are
written in the same transaction. **Success is reported only on the transaction's `complete` event**; an
abort, a failed request, quota or a timeout means nothing was written. IndexedDB serialises overlapping
readwrite transactions across tabs and each sees the last committed state — no lock, sequence, mirror
or polling.

**Clear vs pending save (data epochs).** The epoch document holds a random token per scope. A run reads
its scope's token in a transaction when it **starts** (its save ticket, bound to its session id). A
clear replaces the token AND deletes the scope's documents in one transaction. A save writes only if
the token still equals its ticket (`cleared` otherwise). Missing document = `initial`; invalid document
= no tickets, saves refused (`corrupted`) until a clear rewrites it. A ticket is never refreshed on
retry. Product rule (unchanged): **a clear wins over every run that started before it.**

**Clear All** spans IndexedDB (game documents) and localStorage (preferences). The database part runs
first in one transaction; preferences are removed only for scopes whose database part succeeded; each
scope is reported `cleared` / `failed` and the UI shows a partial clear. There is no cross-storage
atomicity.

**Async save lifecycle.** `pending` → `saved` / `duplicate` / `failed(reason)` / `skipped-debug`. The
result is locked before feedback and shown at once; a new personal best is confirmed only after
`saved`. Reasons: `unavailable`, `quota-exceeded`, `write-failed`, `timeout` (aborted, nothing written),
`uncertain` (could not be aborted; may have committed — a retry is a duplicate), `cleared`,
`invalid-ticket`, plus the repository reasons. Bounds: open 5 s, transaction 5 s (+1 s grace for
`uncertain`). Restarting never cancels a pending save; closing the tab may (cannot be guaranteed).

**Reads.** One readonly transaction per refresh (`local-data-store.ts`): `loading` / `ready` /
`unavailable`. Pages never show "no records" while loading or when the database cannot be read.
`snapshot()` still derives everything from one payload. Export: Classic + practice from one readonly
transaction, settings from localStorage (not one cross-storage atomic snapshot); database unreadable ⇒
export fails.

**Notifications.** After a commit: same-tab `motion-eye:data-changed` event + `BroadcastChannel`
`motion-eye:data` (scopes only, no data). Receivers re-read; the newest read wins (generation counter).
Fallback: `storage` events, focus and visibilitychange. No write-back, no loop.

**Preferences.** Settings merge the changed fields into the stored value synchronously (a stale tab
never overwrites another field). The practice setup coalesces writes (300 ms), flushes on start / page
hide / unmount, and drops a pending write when a clear or another tab changes the setup.

**Degradation.** IndexedDB unavailable / blocked: the game is playable, the result says it could not be
saved, Profile / History say records cannot be read; nothing is written to localStorage instead. Web
Locks are no longer required. Evidence: unit fault injection (fake-indexeddb) and real-engine multi-tab
tests (Chromium locally; Chromium, Firefox, WebKit in CI) — `docs/TEST_REPORT.md`.
