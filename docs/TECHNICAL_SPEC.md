# Technical Specification — Phase 2A

## 1. Stack

| Concern                | Choice                                                                         | Version                                      |
| ---------------------- | ------------------------------------------------------------------------------ | -------------------------------------------- |
| Runtime                | Node.js LTS                                                                    | 24 (`.nvmrc`; `engines` allows ≥ 22.12 < 25) |
| Package manager        | pnpm via corepack                                                              | 10.34.9 (`packageManager`)                   |
| Framework              | Next.js App Router, React                                                      | 16.4.6, 19.3.1                               |
| Language               | TypeScript strict (+ `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | 6.0.3                                        |
| Styling                | Tailwind CSS v4                                                                | 4.3.5                                        |
| UI state               | Zustand (vanilla store)                                                        | 5.1.0                                        |
| Unit / component tests | Vitest + React Testing Library + jsdom                                         | 5.1.2 / 16.3.3 / 31                          |
| E2E                    | Playwright                                                                     | 1.65.1                                       |
| Lint / format          | ESLint 10 (flat config, eslint-config-next 16) + Prettier 3                    | 10.16.0 / 3.10.1                             |

Version notes:

- **TypeScript 6.0** (not 7.0): `typescript-eslint` supports `<6.1`; TS 7 would break linting.
- **ESLint 10**: ESLint 9 is end-of-life. `eslint-config-next` still depends on `eslint-plugin-react`,
  `-import` and `-jsx-a11y`, whose declared peer ranges stop at ESLint 9. `pnpm-workspace.yaml`
  documents the allowance; `pnpm lint` runs cleanly (verified locally and in CI).
- **pnpm 10.34.9** (10.x line) rather than 12.x: pinned to a line whose behaviour (`onlyBuiltDependencies`,
  frozen lockfile) is known and verified here.
- Fonts are bundled from `@fontsource-variable/*` (no network fetch at build time).

## 2. Architecture

Feature-based layout with a simplified clean architecture.

```
src/
├── app/                       Next.js routes: / (home), /play
├── components/                shared UI (best score)
├── config/features.ts         build-time switches (debug panel, test harness)
├── lib/ids.ts                 session ids & seeds (crypto.getRandomValues)
├── styles/globals.css         Tailwind theme (Prototype V1.1 palette)
└── features/game/
    ├── domain/                PURE rules — no React/Next/DOM/Zustand/storage/timers
    │   ├── types.ts           all game types (discriminated unions)
    │   ├── difficulty.ts      GBS v0.1 table + timing constants (single source)
    │   ├── motion.ts          velocity / travel time / position sampling
    │   ├── scoring.ts         combo multiplier, points, accuracy
    │   ├── random.ts          Mulberry32 RandomSource, shuffle
    │   ├── question-generator.ts  content + options (R1–R5, bounded, fallback)
    │   ├── answer-validator.ts    validation & input-buffer editing
    │   └── game-engine.ts     state machine + rules for one session
    ├── application/
    │   ├── game-session.ts    one run: engine + session-bound timers/playback
    │   ├── game-controller.ts orchestration, lifecycle, snapshot publishing, storage commit
    │   └── stage-policy.ts    which layout changes abort a run
    ├── infrastructure/
    │   ├── clock/             performance.now · setTimeout · requestAnimationFrame
    │   ├── renderer/          DOM transform renderer (implements Renderer)
    │   └── storage/           LocalStorage RecordRepository (versioned)
    ├── stores/game-store.ts   Zustand mirror of the controller snapshot (no rules)
    ├── hooks/                 useGameSession (lifecycle), keyboard, harness params
    ├── components/            HUD, stage, answer panel, number pad, result, debug panel
    └── testing/               ManualClock, test rig (tests only)
```

Layer rules (enforced by ESLint `no-restricted-imports` / `no-restricted-globals` /
`no-restricted-properties` on `domain/**`): the domain may not import React, Next.js, Zustand or outer
layers, and may not use `window`, `document`, `localStorage`, `performance`, `setTimeout`,
`requestAnimationFrame`, `Date.now()` or `Math.random()`.

Single source of truth: the **engine** holds all rule state. The controller publishes immutable snapshots;
Zustand only mirrors them for React. Per-frame motion never goes through React or Zustand — the renderer
writes `transform` directly.

## 3. State machine

```
IDLE → COUNTDOWN(3→2→1) → READY → PLAYING → ANSWERING → FEEDBACK ─┬─ lives > 0 → READY
                                                                    └─ lives = 0 → COMPLETED → GAME_OVER
IDLE … FEEDBACK(non-final) → INTERRUPTED (terminal)
```

`GamePhase` is a discriminated union; each variant carries only the data valid in that phase
(e.g. `ANSWERING` has `openedAt`, `deadline`). There are no free-floating booleans.

| Operation                 | Allowed in           | Rejections                                      |
| ------------------------- | -------------------- | ----------------------------------------------- |
| `startCountdown`          | IDLE                 | invalid-phase / completed / interrupted         |
| `tickCountdown`           | COUNTDOWN            | —                                               |
| `beginPlaying(qid)`       | READY                | stale-question                                  |
| `openAnswer(qid, travel)` | PLAYING              | stale-question                                  |
| `submit({qid, value})`    | ANSWERING            | already-settled, stale-question, invalid-answer |
| `timeout(qid)`            | ANSWERING            | deadline-not-reached, already-settled           |
| `advance(qid)`            | FEEDBACK             | stale-question                                  |
| `markPresented()`         | COMPLETED            | —                                               |
| `interrupt(reason)`       | any unfinished phase | completed, interrupted                          |

- Question ids are `${sessionId}:q${n}`; every operation checks the id.
- A question is settled once (`FEEDBACK` replaces `ANSWERING` atomically inside `settle`).
- The final settlement builds a frozen `GameResult` immediately; afterwards nothing can modify it.

## 4. Data model (excerpt)

`GameConfig { mode: 'classic'; contentType: 'number'; seed; startLevel; startLives; isDebug; forcedContents? }`
`Question = ChoiceQuestion | InputQuestion` (content is always a `string`, e.g. `"0281"`).
`AnswerResult { outcome: 'correct' | 'wrong' | 'timeout'; pointsAwarded; levelBefore/After; livesAfter; baseDurationMs; actualTravelMs; final; … }`
`GameResult { sessionId; rulesetVersion; contentType; mode; seed; isDebug; finalScore; correctCount; wrongCount; timeoutCount; totalAnswered; accuracy; highestPassedLevel; reachedLevel; maxCombo; fastestSuccessfulBaseDurationMs; actualTravelDurationMs; gameDurationMs; startedAt; completedAt }`
`InterruptionReason = 'user-exit' | 'visibility-hidden' | 'stage-resized' | 'orientation-change' | 'route-change' | 'renderer-error' | 'unmount'`

See `src/features/game/domain/types.ts` for the complete definitions.

## 5. Clock abstraction

```ts
interface Clock {
  now(): number /* monotonic */;
  wallNow(): number;
  schedule(ms, cb): Cancel;
}
interface FrameScheduler {
  request(cb: (t) => void): Cancel;
}
```

- Deadlines use `now()` (performance.now in browsers). `Date.now()` only stamps records.
- The engine reads the clock itself on `submit` / `timeout`, so a submission is judged by the time it
  actually reaches the engine, not by what the UI countdown shows.
- Deadline timers may fire early: the engine refuses (`deadline-not-reached`) and the controller re-arms
  for the remainder. No epsilon is used.
- Tests use `ManualClock` (time moves only when advanced; can simulate early timers and stalls).

## 6. Renderer

```ts
interface Renderer {
  prepare(content): Promise<TargetSize>;
  play(plan): Playback;
  clear(): void;
  dispose(): void;
}
```

- Phase 2A implementation: DOM element inside a 1000×600 logical layer scaled with `transform: scale()`.
- `prepare` sets the text, waits for the target font (`document.fonts.load` + `ready`, capped at 2 s),
  then measures `offsetWidth/offsetHeight` in logical units. It runs during READY, so motion starts with a
  stable width.
- `play` samples `sampleMotion(plan, frameTime − t0)` on every rAF: position depends only on elapsed time
  (60/120/144 Hz and dropped frames all give the same speed). Completion requires the target to be fully
  off-stage. Diagnostics: frames, mean and max frame gap, actual travel time.
- After playback (or cancel) the target is hidden and its text cleared — the answer is not left in the DOM.
- A Canvas 2D renderer can implement the same interface later; none is built now.

## 7. Session lifecycle

| Event                            | Behaviour                                                                   |
| -------------------------------- | --------------------------------------------------------------------------- |
| Normal completion                | final answer → `commit()` saves once → feedback → `present()` → GAME_OVER   |
| Exit button                      | `interrupt('user-exit')` → INTERRUPTED, not saved                           |
| Retry / new start                | previous session abandoned & disposed, new session id and timers            |
| Route change / unmount           | hook cleanup → `controller.dispose('unmount')`; `pagehide` → `route-change` |
| Page hidden                      | `visibilitychange` → `interrupt('visibility-hidden')`                       |
| Stage width change / orientation | `reportStage` → `stage-policy` → `stage-resized` / `orientation-change`     |
| Address bar show/hide            | stage is width-bound and sized with `svh`, so no change is reported         |
| Renderer error                   | `renderer-error`                                                            |
| Already completed run            | any interruption presents the saved result instead (never downgraded)       |
| Stale callbacks                  | every timer is session-bound and dropped after dispose; ids are re-checked  |

Resources released on dispose: timers (`GameSession`), rAF (renderer playback), ResizeObserver and
matchMedia listener (stage), keyboard / visibility / pagehide listeners (hooks), store subscription.
React Strict Mode: the session starts on a 0 ms timer that the discarded first effect pass cancels, so
only one session is created (covered by a test).

## 8. Storage schema

```json
// localStorage["motion-eye:records"]
{ "version": 1, "records": [GameRecord, …] }   // newest first, max 200
```

| Situation                           | Behaviour                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| Invalid JSON / wrong shape          | `corrupted`; raw value copied to `motion-eye:records:corrupted:<ts>`; rebuilt on next save |
| Invalid individual entries          | dropped on read, valid ones kept                                                           |
| Unknown newer version               | read-only: saving is refused (`unknown-version`) to protect newer data                     |
| Storage unavailable / SecurityError | `unavailable`                                                                              |
| Quota exceeded                      | `quota-exceeded`                                                                           |
| Duplicate session id                | `duplicate` (idempotent)                                                                   |
| Debug session                       | `skipped-debug` (never written)                                                            |
| Interrupted session                 | never offered to the repository                                                            |

Save failures are shown on the result screen.

## 9. Debug panel & test harness

- Debug panel: `next dev` only. Every non-dev build aliases `#debug-panel` to an empty component
  (`next.config.ts` → `turbopack.resolveAlias`), so the panel code is not in production bundles
  (verified by searching `.next/static`).
- Debug sessions (`isDebug: true`) are never stored; the engine refuses debug-only operations otherwise.
- Test harness: `/play?level=&seed=&lives=&content=` creates a debug session when
  `NODE_ENV !== 'production'` or `NEXT_PUBLIC_ENABLE_TEST_HARNESS=true` (E2E build only).

## 10. Testing strategy

| Level          | Tooling                                                                  | Focus                                                                              |
| -------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Domain unit    | Vitest (node env)                                                        | rules, difficulty, scoring, RNG, generator quality (21,000 sets), deadlines, races |
| Application    | Vitest + jsdom + ManualClock + real DOM renderer                         | flow, lifecycle, stale callbacks, persistence                                      |
| Infrastructure | Vitest + jsdom                                                           | renderer timing at 60/120/144 Hz, cleanup; storage failure modes                   |
| Components     | React Testing Library                                                    | answer panel, number pad, keyboard, Strict Mode                                    |
| E2E            | Playwright (desktop 1440×900, mobile 390×844) against a production build | the 12 core flows                                                                  |

E2E never uses a debug API to learn answers: it reads the number while it moves, as a player does.

## 11. Known technical limitations

- Docker images and the CI workflow were **not executed** in the development environment (no registry
  access); they are validated by `docker compose config` only. See TEST_REPORT.md.
- E2E covered Chromium only (desktop + Pixel-class mobile emulation); WebKit/Firefox not yet.
- Real 120/144 Hz hardware was not available; refresh-rate behaviour is verified with simulated frame series.
- Noto Sans TC is not bundled; CJK text uses system fonts in Phase 2A (numbers use bundled JetBrains Mono).
- Hot reload inside Docker on macOS/Windows bind mounts may need polling; untested here.
- `eslint-config-next` peer ranges lag ESLint 10 (see §1).
