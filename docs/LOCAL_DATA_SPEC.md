# Local data specification (Phase 2C)

All player data lives in the browser's `localStorage` of this origin. There are no accounts and no
sync. All of it is **unverified client data** (see `docs/ANTI_CHEAT_SPEC.md`).

## 1. Keys owned by Motion Eye

| Key                                          | Schema            | Content                                                                                                                          | Scope (clear action) |
| -------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `motion-eye:records`                         | V2 (`version: 2`) | Classic records (≤ 200), `lifetimeStats`, `rulesetBests`, ledger (≤ 1000 ids), quarantine (≤ 50), `meta` (+ optional `recovery`) | classic              |
| `motion-eye:records:corrupted:<ts>`          | raw copy          | verified backup taken before a damaged payload is rewritten                                                                      | classic              |
| `motion-eye:records:quarantine:<ts>`         | JSON array        | quarantine overflow backup                                                                                                       | classic              |
| `motion-eye:practice:history`                | `version: 1`      | practice summaries (≤ 100), aggregate numbers only                                                                               | practice             |
| `motion-eye:practice:history:corrupted:<ts>` | raw copy          | verified backup of a damaged practice history                                                                                    | practice             |
| `motion-eye:practice:config`                 | `version: 1`      | last practice setup                                                                                                              | practice             |
| `motion-eye:tutorial`                        | `version: 1`      | tutorial completed / skipped + time                                                                                              | tutorial             |
| `motion-eye:settings`                        | `version: 1`      | settings (below)                                                                                                                 | settings             |
| cookie `motion-eye-locale`                   | —                 | interface language (existing Phase 2B policy)                                                                                    | not managed here     |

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

## 5. Export format (`motion-eye-backup-YYYY-MM-DD.json`)

```json
{
  "exportSchemaVersion": 1,
  "kind": "motion-eye-local-data",
  "verification": "local-unverified",
  "notice": "Local, unverified data …",
  "exportedAt": "2026-12-01T03:00:00.000Z",
  "appVersion": "0.2.0",
  "classic": { "schemaVersion": 2, "records": [], "lifetimeStats": {}, "rulesetBests": {} },
  "practice": { "history": [] },
  "settings": { "version": 1, "soundEnabled": false }
}
```

Player-initiated download only. Not included: cookies, backups / quarantine, debug data, device
fingerprints, other keys. **No import** in Phase 2C (conflict, validation and migration policies are not
designed yet). A future import could only restore local, unverified data — never verified or
leaderboard results.

## 6. Clear data policy

| Action                    | Removes                                                   | Keeps                                            |
| ------------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| Clear Classic records     | `motion-eye:records` + its corrupted / quarantine backups | practice, tutorial, settings                     |
| Clear practice history    | practice history (+ backups) and last practice config     | Classic, tutorial, settings                      |
| Reset tutorial progress   | `motion-eye:tutorial`                                     | everything else                                  |
| Reset settings            | `motion-eye:settings`                                     | all records, practice, tutorial; language cookie |
| Clear all Motion Eye data | every owned key above, backups included                   | other apps' keys; language cookie                |

Every action has a confirmation dialog that lists exactly what is removed, states that it cannot be
undone (data actions) and offers "Export a backup first". Each removal is verified (read back); failures
are reported. A same-tab `motion-eye:data-changed` event (plus the cross-tab `storage` event) refreshes
Home, Profile, History and Settings immediately. Data management lives on `/settings`, a separate page:
no Classic session is running there.

## 7. Recovery policy (TD-03, `local-storage-repository.ts`)

States reported by `health()`:

1. **ok** — complete valid data (`lastRecovery` if it was recovered earlier);
2. **partial** — some blocks damaged; valid, consistent blocks kept (`issues`, `incomplete`);
3. **unrecoverable** — unreadable JSON / structure;
4. **unsupported** — newer schema version (read-only).

Rules: each block (records, lifetimeStats, each ruleset best, ledger, quarantine, meta) is validated on
its own. A broken record goes to quarantine; it never resets statistics. Damaged lifetime stats become
the larger of the stored totals and the totals of the surviving records (a lower bound), with best values
lifted by `max` only; a missing / damaged ruleset best is rebuilt from that ruleset's surviving records;
lifetime and bests that disagree are both kept and flagged (`stats-mismatch`) — two possibly overlapping
histories are never added. Ledger / quarantine / meta are rebuilt. Original ruleset versions are kept.
No lost run is invented and no session is counted twice. Before any recovered payload is written the
raw value is copied to `motion-eye:records:corrupted:<ts>` and read back; if that fails nothing is
written (`backup-failed`). The written payload records `meta.recovery = { at, state, issues, backupKey }`
(an optional field — Schema V2 stays compatible). Profile shows a player-facing notice without low-level
details.
