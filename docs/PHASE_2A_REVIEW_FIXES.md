# Phase 2A — Review Fixes

PR #1 (`feat/phase-2a-game-foundation`). Base before the fixes: `5fa21bb` (CI green).
These fixes change no game rule; difficulty, scoring and answer rules are unchanged, so the ruleset stays
**`gbs-0.1`** (only the storage schema moved to version 2).

| ID    | Issue                                                | Status                           |
| ----- | ---------------------------------------------------- | -------------------------------- |
| P1-01 | Lifetime best lost when old records are pruned       | Fixed                            |
| P1-02 | Records of other ruleset versions treated as invalid | Fixed                            |
| P1-03 | Stage resize baseline lost at session start          | Fixed (reproduced first)         |
| P2-01 | Frame diagnostics edge cases                         | Fixed / verified                 |
| P2-02 | Font may switch mid-flight after the 2 s cap         | Fixed                            |
| P2-03 | Weak record validation, best-effort backups          | Fixed                            |
| P2-04 | Docker never executed; ESLint peer override          | Verified in CI; override removed |

---

## P1-01 — Lifetime statistics survive record pruning

- **Problem.** The repository kept the newest 200 records and computed the best score from them.
  Once the best run was pruned, the shown best score dropped.
- **Root cause.** Career values were derived from a bounded list instead of being stored.
- **Fix.**
  - Schema V2 keeps one payload, written with a single `setItem`. It holds:
    - `records` (≤ 200)
    - `lifetimeStats`: totals, plus best score, level, combo and fastest time
    - `rulesetBests`
    - `recentSessionIds`: the idempotency ledger
    - `quarantine`
  - Statistics are updated incrementally on every save and are never recomputed from `records`.
  - Duplicates are detected through the recent records **and** the ledger of the last 1000 session ids.
- **Files.**
  - `domain/records.ts`: validation and aggregation
  - `domain/types.ts`
  - `infrastructure/storage/local-storage-repository.ts`
- **Tests** (`local-storage-repository.test.ts`, `records.test.ts`):
  - 206 runs with the best run first: best score, combo, level and fastest time do not drop, and
    `totalGames` = 206 (not capped).
  - Totals include time-outs.
  - Duplicate save; duplicate of a pruned session (ledger).
  - Ledger-window boundary.
  - Debug isolation; interrupted and debug runs never reach the statistics (controller test).
- **Trade-off.**
  - The ledger is bounded to 1000 ids (≈ 35 KB).
  - A re-submission of a session older than 1000 saved runs would be accepted again.
  - This is acceptable because real duplicates come from the same in-memory session within seconds, and
    the controller commits at most once per session.
  - The alternative, keeping every id forever, grows without limit.

## P1-02 — Ruleset compatibility

- **Problem.** `isGameRecord` required `rulesetVersion === RULESET_VERSION`. After a balance update,
  every older record would be dropped and then overwritten by the next save.
- **Root cause.** Structural validation was coupled to the current rules.
- **Fix.**
  - The three versions are kept apart:
    - **schema** — the payload's `version`
    - **ruleset** — `rulesetVersion` on each record and in `rulesetBests`
    - **app** — `meta.appVersion`, from `package.json` via `src/config/app.ts`
  - `GameRecord.rulesetVersion` is now an open string, checked only for a well-formed id.
  - `rulesetBests` keeps a best per ruleset.
  - The home page shows `personalBest(RULESET_VERSION)`, or **"尚無紀錄"** when the current ruleset has
    no record. It never shows another ruleset's best.
  - Lifetime totals span all rulesets.
  - Unreadable ids are quarantined, not deleted.
  - An unknown schema version stays read-only.
- **Tests:**
  - Old, new and future rulesets coexist and survive saves.
  - Bests can be queried independently.
  - The current ruleset returns empty when it has no records.
  - Lifetime count is not reset.
  - Bad ruleset ids are quarantined.
  - An unknown schema version is not overwritten.
  - E2E: an older-ruleset V1 record is kept and migrated; the home page shows "尚無紀錄", then 100 after
    a run.
- **Limitation.** Old scores are not recalculated under new rules (by design).

## P1-03 — Stage observation lifecycle

- **Problem.** `start()` set `this.stage = null`. If the stage had already reported its size and no
  further ResizeObserver callback came, the first real resize became the new baseline instead of
  aborting the run.
- **Root causes** (each confirmed with a failing test before the fix):
  1. `start()` discarded the known observation.
  2. Each observation was compared with the previous one, so several small resizes could add up to an
     effective change without being detected (e.g. 400 → 390 → 380 → 370).
  3. The stage's first report could arrive before the controller existed. React runs the child's effect
     before the parent's, and `commands.reportStage` dropped it.
- **Fix.**
  - The controller holds a _latest observation_ and a _session baseline_.
  - `start()` takes the baseline from the latest observation. If no stage has reported yet, the first
    observation becomes the baseline.
  - Every observation is compared with the baseline.
  - Mount identity: `commands.attachStage()` returns a handle.
    - Superseded or unmounted stages are ignored, and their size is cleared.
    - An observation made before the controller exists is handed over when the controller is created.
  - Completed runs are still presented, never downgraded to "interrupted".
  - Tolerances were **not** relaxed. They stay at max(24 px, 3 %), and only orientation or width count.
- **Files:**
  - `application/game-controller.ts`
  - `hooks/use-game-session.ts`
  - `components/game-stage.tsx`
- **Tests.**
  - Controller:
    - stage before session, and session before observation
    - first effective resize
    - cumulative small resizes
    - jitter and height-only changes
    - orientation change
    - retry after GAME_OVER and after an interruption
    - detached stage
    - resize after the final answer: result kept and saved
    - dispose / route change
    - interrupted and debug runs leave statistics untouched
  - Hook (React Testing Library, with and without Strict Mode):
    - stage mounted before the controller
    - remount, with stale callbacks ignored
    - retry baseline
    - unmount
  - E2E: a desktop resize aborts the run, and the first resize after a retry also aborts.

## P2-01 — Frame diagnostics

- **Checked and fixed:**
  - Gaps are measured only between painted frames. The delay before the first frame is not a gap, and
    the first frame counts toward `frames`.
  - Mean gap = elapsed / (frames − 1), or 0 when there is a single frame.
  - Frame timestamps are treated as monotonic: a bogus earlier timestamp gives no negative gap and no
    backwards motion.
  - A cancelled pass schedules no further frames and reports no diagnostics.
  - The pass reports which font it used (`primary` / `fallback` / `unmanaged`), and the debug panel
    shows it.
  - Diagnostics reach React once per pass; the existing test confirms no per-frame snapshots.
- **Not done (as instructed):**
  - No frame-quality thresholds.
  - No life loss for dropped frames.
  - The ranked policy is deferred to the competitive phase.
- **Tests** (`dom-renderer.test.ts`):
  - first-frame / gap accounting
  - 5 s stall: finite and non-negative values
  - non-monotonic timestamps
  - no work after cancel
- **Manual check.** On the dev server at Lv.7 with content `0281`, the debug panel showed:
  - planned 1443 ms / actual 1450 ms
  - 88 frames, mean 16.7 ms, max 16.8 ms
  - font `primary`
  - no console errors

## P2-02 — Target Font Policy

- **Problem.** The 2 s cap let the game continue while the font was still loading. When the font
  arrived later, the glyphs (and their width) changed mid-flight.
- **Fix** (`infrastructure/renderer/target-font.ts`):
  - At `start()` (during the countdown), `Renderer.beginSession()` makes one bounded decision:
    - `primary` — the bundled font is loaded or finishes loading
    - `fallback` — loading fails or misses the 2 s timeout
  - The fallback is an **explicit stack without the primary family**, so a late load cannot swap it.
  - The choice is applied before measuring and stays fixed for the session. The next session can use
    the now-loaded primary font.
  - The timeout is always cleared.
  - A generation counter discards decisions from an older session or a disposed renderer; the
    controller already ignores rejections from stale sessions.
- **Tests** (`target-font.test.ts`, with a width model that depends on the font):
  - already loaded
  - normal load
  - load reports failure; load rejects
  - timeout, then a late load: the font is unchanged in every frame, the run completes only after the
    fallback-measured width has left the stage, the next question keeps the fallback, and the next
    session uses the primary font
  - dispose while waiting
  - restart while waiting (stale decision ignored)
  - all lengths 2–8 measured with the chosen font
- **Trade-off.** One session may use the fallback font when the network is slow. This keeps conditions
  constant within a run; consistency within a run matters more than consistency across runs.

## P2-03 — Validation and corruption protection

- **Validators** (`domain/records.ts`, no new dependency):
  - Value ranges:
    - non-negative integers for score, counts, combo and levels; `reachedLevel` ≥ 1
    - accuracy in [0, 1]
    - finite timestamps
    - positive-or-null durations
  - Consistency:
    - answered = correct + wrong
    - timeout ≤ wrong
    - combo ≤ correct
    - passed level ≤ reached level
    - completedAt ≥ startedAt
    - accuracy matches correct / answered within 1e-6
    - no fastest time or passed level without a correct answer
  - Lifetime and ruleset bests have equivalent checks:
    - the per-ruleset game counts must sum to `totalGames`
    - no record may beat `bestScore`
  - No GBS-specific number is checked, so older or newer rulesets stay valid.
- **Corruption:**
  - The raw value is copied to `motion-eye:records:corrupted:<ts>` and **read back**. Only after that is
    the payload rebuilt from the valid records that can be salvaged.
  - If the backup fails, the save returns `backup-failed` and the original is never overwritten.
  - Invalid entries are quarantined in the payload. When the quarantine exceeds 50 entries, the overflow
    is first backed up to `motion-eye:records:quarantine:<ts>` (verified).
- **Failures** (`unavailable`, `quota-exceeded`, `unknown-version`, `backup-failed`) are returned and
  shown on the result screen. The result itself is always shown.
- **Tests:**
  - 17 invalid-record cases
  - a valid zero-answer run
  - invalid JSON: verified backup, then rebuild
  - backup failure: original kept
  - inconsistent statistics treated as corruption, with salvage
  - inconsistent lifetime statistics
  - quarantine; quarantine overflow backup
  - unavailable storage; quota exceeded (previous payload kept)
  - E2E: a failed save still shows the result

## V1 → V2 migration

- The migration runs in memory on read:
  - valid V1 records are kept
  - statistics are rebuilt from them, deduplicated by session id
  - invalid entries are quarantined
- It is persisted by the next successful save. If that write fails, the V1 value is untouched.
- Re-running it never double-counts: reads are pure, and once V2 is written there is nothing left to
  migrate.
- **Limitation.** Records that V1 had already pruned (beyond 200) **cannot be recovered**. Lifetime
  totals after migration cover only the records that still existed. Nothing is invented.
- **Tests:** keep / seed / quarantine, idempotency over repeated reads and saves, failed write leaves V1
  intact, empty V1. E2E migration from a real browser localStorage.

## P2-04 — Docker and dependencies

### Docker

The agent's environment still cannot pull images, so local Docker runs are **NOT RUN**. CI was extended
so that every required command runs on GitHub Actions. The jobs passed on `4062eb5`
(run 46456437006 failed first on `92206b0` and exposed two real bugs, both fixed):

| Command / check                                                                 | CI job      | Result                      |
| ------------------------------------------------------------------------------- | ----------- | --------------------------- |
| `docker compose config`                                                         | docker-dev  | PASS                        |
| `docker compose up --build -d app`, HTTP 200 on `/` and `/play`                 | docker-dev  | PASS                        |
| `docker compose exec app node --version`                                        | docker-dev  | PASS (v24.22.3)             |
| `exec app pnpm lint` / `typecheck` / `test`                                     | docker-dev  | PASS (195 tests)            |
| `exec app pnpm build`, dev server still serving                                 | docker-dev  | PASS (after fix 1)          |
| hot reload: new route created, then edited, through the bind mount              | docker-dev  | PASS                        |
| container uid = host uid (1001, not 1000); named volumes writable               | docker-dev  | PASS                        |
| host stays clean: empty `node_modules` / `.next` mount points, clean git status | docker-dev  | PASS                        |
| `docker compose --profile prod up --build -d prod`, `/` and `/play`             | docker-prod | PASS                        |
| prod runs non-root, healthcheck `healthy`, no debug panel in bundle             | docker-prod | PASS                        |
| `docker compose --profile e2e run --rm e2e`                                     | docker-e2e  | PASS (11 / 11, after fix 2) |
| reports owned by the host uid, no `.next` on the host                           | docker-e2e  | PASS                        |

Bugs found by running the Docker flows:

1. **`pnpm build` failed inside the dev container.** The error was `Cannot read properties of null
(reading 'useContext')` while prerendering `/_global-error`. Root cause: the dev image exported
   `NODE_ENV=development` globally. `next dev` sets it itself, so the variable was removed.
2. **The E2E service exited with code 127 (`corepack: not found`).** The official Playwright image ships
   its own Node.js without corepack. It is replaced by a Dockerfile `e2e` target on the same Node 24 base,
   with the Chromium version taken from `@playwright/test`.

Other hardening:

- **Dev image:**
  - volume mount points are writable for any uid (sticky bit)
  - `HOME=/tmp`
  - `UID`/`GID` come from `.env`
- **E2E service:** its production build goes into a named volume.
- **README** commands now match exactly what CI runs.

### Dependencies

| Package set                                                                | Peer status          |
| -------------------------------------------------------------------------- | -------------------- |
| Next 16.4.6 ↔ React / React DOM 19.3.1                                     | OK                   |
| RTL 16.3.3 ↔ React 19, @testing-library/dom 10                             | OK                   |
| jest-dom 8 ↔ Vitest 5, dom 10                                              | OK                   |
| Vitest 5.1.2 ↔ Vite 8, @types/node 24                                      | OK                   |
| typescript-eslint 8.74 ↔ TypeScript 6.0.3 (< 6.1), ESLint 10               | OK                   |
| eslint-plugin-react-hooks 7.1 ↔ ESLint 10                                  | OK                   |
| eslint-plugin-react 7.37.5 / -import 2.32.0 / -jsx-a11y 6.10.2 ↔ ESLint 10 | **declared up to 9** |

Decision:

- Keep ESLint 10.16.0.
  - `eslint-config-next` supports ESLint 10 officially since 16.4.0, per the Next.js docs bundled in
    `node_modules/next/dist/docs/01-app/03-api-reference/05-config/03-eslint.md`.
  - The same docs warn about these plugin peer ranges.
  - Every `eslint@9` release (9.39.5 included) is marked **deprecated** on npm. This was checked by
    installing it; the install warned "no longer supported".
  - The three plugins have no newer releases.
- The `peerDependencyRules.allowedVersions` override was **removed**. The warning is no longer hidden;
  `pnpm install` shows it.
- Evidence that the plugins really run on ESLint 10: probe files triggered `react/jsx-key`,
  `import/no-anonymous-default-export`, `jsx-a11y/alt-text` and `react-hooks/rules-of-hooks`.
- No other versions were changed. The lockfile is unchanged apart from the removed override.

## Other changes

- `pnpm test:quality` now prints its `[quality-report]` line (`--silent=false`).

## Not addressed / limitations

- Local Docker runs remain **NOT RUN** (registry blocked); CI is the evidence.
- WebKit/Firefox and real devices are still untested (Phase 2D).
- The idempotency window is 1000 runs.
- V1 history that was already pruned cannot be restored.
- ESLint plugin peer warnings remain until upstream releases ESLint 10 ranges.
