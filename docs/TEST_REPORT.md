# Test Report — Phase 2A (incl. review fixes)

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
