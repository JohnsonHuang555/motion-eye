# Local data specification (Phase 2C)

All player data lives in the browser's `localStorage` of this origin. There are no accounts and no
sync. All of it is **unverified client data** (see `docs/ANTI_CHEAT_SPEC.md`).

## 1. Keys owned by Motion Eye

| Key                                               | Schema            | Content                                                                                                                          | Scope (clear action) |
| ------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `motion-eye:records`                              | V2 (`version: 2`) | Classic records (≤ 200), `lifetimeStats`, `rulesetBests`, ledger (≤ 1000 ids), quarantine (≤ 50), `meta` (+ optional `recovery`) | classic              |
| `motion-eye:records:corrupted:<ts>:<id>`          | raw copy          | verified backup taken before a damaged payload is rewritten (legacy `…:<ts>` still recognised)                                   | classic              |
| `motion-eye:records:quarantine:<ts>:<id>`         | JSON array        | quarantine overflow backup (legacy `…:<ts>` still recognised)                                                                    | classic              |
| `motion-eye:practice:history`                     | `version: 1`      | practice summaries (≤ 100), aggregate numbers only                                                                               | practice             |
| `motion-eye:practice:history:corrupted:<ts>:<id>` | raw copy          | verified backup of a damaged practice history (legacy `…:<ts>` still recognised)                                                 | practice             |
| `motion-eye:practice:config`                      | `version: 1`      | last practice setup                                                                                                              | practice             |
| `motion-eye:tutorial`                             | `version: 1`      | tutorial completed / skipped + time                                                                                              | tutorial             |
| `motion-eye:settings`                             | `version: 1`      | settings (below)                                                                                                                 | settings             |
| `motion-eye:data-epoch`                           | `version: 1`      | coordination marker: clear counters per scope (`classic`, `practice`) — no player data (§8)                                      | kept by every clear  |
| `motion-eye:write-seq`                            | integer           | coordination marker: mirror of the cross-tab write sequence — no player data (§8)                                                | kept by every clear  |
| IndexedDB `motion-eye-coordination` › `seq`       | one integer       | authoritative write sequence number (§8); the only IndexedDB use — no player data                                                | not managed here     |
| cookie `motion-eye-locale`                        | —                 | interface language (existing Phase 2B policy)                                                                                    | not managed here     |

Backup keys (Review P2-03, `backup-key.ts`): `<prefix><timestamp>:<id>` with a random id
(`crypto.randomUUID`, injectable in tests); an existing key is never reused or overwritten — if no free
key can be produced the recovery is refused (`backup-failed`) and the original stays untouched. The
prefixes are unchanged, so legacy `<prefix><timestamp>` backups are still owned and cleared. This does
not address concurrent writes from several tabs (TD-01).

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

## 8. Cross-tab coordination (Phase 2D-1, TD-01)

**Problem.** Every mutation is read → validate / recover → modify → write on `localStorage`. Two tabs
doing it at the same time could both read 100 runs and both write 101: one run (and its lifetime stats)
lost. Reproduced in E2E C-0 (unlocked read-modify-write in two tabs loses runs).

**Lock.** Classic save (incl. recovery), practice save, every scoped clear, the settings merge and the
export snapshot run as one **synchronous** critical section inside the exclusive same-origin Web Lock
`motion-eye:storage` (`storage-lock.ts`). The whole read-validate-modify-write is inside — not only
`setItem`. The critical section never awaits, so it can never take a second lock: no nested locks, no
deadlock. A lock not granted within 5 s is aborted: `lock-timeout`, nothing written, never "saved".

**Freshness.** A lock gives exclusion but not freshness: a tab can still read its process's stale copy
of `localStorage` (E2E C-0b measures back-to-back saves under the bare lock; runs are lost — see `TEST_REPORT.md`). Inside the lock the tab waits
until its `motion-eye:write-seq` mirror has reached the authoritative number kept in IndexedDB
(`write-sequence.ts`, max 2 s, else the operation fails without writing); after writing it bumps both.
IndexedDB holds this one number only — no player data, no migration.

**Clear vs pending save (data epochs).** A run captures the epoch of its scope (`classic` / `practice`)
when it **starts**. A clear bumps the epoch first (inside the lock), then removes the keys. A save whose
captured epoch is older is refused (`cleared`): runs that were already going on — in any tab — when the
player confirmed a clear never write the cleared records or lifetime stats back. Runs started after the
clear save normally. Product rule: **a clear wins over every run that started before it.** Settings
reset vs a concurrent settings change: the change merges only its own fields into the latest stored
value, so a reset in another tab is not undone except for the field that was explicitly changed later.

**Async save lifecycle.** The final result is locked before feedback (unchanged). Saving is now
asynchronous: `pending` → `saved` / `duplicate` / `failed(reason)` / `skipped-debug`. The result
screen shows "saving…" and stays fully usable; a new personal best is shown as confirmed only after a
`saved` outcome. Restarting never cancels a pending save of the finished run; an old run's outcome
never updates the new run's screen. The same session can be counted at most once (session ledger).
Limit: if the tab is closed, reloaded or killed while a save is still pending (normally milliseconds),
the browser may stop it — completion before closing **cannot be guaranteed**.

**Reads.** `RecordRepository.snapshot()` reads, parses, validates and evaluates recovery once and
derives records, lifetime stats, ruleset bests and health from that one payload (Profile, History, Home
summary, export). Reads never write. Unknown newer schema versions stay protected.

**Cross-tab views.** Settings and the practice setup reload on the `storage` event and on the same-tab
`motion-eye:data-changed` event (one listener each, no write-back, no loop). A practice config key that
is missing in readable storage means the default — the in-memory copy is used only when storage cannot
be read. A settings change from another tab never alters a running game (stage size, speed or target).

**Degradation.** Without `navigator.locks` (insecure context such as a plain-http LAN address, or an
old browser) operations run uncoordinated: atomic within the tab, but two tabs are not coordinated
(residual TD-01 risk, `RELEASE_RISK_REGISTER.md` RR-02). Without IndexedDB the lock still serialises
writers but a stale view remains possible. The capability probe of the cross-browser smoke suite found
Web Locks and IndexedDB in Chromium, Firefox and WebKit (automated engines, not real devices).
