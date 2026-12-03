# Test Report — Phase 2D-1 review fixes · Phase 2D-1 · Phase 2C review fixes · Phase 2C · Phase 2B history below

- **Date:** 2026-12-03 (Phase 2D-1); earlier sections 2026-12-01
- **Branch / PR:** `feat/phase-2d1-engineering-hardening` (Phase 2D-1); earlier: PR #3, PR #2
- **Environments:**
  - Agent container: Node.js 22.23.5, pnpm 10.34.9, system Chrome. Docker is available but cannot
    reach the registry.
  - GitHub Actions: Node.js 24.22.3, Docker + Compose.
- **Legend:**
  - **PASS** = executed and passed
  - **FAIL** = executed and failed
  - **NOT RUN** = not executed (never reported as PASS)

## Phase 2D-1 review fixes — ADR-001 transactional local data (latest)

Local machine: 2 vCPU Linux container, system Chrome for Playwright Chromium. Firefox / WebKit cannot be
downloaded here: they run only in CI (see the PR for the CI run). fake-indexeddb results are spec-engine
fault injection, **not** browser evidence.

| Check                                                                                                                                                                                                                                                                                                         | Where                               | Result                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` / `format:check` / `lint` / `typecheck`                                                                                                                                                                                                                                      | local + CI                          | **PASS**                                                                                                                                                                                                                                                                                             |
| `pnpm test` — 649 tests in 49 files                                                                                                                                                                                                                                                                           | local + CI                          | **PASS 649 / 649**                                                                                                                                                                                                                                                                                   |
| ↳ new: `local-db.test.ts` (20), `indexeddb-migration.test.ts` (13), `game-data-store.test.ts` (9), `practice-config-writes.test.tsx` (5); rewritten: `local-data-2d1.test.ts`, `async-save.test.ts` (+controller on the real store), `repository-snapshot.test.ts` (kept from `storage-coordination.test.ts`) | local                               | **PASS** — every test reads the committed documents                                                                                                                                                                                                                                                  |
| Reproduction of P1-01 / P1-02 / P1-03 on `307cab8`                                                                                                                                                                                                                                                            | local (temporary test)              | **3 / 3 failed as reported** (output in `PHASE_2D1_REVIEW_FIXES.md`)                                                                                                                                                                                                                                 |
| Timer TDZ regression (found by E2E R-4 / R-6)                                                                                                                                                                                                                                                                 | local                               | new unit test **failed before the fix**, passes after                                                                                                                                                                                                                                                |
| `pnpm test:quality` — 21,000 sets                                                                                                                                                                                                                                                                             | local                               | **PASS** — R1–R4 0, R5 99.71 %, fallbacks 0                                                                                                                                                                                                                                                          |
| `pnpm test:frames`                                                                                                                                                                                                                                                                                            | local                               | **PASS 17 / 17**                                                                                                                                                                                                                                                                                     |
| `pnpm balance:simulate`                                                                                                                                                                                                                                                                                       | local                               | **PASS** — output identical to the committed files (no balance change)                                                                                                                                                                                                                               |
| `pnpm build`                                                                                                                                                                                                                                                                                                  | local (in E2E) + CI                 | **PASS**                                                                                                                                                                                                                                                                                             |
| `pnpm test:e2e` — Chromium desktop + mobile                                                                                                                                                                                                                                                                   | local                               | **83 / 84** in the full run; the failure (2C-12/13: legacy seed taken while the page's own connection was open) was fixed in the seed helpers and the seeding specs (`phase-2c`, `phase-2c-review`, `a11y-2d1`) then passed **48 / 48** (2 × each)                                                   |
| ↳ `concurrency.spec.ts` — 19 multi-tab tests on real Chromium IndexedDB (C-0 reproduction, 54 saves / 3 tabs, clear races, recovery, aborted / timed-out / unavailable writes, migration in 3 tabs, notifications N-1…N-4)                                                                                    | local                               | **PASS 19 / 19**                                                                                                                                                                                                                                                                                     |
| `pnpm test:e2e:cross-browser` incl. `data-integrity.spec.ts` (D-1…D-5)                                                                                                                                                                                                                                        | local: Chromium + Pixel 7 emulation | **PASS 27 / 27** (Firefox / WebKit: CI only)                                                                                                                                                                                                                                                         |
| `pnpm screenshots` (20 capture tests) + `screenshots:2d1-review` (3 tests, 14 captures)                                                                                                                                                                                                                       | local                               | **PASS** — only `phase-2d1-review/` committed; other captures differed only in random target digits and were restored                                                                                                                                                                                |
| CI run 47030102000 on `01bd525` — 6 / 6 jobs                                                                                                                                                                                                                                                                  | GitHub Actions                      | **PASS**: lint · typecheck · unit · build; Playwright E2E **84 / 84**; cross-browser **68 passed, 2 skipped** (14 tests × Chromium, Firefox, WebKit, 2 mobile emulations — incl. data-integrity D-1…D-5 on every engine; skips = S-7 resize half on mobile emulation); Docker dev / production / E2E |
| Local Docker                                                                                                                                                                                                                                                                                                  | —                                   | **NOT RUN** (no registry access here; covered by the CI Docker jobs)                                                                                                                                                                                                                                 |
| Real iOS / Android devices, real Safari, screen readers, human playtests                                                                                                                                                                                                                                      | —                                   | **NOT RUN** (mobile projects are emulations)                                                                                                                                                                                                                                                         |

## Phase 2D-1 — engineering hardening & QA foundation

| Check                                                                                                             | Where                   | Result                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` / `format:check` / `lint` / `typecheck`                                          | local + CI              | **PASS**                                                                                                                                                         |
| `pnpm test` — 608 tests in 45 files (548 on main + 60)                                                            | local + CI + Docker dev | **PASS 608 / 608**                                                                                                                                               |
| `pnpm test:frames` — frame-schedule simulation (30/60/90/120/144/240 Hz, irregular, gaps)                         | local + CI (in `test`)  | **PASS 17 / 17** (fake scheduler: algorithm evidence, not hardware)                                                                                              |
| `pnpm test:quality` — 21,000 sets                                                                                 | local                   | **PASS** — R1–R4 0, R5 99.71 %, fallbacks 0                                                                                                                      |
| `pnpm balance:simulate`                                                                                           | local                   | **PASS** — regenerated output identical to the committed file (fixed seeds)                                                                                      |
| `pnpm build` (no harness)                                                                                         | local + CI              | **PASS** — `/dev/layout-fixture`, `/dev/storage-harness` 404; no harness / debug code in `.next/static`                                                          |
| `pnpm test:e2e` — Chromium desktop + mobile projects                                                              | local + CI + Docker E2E | **PASS 79 / 79** locally (+ A-1 / A-2 accessibility sweep, 2 / 2, added after the full run; CI runs all)                                                         |
| `pnpm test:e2e:concurrency` (multi-tab, in the E2E run)                                                           | local + CI              | **PASS** C-0 … C-15. C-0b (bare lock, no freshness step) kept **44 / 50** runs locally and 50 / 50 in CI — loss is timing-dependent, so the freshness step stays |
| `pnpm test:e2e:cross-browser` — 9 smoke tests × 5 projects                                                        | CI                      | **PASS 43, skipped 2** (S-7 resize half on both mobile emulations; the visibility half ran)                                                                      |
| ↳ locally (Chromium + Pixel 7 emulation only; no Firefox / WebKit download possible here)                         | local                   | **PASS 17, skipped 1**                                                                                                                                           |
| Flaky stage-box test (Phase 2B "21–22"), 20 × each                                                                | local, 2 vCPU Xeon      | old test 20 / 20 · fixed test 20 / 20 · fixed test under full CPU load (`yes` × 2) 20 / 20                                                                       |
| Motion calibration (Chromium measurement, digits 2–8, Lv.1/4/6/7/8/10/11/14/15/18/21)                             | local + CI              | **PASS** — measured − planned within −10 … +9 ms (`GAME_BALANCE_ANALYSIS.md` §1)                                                                                 |
| axe-core (existing suites + A-1 sweep, high contrast + reduced motion on)                                         | local + CI              | **PASS** — 0 violations, no rule exceptions (not a WCAG conformance claim)                                                                                       |
| `pnpm screenshots`                                                                                                | local                   | **PASS 17 / 17** capture tests; only changed captures committed (Settings + clear dialogs)                                                                       |
| Performance audit (lab)                                                                                           | local                   | see `PERFORMANCE_REPORT.md` — CLS issue on `/practice` mobile found and fixed                                                                                    |
| Docker dev / production / E2E                                                                                     | GitHub Actions          | **PASS** on the pushed commits (see the PR); local Docker **NOT RUN**                                                                                            |
| Firefox / WebKit locally, real iOS / Android, real Safari, screen readers, high-refresh hardware, human playtests | —                       | **NOT RUN**                                                                                                                                                      |

**Flaky test investigation.** The Phase 2B stage-box test sampled `data-phase` at arbitrary moments: a
sample taken before the session's 0 ms start timer (phase `NONE`) or after a short phase ended did not
match the expected set — a test race, not a stage-size bug (the box assertion itself never failed).
The test now records every phase transition inside the page together with the stage box at that moment
(MutationObserver) and asserts that all five phases occurred with an identical box; it waits for
observable phases instead of time. The original failure did not reproduce in 20 local runs of the old
test either (CI-load timing); no failure in 20 + 20 runs after the fix does not prove it can never flake.

New / changed test files: `storage-coordination.test.ts`, `async-save.test.ts`,
`local-data-2d1.test.ts`, `frame-schedule.test.ts`, `qa-session.test.ts`, `settings-runtime.test.ts`
(+), `local-data.test.ts`, `review-ui.test.tsx`; E2E `concurrency.spec.ts` (16), `motion-calibration.spec.ts`,
`qa-diagnostics.spec.ts` (2), `a11y-2d1.spec.ts` (2), `tests/smoke/smoke.spec.ts` (9 × 5). Changed by
intent: `phase-2b.spec.ts` 21–22 (phase recording), `phase-2c.spec.ts` 2C-18/19 (coordination markers
remain after a clear), `helpers.ts` (WebKit aborted-RSC-prefetch message ignored, nothing else).

## Phase 2C review fixes

Details per issue and pre-fix evidence: `docs/PHASE_2C_REVIEW_FIXES.md`.

| Check                                                                                | Where                   | Result                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                                     | local + CI              | **PASS**                                                                                                                                             |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck`                                 | local + CI              | **PASS**                                                                                                                                             |
| `pnpm test` — 548 tests in 40 files (435 before + 113 new)                           | local + CI + Docker dev | **PASS 548 / 548**                                                                                                                                   |
| P1 reproduction on the review commit `3a0238d`                                       | local                   | **FAIL as expected**: storage 45 / 52, practice lifecycle 8 / 31 (incl. 2 renderer), P2-01 4 / 8                                                     |
| `pnpm test:quality` — 21,000 sets                                                    | local                   | **PASS** — R1–R4 0, R5 99.71 %, fallbacks 0                                                                                                          |
| `pnpm build` (no harness)                                                            | local + CI              | **PASS** — 12 routes; `/dev/layout-fixture` 404; no debug panel / fixture / seed code in `.next/static`                                              |
| `pnpm test:e2e` — 60 specs (54 before + 6 review)                                    | local + CI + Docker E2E | **PASS 60 / 60** (first full run: 59 / 60 — Phase 2B "21–22" phase-sampling assertion; passed 5 / 5 on repeat and in the full rerun; test unchanged) |
| axe-core (existing scenarios)                                                        | E2E                     | **PASS** — 0 violations                                                                                                                              |
| `pnpm screenshots` — Phase 2B + 2B review + 2C + 13 review captures                  | local                   | **PASS 17 / 17 capture tests**; images whose content changed were committed, random-content ones kept                                                |
| Docker dev / prod / E2E jobs                                                         | GitHub Actions          | see the PR (run on the final commit)                                                                                                                 |
| Real iOS / Android, WebKit, Firefox, real screen readers, real vibration / iOS audio | —                       | **NOT RUN**                                                                                                                                          |

New test files: `storage-review-fixes.test.ts` (52), `practice-async-lifecycle.test.ts` (21),
`local-data-review.test.ts` (20), `review-ui.test.tsx` (16), `countdown-mode.test.tsx` (2);
`target-font.test.ts` +2. Changed by intent: `storage-recovery.test.ts` (`health()` gained
`incomplete`), `local-data.test.ts` (export outcome wrapper, file name, backup key format),
`phase-2c.spec.ts` (export file name; score sort starts with the current ruleset).
E2E `phase-2c-review.spec.ts` (6): rapid pause / resume · practice data clear without reload ·
partial export · failed export · cross-ruleset notice · damaged metadata + lagging stats.
The final i18n copy change ("export game data" instead of "export a backup" in two notices) came after
the local E2E run; it is covered by CI on the final commit.

## Phase 2C — complete offline MVP

Branch `feat/phase-2c-offline-mvp`. Details: `docs/PHASE_2C_IMPLEMENTATION.md`.

| Check                                                                                                                                                            | Where                   | Result                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                                                                                                                 | local + CI              | **PASS**                                                                                          |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck`                                                                                                             | local + CI              | **PASS**                                                                                          |
| `pnpm test` — 435 tests in 35 files (322 before + 113 new / changed-scope)                                                                                       | local + CI + Docker dev | **PASS 435 / 435**                                                                                |
| `pnpm test:quality` — 21,000 sets                                                                                                                                | local                   | **PASS** — R1–R4 0, R5 99.71 %, fallbacks 0                                                       |
| Practice choice options at 2–8 digits (R1–R4)                                                                                                                    | unit                    | **PASS** (60 questions per length)                                                                |
| `pnpm build` (no harness)                                                                                                                                        | local + CI              | **PASS** — 12 routes; `/dev/layout-fixture` 404; debug panel / fixture code not in `.next/static` |
| `pnpm test:e2e` — 54 specs (38 before + 16 Phase 2C)                                                                                                             | local + CI + Docker E2E | **PASS 54 / 54**                                                                                  |
| axe-core in Chromium: `/practice`, `/profile`, `/history`, `/history?view=practice`, `/settings`, `/how-to-play`, `/tutorial`, `/play` (TD-07 exception removed) | E2E                     | **PASS** — 0 violations                                                                           |
| `pnpm screenshots` — 34 Phase 2B + 12 review + 29 Phase 2C                                                                                                       | local                   | **PASS** (captures, not approved baselines)                                                       |
| Docker dev / prod / E2E jobs                                                                                                                                     | GitHub Actions          | see the PR (run on the final commit)                                                              |
| Real iOS / Android, WebKit, Firefox, real screen readers, real vibration / iOS audio                                                                             | —                       | **NOT RUN**                                                                                       |

New unit / component test files: `practice.test.ts` (37), `practice-controller.test.ts` (11),
`storage-recovery.test.ts` (12), `local-data.test.ts` (18), `settings-runtime.test.ts` (12),
`profile.test.tsx` (14); `tutorial-lifecycle.test.tsx` +9 (keyboard policy, cancellable wait).
Changed by intent (Practice became available; TD-07 names): `modes.test.ts`, `site-ui.test.tsx`
(future features 4 → 3, Practice live), option-name lookups in 4 files, `translate.test.ts`.

E2E `phase-2c.spec.ts` (16): home / selection → Practice · custom speed & digits + choice ·
typed + no time limit · pause / resume · 10-round result + isolation from official records ·
unlimited + end + again · Classic → Profile / History update · history sort / filter / detail +
progress charts · settings persistence, language, sound, reduced motion, contrast · high contrast never
changes the stage · export JSON + scoped clear with confirmation and UI sync · held Enter on a keypad key ·
axe on new pages · How to Play from configuration · @mobile 8-digit practice + pause button · @mobile
Profile / History / Settings / Practice / How to Play without horizontal overflow.
Changed: `phase-2b.spec.ts` (unavailable-mode example Practice → Time Attack),
`phase-2b-review.spec.ts` (axe exception removed).

## Phase 2B review fixes

Details per issue: `docs/PHASE_2B_REVIEW_FIXES.md`.

| Check                                                                  | Where                   | Result                                                                  |
| ---------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile` (adds `axe-core` as a dev dependency) | local + CI              | **PASS**                                                                |
| `pnpm format:check` / `pnpm lint` / `pnpm typecheck`                   | local + CI              | **PASS**                                                                |
| `pnpm test` — 322 tests in 29 files (257 before + 65 new)              | local + CI + Docker dev | **PASS 322 / 322**                                                      |
| `pnpm test:quality` — 21,000 sets                                      | local                   | **PASS** — R1–R4 0, R5 99.71 %, fallbacks 0                             |
| `pnpm build` (no harness)                                              | local + CI              | **PASS** — `/dev/layout-fixture` 404; debug panel / fixture not bundled |
| `pnpm test:e2e` — 38 specs (22 before + 11 HUD stress + 5 review)      | local + CI + Docker E2E | **PASS 38 / 38**                                                        |
| axe-core (jsdom component tests; Chromium on `/tutorial` and `/play`)  | local + CI              | **PASS** — 0 violations (one rule excluded on `/play`, TD-07)           |
| HUD stress: 6 viewports × 5 values × zh-TW / en                        | local + CI              | **PASS** — no overflow, no overlap, stage box unchanged                 |
| `pnpm screenshots` — 34 Phase 2B + 12 review captures                  | local                   | **PASS** (captures, not approved baselines)                             |
| Docker dev / prod / E2E jobs                                           | GitHub Actions          | see PR #2 (run on the final commit)                                     |
| Real iOS / Android toolbar (P2-03, TD-06)                              | —                       | **NOT RUN**                                                             |
| Real screen-reader pass, WebKit, Firefox                               | —                       | **NOT RUN**                                                             |

New test files: `use-game-keyboard.test.tsx` (17), `stage-a11y.test.tsx` (8),
`tutorial-lifecycle.test.tsx` (13), `ready-notice.test.ts` (8), `hud-large-numbers.test.tsx` (14),
`viewport-units.test.tsx` (2); `translate.test.ts` +2, `game-ui.test.tsx` +1;
E2E `hud-stress.spec.ts` (11), `phase-2b-review.spec.ts` (5).

## Phase 2B summary

| Check                                                              | Where                   | Result                                                  |
| ------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                                   | local + CI              | **PASS**                                                |
| `pnpm format:check`                                                | local + CI              | **PASS**                                                |
| `pnpm lint`                                                        | local + CI + Docker dev | **PASS**                                                |
| `pnpm typecheck`                                                   | local + CI + Docker dev | **PASS**                                                |
| `pnpm test` — 257 tests in 23 files (214 unit + 43 component)      | local + CI + Docker dev | **PASS 257 / 257**                                      |
| `pnpm test:quality` — 21,000 sets                                  | local                   | **PASS** — R1–R4 violations 0, R5 99.71 %, fallbacks 0  |
| `pnpm build` (routes `/`, `/play`, `/play/select`, `/tutorial`)    | local + CI              | **PASS**                                                |
| Debug panel absent from the production bundle                      | local + Docker prod     | **PASS** (0 matches)                                    |
| `pnpm test:e2e` — 22 specs (18 desktop, 4 mobile)                  | local + CI + Docker E2E | **PASS 22 / 22**                                        |
| `pnpm screenshots` — 34 deterministic captures                     | local                   | **PASS** (capture only; no pixel baselines yet — TD-05) |
| Docker dev / prod / E2E jobs                                       | GitHub Actions          | **PASS** (see the PR for the run on the final commit)   |
| Docker commands on the agent machine                               | —                       | **NOT RUN** (no registry access)                        |
| WebKit / Firefox / real iOS & Android devices / screen-reader pass | —                       | **NOT RUN**                                             |

### New unit and component tests (Phase 2B)

| File                                                        | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/game/components/__tests__/game-ui.test.tsx`       | 28    | HUD (lives / last-life label, level, combo, personal best, exit), answer area (no buttons while moving, 2×2 options, no marks before settlement, disabled after settlement, 8-digit slots, leading zeros, confirm enabled only when complete, keypad, no native input), mode-switch notice, feedback (correct + points, combo and new-best chips, wrong answer as raw digits, life lost / last life / time-out, level up), result (real statistics, "—" when there is no success, save failed without a false best claim, saved new best, gap to best, saved/duplicate/debug labels, R to retry), interrupted view for six reasons, English rendering |
| `site/__tests__/site-ui.test.tsx`                           | 9     | Coming Soon, language switch (text, `<html lang>`, cookie), mode selection (only Classic launches; unavailable items marked and disabled; radio semantics), home best for the current ruleset (other rulesets ignored; 0 is a best), reduced motion (static hero), tutorial (intro, skip writes only tutorial progress, start without records)                                                                                                                                                                                                                                                                                                        |
| `features/game/presentation/__tests__/milestones.test.ts`   | 5     | combo 5/10/20/30, multiplier cap and points unchanged, speed thresholds once each, new best once and only with a stored best, idempotent per question                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `features/game/presentation/__tests__/result-model.test.ts` | 6     | curve from the answer log, best states (saved / unsaved failed / debug / below / tie / 0 is a valid best), fastest null                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `i18n/__tests__/translate.test.ts`                          | 5     | same keys and placeholders in both catalogues, interpolation, Intl formats, answers not formatted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `features/onboarding/__tests__/tutorial-progress.test.ts`   | 3     | versioned key, no downgrade, unknown version read-only, bad JSON, no storage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `features/selection/__tests__/modes.test.ts`                | 2     | only Number Rush + Classic is launchable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `application/__tests__/game-controller.test.ts`             | +1    | `answerLog` appears only after completion and sums to the final score                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `infrastructure/__tests__/local-storage-repository.test.ts` | +7    | TD-02: `constructor` and other Object-prototype names as ruleset ids; a `__proto__` key counts as corruption                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### E2E (Playwright, production build)

| #   | Scenario                                                        | Spec                              | Result |
| --- | --------------------------------------------------------------- | --------------------------------- | ------ |
| 1   | Home → start a run directly                                     | classic `1–3`                     | PASS   |
| 2   | Mode selection → Classic                                        | phase-2b `2–3`                    | PASS   |
| 3   | Unavailable mode / content cannot start                         | phase-2b `2–3`                    | PASS   |
| 4   | Tutorial completed                                              | phase-2b `4 & 6`                  | PASS   |
| 5   | Tutorial skipped (and replayable)                               | phase-2b `5`                      | PASS   |
| 6   | Tutorial not recorded                                           | phase-2b `4 & 6`                  | PASS   |
| 7   | Full Classic loop                                               | classic `4–7`                     | PASS   |
| 8   | Lv.6 → Lv.7                                                     | classic `8`                       | PASS   |
| 9   | Mobile 8-digit input                                            | mobile `9`                        | PASS   |
| 10  | Three wrong answers end the run                                 | classic `4–7`                     | PASS   |
| 11  | New personal best (in-game chip + result)                       | phase-2b `11 & 14`                | PASS   |
| 12  | Save failed (result still shown)                                | review-fixes R4                   | PASS   |
| 13  | Retry                                                           | classic `4–7`                     | PASS   |
| 14  | Back to home                                                    | phase-2b `11 & 14`                | PASS   |
| 15  | Run interrupted (exit dialog, tab hidden, resize, route change) | classic `10–12`, review-fixes R3  | PASS   |
| 16  | Chinese UI                                                      | phase-2b `16–17`                  | PASS   |
| 17  | English UI (persists across reload)                             | phase-2b `16–17`                  | PASS   |
| 18  | Mobile portrait                                                 | phase-2b `18 @mobile`             | PASS   |
| 19  | Mobile landscape 844×390 and 640×360                            | phase-2b `19 @mobile` ×2          | PASS   |
| 20  | Reduced motion (hero static; target still moves)                | phase-2b `20`                     | PASS   |
| 21  | Phase changes do not resize the stage                           | phase-2b `21–22`                  | PASS   |
| 22  | Stage-resize interruption still works                           | phase-2b `21–22`, review-fixes R3 | PASS   |
| +   | Exit dialog does not pause the answer deadline                  | phase-2b                          | PASS   |

### Responsive measurements (stage box stable; confirm button visible)

| Viewport | Stage (px)     | Confirm bottom ≤ viewport |
| -------- | -------------- | ------------------------- |
| 1440×900 | 877×526        | 880 ≤ 900                 |
| 1280×720 | 577×346        | 700 ≤ 720                 |
| 768×1024 | 720×432        | 1004 ≤ 1024               |
| 390×844  | 366×220        | (E2E 9 / 18)              |
| 360×640  | 336×202        | 630 ≤ 640                 |
| 844×390  | 442×265 (left) | 384 ≤ 390                 |
| 640×360  | 294×176 (left) | 354 ≤ 360                 |

---

# Phase 2A report (kept for reference)

- **Date:** 2026-12-01
- **Branch:** `feat/phase-2a-game-foundation` (PR #1). Review fixes: see `docs/PHASE_2A_REVIEW_FIXES.md`.
- **Environments:**
  - Agent container: Node.js 22.23.5 (Node 24 not installable there), pnpm 10.34.9, system Chrome
    for Playwright; Docker daemon available but **no registry access**.
  - GitHub Actions (ubuntu-24.04): Node.js **24.22.3** (`.nvmrc`), Docker + Compose v2.
- **Legend:** **PASS** = executed and passed · **FAIL** · **NOT RUN** = not executed (never reported as PASS).

## 1. Summary

| Check                                             | Where                             | Result                                                               |
| ------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                  | local + CI                        | **PASS** (peer warnings for 3 ESLint plugins, see TECHNICAL_SPEC §1) |
| `pnpm format:check`                               | local + CI                        | **PASS**                                                             |
| `pnpm lint` (ESLint 10, `--max-warnings=0`)       | local + CI + Docker dev           | **PASS**                                                             |
| `pnpm typecheck`                                  | local + CI + Docker dev           | **PASS**                                                             |
| `pnpm test` (unit + component)                    | local + CI (Node 24) + Docker dev | **PASS — 195 / 195** (17 files)                                      |
| `pnpm test:quality` (21,000 sets)                 | local                             | **PASS** — R1–R4 violations 0, R5 99.71 %, fallbacks 0               |
| `pnpm build`                                      | local + CI + Docker dev           | **PASS**                                                             |
| Debug panel absent from production bundle         | local + Docker prod               | **PASS** (0 matches)                                                 |
| `pnpm test:e2e` (production build + harness)      | local + CI + Docker e2e           | **PASS — 11 / 11** (desktop 10, mobile 1)                            |
| Dev server + debug panel (diagnostics, font)      | local                             | **PASS** (manual Playwright script, no console errors)               |
| Docker dev / prod / e2e flows                     | GitHub Actions                    | **PASS** (see §6)                                                    |
| Docker commands on the agent machine              | local                             | **NOT RUN** — no registry access                                     |
| Node.js 24                                        | GitHub Actions                    | **PASS** (v24.22.3 on runner and in containers)                      |
| WebKit / Firefox / real devices / real 120–144 Hz | —                                 | **NOT RUN**                                                          |

## 2. Unit & component tests (195)

| File                                                        | Tests | Covers                                                                                            |
| ----------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------- |
| `domain/__tests__/difficulty.test.ts`                       | 21    | GBS table, Lv.6 = Lv.7, input from Lv.7, lengths 6/7/8, 480 ms floor, monotonic speed             |
| `domain/__tests__/scoring.test.ts`                          | 5     | points, combo, cap, accuracy never NaN                                                            |
| `domain/__tests__/random.test.ts`                           | 5     | Mulberry32 regression values, seeds, ranges, shuffle                                              |
| `domain/__tests__/question-generator.test.ts`               | 16    | lengths, leading zeros, repeated digits, fallback, shuffling, reproducibility                     |
| `domain/__tests__/question-generator.quality.test.ts`       | 1     | 21,000-set bulk quality (§3)                                                                      |
| `domain/__tests__/answer-validator.test.ts`                 | 3     | length, ASCII digits, options, input buffer                                                       |
| `domain/__tests__/motion.test.ts`                           | 8     | velocity, travel, off-stage start/end, 60/120/144 Hz, dropped frames                              |
| `domain/__tests__/game-engine.test.ts`                      | 21    | state machine, settlement, deadlines & races, stale ids, completion lock                          |
| `domain/__tests__/records.test.ts`                          | 9     | **new** — ruleset-agnostic validation, lifetime aggregation, dedup, consistency                   |
| `application/__tests__/game-controller.test.ts`             | 26    | flow, saving, interruptions, timers; **+10 stage lifecycle** (P1-03)                              |
| `application/__tests__/stage-policy.test.ts`                | 3     | tolerance rules                                                                                   |
| `infrastructure/__tests__/dom-renderer.test.ts`             | 15    | motion/cleanup; **+4 frame diagnostics** (P2-01)                                                  |
| `infrastructure/__tests__/target-font.test.ts`              | 8     | **new** — font policy (P2-02)                                                                     |
| `infrastructure/__tests__/local-storage-repository.test.ts` | 41    | **rewritten** — schema V2, pruning, rulesets, migration, validation, corruption (P1-01/02, P2-03) |
| `hooks/__tests__/harness-params.test.ts`                    | 3     | harness parameters                                                                                |
| `hooks/__tests__/use-game-session.test.tsx`                 | 6     | component: Strict Mode single session; **+4 stage mount lifecycle**                               |
| `components/__tests__/answer-panel.test.tsx`                | 4     | component: answer panel, keys, number pad                                                         |

Component tests (React Testing Library): 10 / 10 PASS (`use-game-session`, `answer-panel`).

### Review-fix regression coverage

| Area      | Required regression                                                        | Test                                                                       |
| --------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Storage   | > 200 runs keep the best score                                             | `P1-01 … keeps best score / level / combo after the best record is pruned` |
|           | lifetime unaffected by pruning; totals                                     | same + `accumulates totals including time-outs`                            |
|           | ruleset coexistence; current-ruleset best                                  | `P1-02 …` (3 tests) + E2E                                                  |
|           | V1 → V2 migration; idempotency                                             | `V1 → V2 migration` (4 tests) + E2E                                        |
|           | duplicate session; duplicate after pruning                                 | `counts a session once`, `detects a duplicate … pruned`, ledger window     |
|           | debug isolation                                                            | `never stores debug sessions …`, controller `interrupted and debug runs …` |
|           | invalid values; consistency                                                | 17 `rejects invalid records` cases, lifetime consistency tests             |
|           | corrupted-data backup failure                                              | `does not overwrite corrupted data when the backup fails`                  |
|           | unknown schema version; quota exceeded                                     | `never overwrites an unsupported …`, `reports quota exceeded …`            |
| Lifecycle | stage before / after session, first resize                                 | controller P1-03 (reproduced failing first), hook tests                    |
|           | retry, small resizes, remount, completed run, stale callbacks, Strict Mode | controller + hook tests                                                    |
| Renderer  | normal / failed / timed-out / late font, abort, restart                    | `target-font.test.ts`                                                      |
|           | abnormal frame drops, cleanup                                              | `dom-renderer.test.ts` P2-01 block                                         |

## 3. Question-generation quality (21,000 sets)

`pnpm test:quality` → `[quality-report]`

| Metric                              | Result                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------- |
| Sets generated                      | 21,000 (3,000 for each length 2–8)                                     |
| R1–R4 violations                    | **0**                                                                  |
| R5 (no majority-vote shortcut)      | **99.71 %**                                                            |
| Fallback used                       | 0 in sampling (the fallback alone passes R1–R5 in 14,000 forced cases) |
| Every position varied, every length | yes                                                                    |
| Worst time per set                  | 3–6 ms                                                                 |

## 4. E2E (Playwright, production build, harness enabled)

`tests/e2e/classic.spec.ts` (7 specs, the 12 original scenarios) and `tests/e2e/review-fixes.spec.ts`
(4 specs). All **PASS** locally, in the `Playwright E2E` job and in the Docker `e2e` service.

| #   | Scenario                                                                                   | Project        | Result |
| --- | ------------------------------------------------------------------------------------------ | -------------- | ------ |
| 1–3 | home → play, countdown, answers only after the pass, target text cleared                   | desktop        | PASS   |
| 4–7 | judgements, three lives, result (record saved in schema V2), retry                         | desktop        | PASS   |
| 8   | Lv.7 typed answers reached by play                                                         | desktop        | PASS   |
| 9   | 8-digit input with the on-screen pad                                                       | mobile 390×844 | PASS   |
| 10  | exit and re-enter (not recorded; home shows "尚無紀錄")                                    | desktop        | PASS   |
| 11  | route change mid-flight, no stray timers                                                   | desktop        | PASS   |
| 12  | page hidden aborts a run; completed (harness) run survives                                 | desktop        | PASS   |
| R1  | home shows the **current-ruleset** best; older-ruleset V1 record kept, migrated, not shown | desktop        | PASS   |
| R2  | formal run completed, page hidden during the final feedback → still saved                  | desktop        | PASS   |
| R3  | effective resize mid-run aborts; first resize after a retry aborts too                     | desktop        | PASS   |
| R4  | quota exceeded → result still shown with "本機儲存空間已滿"                                | desktop        | PASS   |

## 5. Layout measurements (Lv.21, 8-digit input)

Measured before the review fixes; no layout code changed since.

| Viewport | Stage (px) | Confirm bottom ≤ viewport | Smallest key | Horizontal scroll | Stage/controls overlap |
| -------- | ---------- | ------------------------- | ------------ | ----------------- | ---------------------- |
| 360×640  | 336×202    | 636 ≤ 640 ✓               | 108×44       | no                | no                     |
| 390×844  | 366×220    | 684 ≤ 844 ✓               | 117×48       | no                | no                     |
| 430×932  | 406×244    | 708 ≤ 932 ✓               | 130×48       | no                | no                     |
| 768×1024 | 720×432    | 740 ≤ 1024 ✓              | 95×48        | no                | no                     |
| 1440×900 | 848×509    | 817 ≤ 900 ✓               | 95×48        | no                | no                     |

The first desktop run found the confirm button below the fold at 1440×900. Fixed by limiting the stage
width with `svh` and using a two-column input layout on ≥ 640 px. Mobile landscape layouts are Phase 2B.

## 6. Docker verification (GitHub Actions)

The agent machine cannot pull images (`registry-1.docker.io: no such host`), so Docker is verified in
CI. Evidence: run 46456437006 (commit `92206b0`) **FAILED** and exposed two bugs (dev-container build
with global `NODE_ENV=development`; Playwright image without corepack). After the fixes, run on `4062eb5`
**PASSED** all jobs; the final commit's run is linked in the PR description.

| Job                               | Steps                                                                                                                                                                                                                                                                                                                                           | Result |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Docker dev container (compose)    | `.env` with runner uid 1001 · `compose config` · `up --build -d app` · HTTP `/` `/play` · `exec node --version` (v24.22.3) · `exec pnpm lint/typecheck/test/build` · dev server still serving · hot reload (new route + edit via bind mount) · empty host `node_modules`/`.next`, clean git status · volumes writable, container uid = host uid | PASS   |
| Docker production image (compose) | `--profile prod up --build -d prod` · HTTP `/` `/play` · non-root · healthcheck `healthy` · no debug panel in `.next/static`                                                                                                                                                                                                                    | PASS   |
| Playwright E2E in Docker          | `--profile e2e run --build --rm e2e` (Node 24, Chromium for @playwright/test 1.65.1) · 11 / 11 · reports owned by the host uid · no `.next` on the host                                                                                                                                                                                         | PASS   |

## 7. NOT RUN — and why

| Item                                                        | Reason             | How to verify                              |
| ----------------------------------------------------------- | ------------------ | ------------------------------------------ |
| Docker commands on the agent machine                        | no registry access | covered by the CI jobs above               |
| WebKit / Firefox, real iOS/Android, real 120/144 Hz screens | not available      | Phase 2D device matrix                     |
| Docker Desktop (macOS/Windows) hot reload                   | only Linux runners | manual; `WATCHPACK_POLLING=true` if needed |
| Screen reader pass                                          | out of scope       | Phase 2B                                   |

## 8. Known issues

- `eslint-config-next`'s react/import/jsx-a11y plugins declare peers only up to ESLint 9 (warning shown
  on install, rules verified to run on ESLint 10).
- Records V1 had already pruned cannot be recovered by the migration.
- Idempotency ledger covers the last 1000 saved runs.
- Mobile landscape on very short screens has no dedicated layout yet (Phase 2B).
- Noto Sans TC is not bundled; Chinese text uses system fonts.
