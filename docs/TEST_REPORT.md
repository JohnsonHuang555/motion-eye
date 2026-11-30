# Test Report — Phase 2A

- **Date:** 2026-11-30
- **Branch:** `feat/phase-2a-game-foundation`
- **Environment:**
  - Linux container: Node.js **22.23.5** (Node 24 was not installable there), pnpm 10.34.9 via corepack
  - Google Chrome (system) for Playwright
- **Legend:**
  - **PASS** = executed and passed.
  - **NOT RUN** = could not be executed in this environment. Never reported as PASS.

## 1. Summary

| Check                                     | Command                                                       | Result                                                                |
| ----------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------- |
| Lint                                      | `pnpm lint` (ESLint 10, `--max-warnings=0`)                   | **PASS** (0 problems)                                                 |
| Format                                    | `pnpm format:check`                                           | **PASS**                                                              |
| Typecheck                                 | `pnpm typecheck` (strict)                                     | **PASS**                                                              |
| Unit / component tests                    | `pnpm test`                                                   | **PASS — 128 / 128** (15 files)                                       |
| Question quality                          | 21,000 generated sets                                         | **PASS — R1–R4 violations: 0**                                        |
| Production build                          | `pnpm build` (Next.js 16.4.6, Turbopack)                      | **PASS**                                                              |
| Debug panel absent from production bundle | search `.next/static` for the panel                           | **PASS** (0 matches)                                                  |
| E2E                                       | `pnpm test:e2e` (production build + harness)                  | **PASS — 7 / 7 specs** (12 required scenarios)                        |
| Dev server + debug panel                  | `pnpm dev`, Lv.7 with forced content `0281`, simulate correct | **PASS** (manual Playwright script, no console errors)                |
| Layout check: 8-digit input, 5 viewports  | Playwright measurement script                                 | **PASS** (see §5)                                                     |
| Docker build / `docker compose up`        | `docker build`                                                | **NOT RUN** — registry blocked (see §6)                               |
| Compose file validity                     | `docker compose --profile prod --profile e2e config -q`       | **PASS**                                                              |
| GitHub Actions CI                         | `.github/workflows/ci.yml`                                    | **NOT RUN** — branch could not be pushed (see §6)                     |
| Node 24 runtime                           | —                                                             | **NOT RUN** locally (Node 22.23.5 used); CI pins Node 24 via `.nvmrc` |

## 2. Unit & component tests (128)

| File                                                        | Tests | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain/__tests__/difficulty.test.ts`                       | 21    | Lv.1–15 table, Lv.6 = Lv.7 speed/length, Lv.7 input, Lv.15–17 → 6 digits, Lv.18–20 → 7, Lv.21+ → 8, minimum 480 ms, monotonic speed, level-up every 2                                                                                                                                                                                                                                                                                                                                                                                        |
| `domain/__tests__/scoring.test.ts`                          | 5     | first answer = 100, +5 % per combo, 1.5 cap, combo 0, accuracy never NaN                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `domain/__tests__/random.test.ts`                           | 5     | fixed Mulberry32 output (regression), same/different seeds, ranges, errors, shuffle                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `domain/__tests__/question-generator.test.ts`               | 16    | 2–8 digits, ASCII only, leading zeros, repeated content (00, 11, 111, 888, 0000, 00000000, 99999999…) × 300 seeds, fallback R1–R5, zero-attempt fallback, answer position shuffled, seed reproducibility, rule checker                                                                                                                                                                                                                                                                                                                       |
| `domain/__tests__/question-generator.quality.test.ts`       | 1     | 21,000-set bulk quality (§3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `domain/__tests__/answer-validator.test.ts`                 | 3     | exact length, ASCII digits only (rejects full-width), options, input buffer (max length, backspace, clear)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `domain/__tests__/motion.test.ts`                           | 8     | velocity independent of width, travel formula, off-stage start/end (LTR/RTL), 60/120/144 Hz sequences, irregular/dropped frames, no clipping at random heights                                                                                                                                                                                                                                                                                                                                                                               |
| `domain/__tests__/game-engine.test.ts`                      | 21    | initial state, countdown, level-up every 2, no level loss, 12 correct → Lv.7 + notice, scoring uses the level before levelling up, wrong-answer effects, 3 wrong → locked frozen result, time-outs counted once, no answers while PLAYING, single settlement, invalid/non-digit input, leading zeros, deadline before/at/after, early timer, timeout↔submit race (both orders), stale ids, no change after COMPLETED, INTERRUPTED terminal, same seed → same sequence + unique ids, debug-only force timeout, base vs actual travel recorded |
| `application/__tests__/game-controller.test.ts`             | 16    | 1000 ms countdown, answers only after the target exits, feedback 800 ms, 3 wrong → saved once at final settlement → GAME_OVER, visibility change during final feedback keeps the result, interruption cleanup (0 timers/frames), debug never saved, stale session callbacks, early timer re-armed, submit at the exact deadline, input completeness + leading zeros, mode-switch notice, effective stage changes, no per-frame snapshots, renderer failure, dispose cleanup, debug helpers refused in normal sessions                        |
| `application/__tests__/stage-policy.test.ts`                | 3     | address-bar height change ignored, jitter ignored, width/orientation changes detected                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `infrastructure/__tests__/dom-renderer.test.ts`             | 11    | LTR/RTL off-stage → off-stage, content cleared after the pass, equal speed for 2 vs 8 digits, 60/120/144 Hz actual ≈ planned (within one frame), 300 ms stall keeps speed, cancel/dispose cleanup, unmeasurable target error, vertical safe band                                                                                                                                                                                                                                                                                             |
| `infrastructure/__tests__/local-storage-repository.test.ts` | 9     | save/read/best, duplicate session id, debug skipped, invalid JSON (backup + recovery), invalid entries dropped, unknown version read-only, unavailable/throwing storage, quota exceeded, malformed result                                                                                                                                                                                                                                                                                                                                    |
| `hooks/__tests__/harness-params.test.ts`                    | 3     | harness ignored when disabled, params → debug session, invalid values dropped                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `hooks/__tests__/use-game-session.test.tsx`                 | 2     | **React Strict Mode → exactly one session, one live listener**, page hidden → interrupted                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `components/__tests__/answer-panel.test.tsx`                | 4     | no controls while PLAYING, click + keys 1–4, confirm disabled until complete and Enter on the same path, pad keys ≥ 44 px classes                                                                                                                                                                                                                                                                                                                                                                                                            |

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

| #   | Scenario                                                                                                                 | Spec                | Project        | Result |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ------------------- | -------------- | ------ |
| 1   | Home → game                                                                                                              | `1–3 home → play …` | desktop        | PASS   |
| 2   | Countdown 3·2·1                                                                                                          | same                | desktop        | PASS   |
| 3   | Answers open only after the target has played (no options while moving; target text cleared afterwards)                  | same                | desktop        | PASS   |
| 4   | Choice correct / wrong judgement                                                                                         | `4–7 …`             | desktop        | PASS   |
| 5   | Three lives exhausted                                                                                                    | `4–7 …`             | desktop        | PASS   |
| 6   | Result screen (score, accuracy, saved to `motion-eye:records` v1)                                                        | `4–7 …`             | desktop        | PASS   |
| 7   | Retry                                                                                                                    | `4–7 …`             | desktop        | PASS   |
| 8   | Lv.7 typed answer reached by real play (12 correct) — notice, incomplete Enter refused, complete accepted                | `8 …`               | desktop        | PASS   |
| 9   | Mobile 8-digit input with the on-screen pad (tap), confirm disabled at 7 digits, 9th ignored, controls on screen ≥ 44 px | `9 @mobile …`       | mobile 390×844 | PASS   |
| 10  | Exit and re-enter (interrupted run not recorded)                                                                         | `10 …`              | desktop        | PASS   |
| 11  | Route change mid-flight: no stray timers or navigation, no console errors                                                | `11 …`              | desktop        | PASS   |
| 12  | Visibility change aborts a run; a completed run survives it                                                              | `12 …`              | desktop        | PASS   |

Answers are obtained by reading the moving target, as a player would; no answer-revealing API exists.
Total: 7 specs, 2.3 min, 0 failures.

## 5. Layout measurements (Lv.21, 8-digit input)

| Viewport | Stage (px) | Confirm bottom ≤ viewport | Smallest key | Horizontal scroll | Stage/controls overlap |
| -------- | ---------- | ------------------------- | ------------ | ----------------- | ---------------------- |
| 360×640  | 336×202    | 636 ≤ 640 ✓               | 108×44       | no                | no                     |
| 390×844  | 366×220    | 684 ≤ 844 ✓               | 117×48       | no                | no                     |
| 430×932  | 406×244    | 708 ≤ 932 ✓               | 130×48       | no                | no                     |
| 768×1024 | 720×432    | 740 ≤ 1024 ✓              | 95×48        | no                | no                     |
| 1440×900 | 848×509    | 817 ≤ 900 ✓               | 95×48        | no                | no                     |

The first desktop run found the confirm button below the fold at 1440×900. Fixed by limiting the stage
width with `svh` and using a two-column input layout on ≥ 640 px. Mobile landscape layouts are Phase 2B.

## 6. NOT RUN — and why

| Item                                                                   | Reason                                                                                                                                                 | How to verify                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `docker compose up --build`, dev/prod image builds, Docker E2E service | The environment blocks Docker Hub / mirrors (`node:24-bookworm-slim` and the BuildKit frontend could not be pulled). Only `docker compose config` ran. | `docker compose up --build`; the CI `docker` job builds the prod and dev images and smoke-tests `/` and `/play` |
| GitHub Actions run                                                     | Push to the repository was refused in this environment, so no PR/CI run exists yet                                                                     | Push the branch / open the PR                                                                                   |
| Node 24                                                                | Not available locally; tests ran on Node 22.23.5 (also inside `engines`)                                                                               | CI uses `.nvmrc` (24)                                                                                           |
| WebKit / Firefox, real iOS/Android devices, real 120/144 Hz screens    | No such browsers/devices here                                                                                                                          | Phase 2D device matrix                                                                                          |
| Hot reload inside Docker on macOS/Windows                              | No Docker runtime                                                                                                                                      | Manual check; enable `WATCHPACK_POLLING` if needed                                                              |
| Screen reader pass                                                     | Out of scope for 2A                                                                                                                                    | Phase 2B                                                                                                        |

## 7. Known issues

- Mobile landscape on very short screens has no dedicated layout yet; the page scrolls (Phase 2B).
- Noto Sans TC is not bundled; Chinese text uses system fonts.
- `eslint-config-next` declares peers up to ESLint 9; ESLint 10 runs cleanly but shows a peer warning on install.
- `next dev` writes `AGENTS.md`; it is committed so that the working tree stays clean.
