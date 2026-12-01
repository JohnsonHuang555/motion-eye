# Phase 2C Review Fixes

Review of PR #3 at `3a0238d` (branch `feat/phase-2c-offline-mvp`). Three P1, four P2 and one P3
issues. Scope: fixes only — no Phase 2D work, no new modes, no change to Classic rules, scoring, answer
times, the ruleset version (`gbs-0.1`) or Schema V2.

Every P1 was reproduced by tests that **failed on the review commit** and pass after the fix (evidence
below; the pre-fix runs used the review-commit sources for the files under test).

| ID    | Issue                           | Status                                    |
| ----- | ------------------------------- | ----------------------------------------- |
| P1-01 | Recovery metadata validation    | Fixed                                     |
| P1-02 | LifetimeStats consistency       | Fixed — TD-03 closed                      |
| P1-03 | Practice async lifecycle        | Fixed                                     |
| P2-01 | Practice memory config          | Fixed                                     |
| P2-02 | Export failure handling         | Fixed                                     |
| P2-03 | Backup key collision            | Fixed (TD-01 cross-tab race stays open)   |
| P2-04 | Cross-ruleset comparison        | Fixed                                     |
| P3-01 | Anti-cheat policy clarification | Fixed (specification only)                |
| —     | Practice countdown label        | Fixed (found during the regression check) |

---

## P1-01 — Recovery metadata runtime validation

- **Root cause.** `readV2()` cast `parsed.meta` to its TypeScript type
  (`parsed.meta as RecordSchemaV2['meta']`) and fed `meta.recovery.issues` straight into `new Set()`.
  Quarantine entries, ledger ids and `rulesetBests` (an array passed the object check) were also
  accepted by shape alone.
- **Impact.** `{"meta":{"recovery":{"issues":123}}}` made `health()`, `list()` and `save()` throw
  `TypeError: number 123 is not iterable`: the repository that should recover data crashed (Profile,
  Home, every save). An unvalidated note could also "acknowledge" (hide) a real inconsistency.
- **Reproduction.** `storage-review-fixes.test.ts` › P1-01 (meta null / [] / 123 / "invalid", negative
  or non-finite `updatedAt`, empty `appVersion`, unknown `migratedFrom`; recovery null / [] / issues
  123 / {} / "invalid" / unknown issue / unknown state / foreign backup key / negative time; invalid
  quarantine entries; ledger with empty, non-string, too long, duplicate or too many ids; > 200 records;
  rulesetBests as an array; backup failure with damaged meta).
- **Fix.** `validateMeta`, `validateRecoveryNote`, `validateQuarantinedEntry`, `isValidLedger`
  (exported, runtime-only). Each meta field is checked on its own and rebuilt if invalid; a valid note is
  kept, an invalid one dropped and reported (`meta` + new issue `recovery-note`, counted as "possibly
  incomplete" because what it said is lost). Only a validated note may acknowledge
  `stats-mismatch` / `stats-conflict`. Invalid quarantine entries are dropped (raw value in the backup);
  the ledger is rebuilt from the records plus every still-valid stored id (idempotency kept); records are
  de-duplicated and trimmed to 200; `rulesetBests` must be a plain object.
- **Decision.** No new framework; validators live next to the repository; Schema V2 unchanged (`meta.recovery` stays optional).
- **Recovery policy when only meta is damaged.** Records, lifetime stats, ruleset bests and the ledger
  are kept; meta is rebuilt; the recovery is recorded; the raw value is backed up (verified) first, and a
  failed backup writes nothing.
- **Regression tests.** 28 cases in `storage-review-fixes.test.ts` › P1-01; E2E R-6.
- **Remaining risk.** None known for parsing; unknown extra meta fields are ignored (not preserved).

## P1-02 — LifetimeStats / ruleset-best consistency

- **Root cause.** "Behind the records" was detected only by `totalGames` and `bestScore`; ruleset bests
  only by `games` / `bestScore`. Lifting only touched best values. Recovery notes were overwritten by a
  later recovery.
- **Impact.** Stats that were provably behind the surviving records (e.g. 500 correct answers when the
  records prove 800, combo 1 when records prove 3, a slower fastest time) were accepted as complete.
- **Reproduction.** P1-02 cases: totalCorrect / totalWrong / totalTimeout / totalAnswered /
  totalPlaytimeMs behind; same best score but level / combo behind; fastest behind (min direction);
  first / last dates; a ruleset best with valid games and score but lower level, combo and speed; several
  rulesets; duplicate session ids; > 200 games kept; impossible best combo; idempotency across reads,
  saves and a reload; note persistence; merge of two recoveries; backup failure; unknown schema.
- **Fix.** `reconcileLifetime(stored, proven, bests)`: the valid, de-duplicated records (before the
  retention trim) are a lower bound; two lower bounds are combined **per field** (max for counters and
  best values, min for fastest and `firstCompletedAt`, max for `lastCompletedAt`), never added;
  `totalAnswered` is set to `totalCorrect + totalWrong` (definition, not an inference); ruleset bests
  lift the career best values; the result is validated again. A best value the counters cannot hold is
  not forced in (`stats-conflict`). Ruleset bests are lifted on any behind field; a best whose session
  record disagrees is kept and reported. Notes merge earlier issues and survive later saves;
  `health()` reports `incomplete` for `ok` too, so the Profile keeps saying "may be incomplete" until
  Classic data is cleared; a repair that lost nothing says "repaired, no career stats lost".
- **Decision.** Per-field max of two self-consistent lower bounds keeps every invariant
  (`timeout ≤ wrong`, `maxCombo ≤ correct`, `first ≤ last`); deriving `totalAnswered` from its definition
  avoids the "max per field" trap the review warned about. Contradictions are reported and kept, not
  overwritten (non-destructive), without blocking new saves.
- **Regression tests.** 19 cases in › P1-02 plus the updated `storage-recovery.test.ts`; UI notice tests
  in `review-ui.test.tsx`; E2E R-6.
- **Remaining risk.** History that existed only in damaged stats cannot be restored (shown as
  incomplete); a corrupted value that is _higher_ than the truth but self-consistent cannot be detected
  locally (local data is unverified by definition).

**Pre-fix evidence (P1-01 + P1-02 + P2-03, 52 tests):** 45 failed on `3a0238d`, 7 passed (those already
correct before). Example: `TypeError: number 123 is not iterable`; `expected { state: 'ok', lastRecovery: null } to match { state: 'partial', … }` for a lagging `totalCorrect`.

## P1-03 — Practice pause / resume async lifecycle

- **Root cause.** Callbacks checked only `session.disposed || this.session !== session`. Practice pause /
  resume reuses the session, so a late callback of a voided round looked valid. `session.setPlayback(null)`
  ran before any check; prepare / playback errors called `interrupt('renderer-error')` unconditionally.
- **Impact.** A late prepare rejection or playback error of a voided round **interrupted the resumed
  practice**; a late playback outcome cleared the new playback reference (a later pause could not cancel
  it); late completion data leaked into the motion diagnostics; a remount's old renderer could act on
  the new round. In the renderer, a prepare resuming after a pause measured whatever text was there.
- **Reproduction.** `practice-async-lifecycle.test.ts` (fake renderer with deferred prepare / playback,
  manual clock) — 21 cases covering pause in every phase, stale prepare resolve / reject, stale playback
  completion / error, playback ownership, stale deadline / feedback, rapid pause / resume, finish,
  restart, route change, remount, current-attempt errors, fixed round count, paused time, Classic
  isolation; plus 2 renderer cases in `target-font.test.ts`.
- **Fix.** Round attempts `{ session, generation, questionId, renderer }`. The generation is bumped by
  start, pause, resume, finish, interrupt, dispose, presentation and every new round. Countdown, notice,
  fixation, prepare resolve / reject, playback completion / cancel / error, deadline and feedback check
  attempt + phase **before any side effect**. `GameSession.clearPlaybackIfCurrent(p)` (ownership).
  `rendererReplaced()` voids a round that lost its renderer (practice pause, Classic `renderer-error`).
  DOM renderer `prepareToken`: a stale prepare rejects after its await without touching the DOM, font
  state or measurement.
- **Decision.** A generation counter in the controller (no state framework); the renderer change is
  minimal (one token). Practice rules unchanged (voided round, new countdown and question, no
  rollback, effective time excludes pauses).
- **Pre-fix evidence.** 8 of 31 failed on `3a0238d` (cases 1, 3, 8, 9, 10, 18 and both renderer cases);
  the others were already protected by the session check and stay as regression coverage.
- **Remaining risk.** Real-device timing (TD-06 / TD-10) not run.

## P2-01 — Practice memory config after clearing

- **Root cause.** Module-level `memoryConfig` was never reset by data management.
- **Fix.** `resetPracticeConfigMemory()` is the repository's reset API (old name kept as a deprecated
  alias); `clearLocalData` calls it for the practice scope unless the stored config could not be removed;
  with storage unavailable the memory copy (the only copy) is reset and the failure is still reported.
  Settings, Profile, Records summary and Tutorial caches were checked: keyed by raw stored strings or
  reloaded on `motion-eye:data-changed`; nothing else to change. The practice scope stays one unit
  (history, backups, setup); copy renamed to "Practice data".
- **Tests.** `local-data-review.test.ts` › P2-01 (8; 4 failed before); E2E R-2 (client-side navigation).

## P2-02 — Export failure handling

- **Root cause.** `buildExport()` turned every read error into `null` / `[]`; Settings always showed
  "Downloaded …".
- **Fix.** `ExportOutcome` (`success` + `empty`, `partial` + issues, `failed` + issues) built through the
  validating repositories; issues per block and kind; partial exports need an explicit confirmation and
  are marked in the file (`completeness`, `issues`); failed exports create no file and show an error;
  download start failures are reported; wording says "download started", never "backup complete". The
  export is defined as a local game data export (`scope: game-data-export`), file
  `motion-eye-export-YYYY-MM-DD.json`. Export and clear stay separate actions (the clear dialog never
  closes or clears on export).
- **Tests.** `local-data-review.test.ts` › P2-02 (10), `review-ui.test.tsx` export cases (7), E2E R-3 /
  R-4, existing export test updated by intent (outcome wrapper, file name).

## P2-03 — Backup key collisions

- **Fix.** `backup-key.ts`: `<prefix><ts>:<id>` (random id, injectable), existing keys never reused; no
  free key → `backup-failed`, nothing overwritten. Shared by Classic corrupted / quarantine backups and
  practice history backups. Legacy keys stay recognised; prefixes unchanged (owned-keys registry intact).
- **Tests.** 5 in `storage-review-fixes.test.ts`, 2 in `local-data-review.test.ts`.
- **Not claimed.** Cross-tab concurrent writes remain TD-01 (Phase 2D).

## P2-04 — Cross-ruleset score comparison

- **Fix.** Choosing "Highest score" starts with the current ruleset when it has records; "All versions"
  with score or accuracy sort shows the notice「不同遊戲規則版本的難度與計分條件可能不同，分數僅供歷史紀錄參考。」
  (en: "Scores from different ruleset versions … historical reference only."). Rows keep their
  ruleset tag; no score recalculated, no record removed, lifetime stats untouched. The all-time best is
  labelled "historical reference only". Default sort stays newest first.
- **Tests.** `review-ui.test.tsx` (6), E2E R-5, `phase-2c.spec.ts` 2C-12/13 updated by intent.

## P3-01 — Anti-cheat specification

Daily Challenge and Ranked product rules are now **Proposed / Candidate / TBD** (§3.5 lists every open
question); confirmed principles are listed separately; residual-risk cells no longer claim "none"
(server authority reduces, but cannot guarantee, implementation safety). No feature implemented.

## Regression found during verification — practice countdown

The 3·2·1 countdown of a practice session said "Number Rush · Classic · Lv.1". It now says
"Practice" without a level (`countdown-mode.test.tsx`).

## Screenshot evidence

`docs/screenshots/phase-2c-review/` (production build, isolated contexts, test-harness storage
failures; **not approved baselines**, TD-05):

- Desktop: practice paused, practice resumed, profile partial recovery, profile unrecoverable, export
  failed, partial export confirmation, history cross-ruleset warning, clear practice confirmation.
- Mobile: practice pause, practice result, profile recovery notice, export failed (inside the clear
  dialog), clear data confirmation.

## Known limitations

- Export does not include backups, the ledger, tutorial progress or raw payloads; no import.
- Local data remains unverified; a self-consistent but inflated local value cannot be detected.
- TD-01 (cross-tab race), TD-05, TD-06, TD-08, TD-09, TD-10 remain open.
