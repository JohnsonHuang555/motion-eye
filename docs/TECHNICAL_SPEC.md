# Technical Specification — Phase 2A–2C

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
- **ESLint 10** (review P2-04): `eslint-config-next` officially supports ESLint 10 since 16.4.0 (Next.js
  docs, `03-api-reference/05-config/03-eslint.md`), while every `eslint@9` release is marked deprecated
  on npm ("no longer supported"). The docs also state that some bundled plugins do not list ESLint 10
  in their peer ranges yet: `eslint-plugin-react@7.37.5` (`^9.7`), `eslint-plugin-import@2.32.0` (`^9`)
  and `eslint-plugin-jsx-a11y@6.10.2` (`^9`) — all latest releases. The earlier `peerDependencyRules`
  override that hid these warnings was **removed**; `pnpm install` now reports them honestly. Rules of
  all three plugins were verified to execute under ESLint 10 (`react/jsx-key`,
  `import/no-anonymous-default-export`, `jsx-a11y/alt-text`, `react-hooks/rules-of-hooks`). All other
  peer ranges are satisfied (Next 16.4.6 ↔ React 19.3, RTL 16.3 ↔ React 19 / DOM 10, typescript-eslint
  8.74 ↔ TS < 6.1 / ESLint 10, Vitest 5.1 ↔ Vite 8 / Node ≥ 24, jest-dom 8 ↔ Vitest 5, Playwright 1.65
  ↔ Next ≥ 1.51). Re-check when the plugins publish ESLint 10 ranges.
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
  beginSession(): void; // per-session preparation (target font) — called at start()
  prepare(content): Promise<TargetSize>;
  play(plan): Playback;
  clear(): void;
  dispose(): void;
}
```

- Phase 2A implementation: DOM element inside a 1000×600 logical layer scaled with `transform: scale()`.
- **Target Font Policy** (`renderer/target-font.ts`, review P2-02): `beginSession()` (called at
  `start()`, i.e. during the countdown) decides once per session between `primary` (bundled
  JetBrains Mono loaded) and `fallback` (load failed or not finished within 2 s). The fallback is an
  explicit stack **without** the primary family, so a late load can never swap the glyphs mid-flight;
  the choice stays fixed for the whole session and the next session may use the primary font. The
  timeout is always released; decisions of an older session or a disposed renderer are ignored
  (generation check → `prepare` rejects, the controller ignores it for stale sessions).
- `prepare` sets the text, applies the session font, then measures `offsetWidth/offsetHeight` in
  logical units. It runs during READY, so motion starts with a stable width.
- `play` samples `sampleMotion(plan, frameTime − t0)` on every rAF: position depends only on elapsed time
  (60/120/144 Hz and dropped frames all give the same speed). Completion requires the target to be fully
  off-stage. Diagnostics (P2-01): painted frames (incl. the first), max/mean gap between painted frames
  (the delay before the first frame is not a gap), actual travel time, font choice. Frame timestamps are
  treated as monotonic (no negative gaps, no backwards motion); a cancelled pass reports nothing.
  Diagnostics reach React only once per pass (snapshot), never per frame. No rule uses them in Phase 2A
  (a ranked frame-quality policy is a later phase).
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
Stage observation lifecycle (review P1-03):

- _Latest observation_ — last size reported by the currently mounted stage (cleared when it unmounts).
- _Session baseline_ — taken from the latest observation at `start()`; when the stage mounts after the
  session, its first observation becomes the baseline. No new ResizeObserver callback is required.
- Every observation is compared with the baseline (not with the previous one), so many small changes
  that add up to more than max(24 px, 3 %) are detected.
- _Stage mount identity_ — `attachStage()` returns a handle; only the latest mounted stage may report,
  detached stages are ignored and their size is never reused. An observation made before the
  controller exists (child effects run before the parent's) is handed over when it is created.

React Strict Mode: the session starts on a 0 ms timer that the discarded first effect pass cancels, so
only one session is created (covered by a test).

## 8. Storage schema (V2)

```jsonc
// localStorage["motion-eye:records"] — ONE payload, written with ONE setItem (no partial writes)
{
  "version": 2,                         // schema version
  "meta": { "appVersion": "0.2.0", "updatedAt": 1764500000000, "migratedFrom": 1 },
  "records": [GameRecord, …],           // recent runs, newest first, max 200
  "lifetimeStats": LifetimeStats,       // career totals — never derived from `records`
  "rulesetBests": { "gbs-0.1": RulesetBest, … },
  "recentSessionIds": ["…", …],         // idempotency ledger, last 1000 saved runs
  "quarantine": [{ "reason", "at", "value" }, …]   // invalid entries, max 50
}
```

`LifetimeStats`: totalGames, totalCorrect, totalWrong (incl. time-outs), totalTimeout, totalAnswered,
totalPlaytimeMs, bestScore, highestPassedLevel, maxCombo, fastestSuccessfulBaseDurationMs,
first/lastCompletedAt. `RulesetBest`: games, bestScore (+ session id, time), highestPassedLevel,
maxCombo, fastest base duration — per ruleset. Pure rules live in `domain/records.ts`.

Three versions are kept apart: **schema** (`version`), **ruleset** (`rulesetVersion` on each record and
best) and **app** (`meta.appVersion`). Record validation is structural and ruleset-agnostic.

| Situation                                                 | Behaviour                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Normal save                                               | record prepended (≤ 200), lifetime + ruleset best updated, id added to the ledger                                                                                                                                                                                                                                              |
| Best record pruned from `records`                         | lifetime/ruleset bests unaffected                                                                                                                                                                                                                                                                                              |
| Duplicate session id (recent records or ledger)           | `duplicate`, nothing counted                                                                                                                                                                                                                                                                                                   |
| Debug session                                             | `skipped-debug`, nothing written                                                                                                                                                                                                                                                                                               |
| Interrupted session                                       | never offered to the repository                                                                                                                                                                                                                                                                                                |
| V1 payload                                                | migrated in memory: valid records kept, statistics rebuilt from them (deduplicated), invalid entries quarantined; persisted by the next successful save. A failed write leaves V1 untouched. Records V1 had already pruned cannot be recovered — totals only cover what still existed.                                         |
| Invalid entries inside a V2 payload                       | moved to `quarantine` on the next save (overflow > 50 is first copied to `motion-eye:records:quarantine:<ts>`, verified)                                                                                                                                                                                                       |
| Invalid JSON / broken structure / inconsistent statistics | `corrupted`. Queries show a salvaged view (valid records). On save the raw value is copied to a new `motion-eye:records:corrupted:<ts>:<id>` key and **read back**; only then is the recovered payload written. If the backup fails: `backup-failed`, original untouched. Validation and lower bounds: `LOCAL_DATA_SPEC.md` §7 |
| Unknown newer schema version                              | read-only (`unknown-version`); never overwritten                                                                                                                                                                                                                                                                               |
| Storage unavailable / SecurityError                       | `unavailable`                                                                                                                                                                                                                                                                                                                  |
| Quota exceeded                                            | `quota-exceeded`; previous payload unchanged                                                                                                                                                                                                                                                                                   |

Idempotency scope and cost: a session id is a duplicate if it is in the recent records or in the ledger
of the last 1000 saved ids (32 hex chars ≈ 35 KB). A re-submission older than 1000 runs would be
accepted again — real duplicates come from the same in-memory session within seconds, and the controller
commits once per session, so a bounded window was chosen over storing all history.

Validation (records): non-negative integers for score/counts/combo/levels, reachedLevel ≥ 1,
accuracy ∈ [0,1] and equal to correct/answered (± 1e-6), durations non-negative, base/actual travel
positive or null, finite epoch timestamps with completedAt ≥ startedAt, totalAnswered = correct + wrong,
timeout ≤ wrong, maxCombo ≤ correct, highestPassedLevel ≤ reachedLevel, no fastest time or passed level
without a correct answer. GBS-specific numbers (level caps, digit counts, score formula) are not checked.
Lifetime statistics have equivalent consistency checks; the sum of `rulesetBests[*].games` must equal
`totalGames` and no record may beat `bestScore`.

Save results are shown on the result screen; a failed save never hides the result.

## 9. Debug panel & test harness

- Debug panel: `next dev` only. Every non-dev build aliases `#debug-panel` to an empty component
  (`next.config.ts` → `turbopack.resolveAlias`), so the panel code is not in production bundles
  (verified by searching `.next/static`).
- Debug sessions (`isDebug: true`) are never stored; the engine refuses debug-only operations otherwise.
- Test harness: `/play?level=&seed=&lives=&content=` creates a debug session when
  `NODE_ENV !== 'production'` or `NEXT_PUBLIC_ENABLE_TEST_HARNESS=true` (E2E build only).
- Layout fixture (Phase 2B review): `/dev/layout-fixture?score=&level=&combo=&lives=&digits=&input=&view=result`
  renders the real play layout from a **static snapshot** (no controller, engine, repository or
  storage; commands are no-ops) so extreme values can be checked. Same switch as the harness; any other
  build returns 404 (verified: `curl` → 404 on a plain `pnpm build`, fixture code absent from
  `.next/static`).

## 10. Testing strategy

| Level          | Tooling                                                                  | Focus                                                                              |
| -------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Domain unit    | Vitest (node env)                                                        | rules, difficulty, scoring, RNG, generator quality (21,000 sets), deadlines, races |
| Application    | Vitest + jsdom + ManualClock + real DOM renderer                         | flow, lifecycle, stale callbacks, persistence                                      |
| Infrastructure | Vitest + jsdom                                                           | renderer timing at 60/120/144 Hz, cleanup; storage failure modes                   |
| Components     | React Testing Library                                                    | answer panel, number pad, keyboard, Strict Mode                                    |
| E2E            | Playwright (desktop 1440×900, mobile 390×844) against a production build | the 12 core flows                                                                  |

E2E never uses a debug API to learn answers: it reads the number while it moves, as a player does.

## 11. Presentation layer (Phase 2B)

### Routes

| Route          | Page                                                     | Notes                                                                 |
| -------------- | -------------------------------------------------------- | --------------------------------------------------------------------- |
| `/`            | Home (`features/home`)                                   | personal best of the current ruleset, speed track, modes, Coming Soon |
| `/play/select` | Game selection (`features/selection`)                    | only Number Rush · Classic launches                                   |
| `/tutorial`    | Tutorial (`features/onboarding`)                         | isolated, see below                                                   |
| `/play`        | Classic run (`features/game/components/game-screen.tsx`) | starts a run directly (links, tests, harness)                         |

All routes are rendered dynamically because the root layout reads the locale cookie.

### UI architecture

- **`src/ui`:** design-system primitives (`docs/DESIGN_SYSTEM.md`).
- **`src/site`:** site chrome (header, footer, language switcher).
- **Game components:** read only the controller snapshot (`useGameSnapshot`) and a
  **presentation store** (`stores/presentation-store.ts`). The presentation store holds:
  - the stored best at the start of the run;
  - the visual milestones already shown;
  - a dev-only "preview save failed" flag.

  It contains no rules: score, lives, level and combo come from the engine snapshot, and the combo
  multiplier from `domain/scoring.ts`.

- **Pure presentation logic, unit-tested:**
  - `presentation/milestones.ts` (combo 5/10/20/30, speed ≤ 1.0/0.8/0.6 s, new best once per run);
  - `presentation/result-model.ts` (score curve, best state).
- **Controller snapshot extension (minimal):** `answerLog`, available only in COMPLETED / GAME_OVER, for
  the result chart. Covered by a controller test. No domain change.
- **Keyboard (Phase 2B review P1-01):** `useGameKeyboard(store, commands, isBlocked)` +
  `hooks/keyboard-policy.ts` (`mayHandleShortcut`). A game shortcut is ignored when the event is
  `defaultPrevented`, composing (`isComposing` / keyCode 229), has Ctrl/Meta/Alt, is an auto-repeat
  (except Backspace), targets an editable element (input/textarea/select/contenteditable), or a modal
  dialog is open. **Enter** submits only a complete typed answer and only when focus is not on an
  interactive element — a focused button keeps its native Enter/Space activation (Exit opens the dialog,
  Clear clears, a keypad key types, Confirm submits once). Digits, Backspace, Delete and 1–4 keep
  working while focus is on a game button (mouse/touch then keyboard). `preventDefault` only when a
  shortcut was handled. Focus outlines are untouched. The result screen's `R` and the tutorial's 1–4
  use the same policy. While the exit dialog is open, shortcuts are disabled; time is never paused.
- **Stage semantics (P1-02):** `StageFrame` is a labelled `<section>` (region), not `role="img"`, so
  the tutorial card, overlays (`role=status`) and their buttons stay in the accessibility tree. Corner
  ticks, the fixation mark and the moving target are `aria-hidden`. The countdown and HUD values are
  exposed as `sr-only` text (no `aria-label` on generic elements); the answer timer is `role=timer`
  (not live) so it is never announced per frame.
- **READY sub-stage (P2-04, TD-04):** `snapshot.readyStage` = `notice | fixation | null`. On the first
  typed question after choice mode the controller shows the notice for `MODE_SWITCH_NOTICE_MS` (2500),
  then a separate fixation period of `READY_MIN..READY_MAX` (800–1500), then PLAYING. Still one engine
  phase (READY), one timing draw per READY (the fixation length, drawn at the same point as before),
  both timers bound to the session and re-checked against the question id. `modeSwitchNotice` keeps its
  meaning ("this READY starts with the notice").

### Layout contract (stage stability)

The stage's displayed size is a function of the viewport only:

- **Desktop / tablet:** grid rows `[HUD 56 px | stage | answer area 252 px (220 px when height ≤ 700)]`.
  The stage is `min(100cqw, 100cqh·5/3)` inside a `container-type: size` cell.
- **`phone`** (portrait, < 600 px): `[HUD 44 | stage = full width (5:3) | answers ≥ 330 px]`.
- **`land-short`** (landscape, height ≤ 500): HUD across the top, then stage | answer panel
  `min(340 px, 48 %)`.

Height: the play and tutorial layouts use `h-svh` (small viewport). Landscape stages are
height-bound, so `dvh` would resize them when a mobile toolbar shows/hides and could trip the
`stage-resized` interruption mid-run (P2-03). Portrait phones are width-bound and keep `min-h-dvh`.
Real-device confirmation is NOT RUN (TD-06).

The answer area is a fixed box and its content changes with the phase. The HUD has a fixed height and
uses `nowrap` text. Large numbers (P2-02): the HUD score / best use `Translator.compact` — the full
grouped number below 1,000,000 (below 100,000 on `phone` / `land-short`), otherwise a compact form
that truncates (1,259,999 → "1.25M" / "125萬"); the full value is always in screen-reader text. The
result screen always shows the full score; its font size shrinks only when the number would not fit
the column (`min(clamp(64px,9vw,112px), 100cqi / (0.6 × length))`). On `land-short` the combo
multiplier pill and the "last life" word move to screen-reader text (icons remain). Phase or language changes therefore cannot resize the stage, and the Phase 2A
resize policy is unchanged. E2E test 21–22 checks both points.

### i18n

- `src/i18n`: flat typed catalogues. `zh-TW` is the reference; `en` is typed as `Record<MessageKey, string>`.
- Parameters use `{param}` interpolation.
- `Intl.NumberFormat` handles numbers, percentages, seconds and durations.
- The locale is stored in the cookie `motion-eye-locale` and read by the root layout (`<html lang>` and
  metadata), so there is no flash on load.
- `I18nProvider.setLocale` re-renders text only: no navigation, no session restart, no record change.
- Answers are passed through as raw ASCII digits.
- No language control is shown during an active run; the HUD is immersive.

### Tutorial isolation

`TutorialScreen` reuses the following Phase 2A pieces:

- the DOM renderer and Target Font Policy;
- `planMotion` (base duration 3000 ms — tutorial pacing, not a game rule);
- `generateNumberContent` / `generateChoiceOptions`, with its own random source.

Lifecycle (P2-01): each demo is an **attempt** with an id; only one can be live (a second Start is
ignored). Cancelling (skip, leave, unmount, Strict Mode remount) clears the fixation timer, cancels the
playback and clears the target; every async continuation checks it is still the live attempt, so stale
callbacks never touch state. A prepare failure or a non-completed playback shows an error card with
Retry and Skip (never stuck in "moving"). The renderer factory and fixation length are injectable
props used only by component tests.

It does not use `GameController`, `GameSession` or the engine. It never touches records, lifetime
stats, personal bests, seeds or lives. Progress is stored in `localStorage["motion-eye:tutorial"]` as
`{ version: 1, status: "completed" | "skipped", at }`. A completed status is never downgraded, and an
unknown version is read-only.

### Personal best presentation

- **Home and selection:** `personalBest(RULESET_VERSION)`. If there is none, show "尚無紀錄"; a score
  of 0 is a valid best.
- **Play:** the best at the start of the run is read once per session.
  - The HUD shows `max(best, score)`.
  - The "new best" chip appears once, only when a stored best exists and has been exceeded.
- **Result:**
  - "new best" only when the record was saved (or was a duplicate);
  - otherwise "higher than your best but not saved" (failed save or debug run);
  - otherwise the gap to the best.
- Nothing is written before the run completes.

## 12. Phase 2C — offline MVP

### Routes

| Route                 | Page                                        | Notes                                             |
| --------------------- | ------------------------------------------- | ------------------------------------------------- |
| `/practice`           | `features/practice/practice-setup-page.tsx` | config read after hydration (no SSR mismatch)     |
| `/practice/play`      | `GameScreen mode="practice"`                | same layout, practice HUD / pause dialog / result |
| `/profile`            | `features/profile/profile-page.tsx`         | overview                                          |
| `/history`            | `features/profile/history-page.tsx`         | `?view=practice` for practice history             |
| `/settings`           | `features/settings/settings-page.tsx`       | settings + local data                             |
| `/how-to-play`        | `features/help/how-to-play-page.tsx`        | numbers from `difficulty.ts` / `scoring.ts`       |
| `/dev/layout-fixture` | harness-only (404 otherwise)                | unchanged from 2B                                 |

### Mode Policy and practice engine

- `domain/mode-policy.ts`: `ModePolicy { questionSpec(level), levelAfter, usesLives, awardsPoints,
roundLimit, canPause, canFinishEarly }`. `classicPolicy` reproduces the GBS v0.1 decisions exactly
  (every Phase 2A/2B Classic test passes unchanged); `practicePolicy(config)` returns a fixed spec.
- `GameEngine` (one class): `policy` selected from `config.mode`; new phase
  `PAUSED { reason, pausedAt }` (practice only); `pause(reason)`, `resume()` (→ COUNTDOWN 3),
  `finish()` (→ COMPLETED, idempotent); `pausedMs`, `completedBy`; `AnswerResult.responseMs`
  (window opened → submission; `null` for time-outs). `gameDurationMs` excludes paused time.
  `DirectionRule` gained `rtl` via `PracticeDirectionRule` (Classic table unchanged).
- `GameController`: `start({ practice })`, `pause`, `resume`, `finishPractice`; `interrupt()` maps
  `visibility-hidden` / `stage-resized` / `orientation-change` to a pause for practice (Classic
  unchanged); pause cancels every session timer + playback (`GameSession.cancelPending`) and clears
  the target; resume re-baselines the stage. No deadline timer is armed for a non-finite deadline.
  Commit routes by mode: practice → `practiceRepository.save(PracticeSummary)`, Classic →
  `repository.save(result)`. Snapshot: `mode`, `practice { config, pauseReason, summary }`.
- `domain/practice.ts` (config, validation, presets), `domain/practice-summary.ts` (summary, average
  definition, validation). Details: `docs/PRACTICE_MODE_SPEC.md`.

### Storage, settings, data management

- TD-03 recovery and `health()` in `local-storage-repository.ts`; practice storage in
  `practice-repository.ts`; settings in `features/settings/settings-model.ts` + `settings-store.ts`
  (external store, document attributes, boot script); export / scoped clear in
  `features/data/local-data.ts` with a same-tab `motion-eye:data-changed` event. Details:
  `docs/LOCAL_DATA_SPEC.md`.
- Sound: `lib/audio.ts` (Web Audio synthesis, one context, created / resumed only in a user gesture by
  `SettingsRuntime` or the settings toggle); triggers decided purely in
  `hooks/use-feedback-effects.ts` (`feedbackEffects(prev, next)`): countdown digits, settled answers,
  level-up, game over / new best — never READY / PLAYING. Haptics: `lib/haptics.ts`.
- Reduced motion: CSS for `html[data-motion=reduced]` mirrors the `prefers-reduced-motion` block;
  JS decorations use `prefersReducedMotion()` (setting OR system). The renderer is not affected.
- High contrast: token overrides on `html[data-contrast=high]`, reset inside `[data-stage-standard]`
  (the stage), verified by E2E (stage background / border and target colour / font / size identical).

### Phase 2C Review Fixes (`docs/PHASE_2C_REVIEW_FIXES.md`)

- **Round attempts** (P1-03): `GameController` binds every async step to `{ session, generation,
questionId, renderer }`; start / pause / resume / finish / interrupt / dispose / presentation / each new
  round bump the generation; callbacks check attempt + phase before any side effect. Playback ownership
  via `GameSession.clearPlaybackIfCurrent`; the DOM renderer rejects stale prepares (`prepareToken`); a
  callback from a replaced renderer voids the round (practice → pause, Classic → `renderer-error`).
- **Storage** (P1-01 / P1-02 / P2-03): runtime validators for `meta`, the recovery note, quarantine and
  ledger (`validateMeta`, `validateRecoveryNote`, `validateQuarantinedEntry`, `isValidLedger`);
  `reconcileLifetime` + per-field ruleset-best lifting; merged, persistent recovery notes;
  `health().incomplete` also for `ok`; `backup-key.ts` (`<prefix><ts>:<id>`).
- **Data** (P2-01 / P2-02): `resetPracticeConfigMemory()` on practice clears; `buildExport()` returns
  `ExportOutcome` (success / partial / failed) through the validating repositories.
- **History** (P2-04): score sort starts with the current ruleset; cross-ruleset notice.

### Accessibility & keyboard (Phase 2B debts closed)

- TD-07: option names `"{value}, {spelled}, option {n}"`; key hint via CSS `content: attr(data-kbd)`
  (`components/option-label.tsx`), used by Classic, Practice and the tutorial.
- Held Enter on a focused game button is ignored after the first press (auto-repeat), so a keypad key
  cannot type repeatedly and Confirm cannot reach the next round.
- Tutorial: shares `mayHandleShortcut`; a cancelled fixation wait is settled (`attempt.wake`).
- Practice: `Esc` / `P` pause through the same keyboard policy; the pause dialog is modal.

## 12b. Phase 2D-1 — engineering hardening

- **Storage (Phase 2D-1 review, ADR-001 — replaces the Phase 2D-1 lock / write-sequence design)**:
  game documents live in IndexedDB `motion-eye-local` (`local-db.ts`: open with timeout + upgrade +
  one-time legacy migration, typed failures, one transaction per operation; `local-db-repository.ts`:
  `GameDataStore` with tickets, saves, clears, snapshots; `data-epoch.ts`: per-scope tokens). Every
  save / clear is one readwrite transaction and succeeds only on `complete`; open / transaction timeouts
  abort (`timeout`) or report `uncertain`. Preferences stay in localStorage. Details:
  `LOCAL_DATA_SPEC.md` §8, `INDEXEDDB_MIGRATION.md`.
- **Async save lifecycle**: the controller's sinks return promises; the ticket (possibly a promise) is
  taken at run start and handed to the save unchanged; `SaveStatus` gains `pending`; outcomes are applied
  only to their own session; restart never cancels a pending save; a personal best is confirmed only after
  `saved`. `StorageErrorKind`s added: `cleared`, `invalid-ticket`, `write-failed`, `timeout`, `uncertain`.
- **Reads / notifications**: `local-data-store.ts` (one readonly transaction per refresh:
  loading / ready / unavailable; newest read wins); `data-events.ts` (same-tab event +
  `BroadcastChannel('motion-eye:data')` after commit, scopes only; storage / focus / visibility fallback).
- **Snapshots**: `RecordRepository.snapshot(): RecordSnapshot` = `{ health, records, lifetimeStats,
rulesetBests, error, recoveryNote }` from one read / parse / validation / recovery evaluation; the older
  getters derive from it. Used by Profile, History, Home summary and export.
- **Export**: `historicalDataStatus` + `recovery` summary; Classic + practice from one readonly
  transaction, settings from localStorage; database unreadable ⇒ export fails.
- **Preferences**: settings writes merge only changed fields into the stored value; the practice setup
  coalesces writes (300 ms, flushed on start / page hide / unmount, dropped on clear / other-tab change);
  both reload on `storage` / `motion-eye:data-changed`; a missing practice config key loads the default.
- **Renderer diagnostics** (development / QA only): bounded frame-gap histogram, long-frame count
  (> 50 ms) and duration error (actual − planned) next to frames / mean / max gap. No per-frame logs, no
  remote tracking, no rule or penalty depends on them.
- **Frame-schedule simulation** (`frame-schedule.test.ts`, `pnpm test:frames`): fake frame scheduler at
  30 / 60 / 90 / 120 / 144 / 240 Hz, irregular intervals, a long gap, dropped frames, late and
  non-monotonic timestamps: position is a function of elapsed time only, one complete pass, answer window
  after the pass, no NaN / negative time, ≤ 2 snapshot publishes during motion. Algorithm evidence only.
- **Motion calibration** (`motion-calibration.spec.ts`): measured Chromium pass times vs
  `base × (1 + width / 1000)` for digits 2–8 and Lv.1 / 6 / 7 / 10 / 15 / 21 (`GAME_BALANCE_ANALYSIS.md` §1).
- **Balance analysis** (`features/game/analysis/*`, `pnpm balance:simulate`): real engine, hypothetical
  players, fixed seeds, no storage.
- **QA diagnostics** (`features/qa/*`): opt-in setting, snapshot-derived per-round rows in memory, CSV
  export (`HUMAN_PLAYTEST_GUIDE.md` §6).
- **Test harness**: `/dev/storage-harness` (404 in production, like `/dev/layout-fixture`) for the
  multi-tab E2E (real transactional store + fault variants: aborted transaction, held transaction,
  no IndexedDB, the pre-ADR two-transaction pattern); cross-browser smoke via
  `playwright.cross-browser.config.ts` incl. `tests/smoke/data-integrity.spec.ts`.

## 13. Known technical limitations

- Docker cannot run in the agent's development environment (no registry access); the Docker flows are
  verified by the GitHub Actions jobs `docker-dev`, `docker-prod` and `docker-e2e`. See TEST_REPORT.md.
- Full E2E runs on Chromium (desktop + Pixel-class emulation); Firefox / WebKit run the smoke subset incl.
  multi-tab data integrity (CI only — not installable in the agent environment).
- See `docs/TECHNICAL_DEBT.md` for tracked debt (cross-tab write race, corrupted-V2 recovery, notice timing).
- Real 120/144 Hz hardware was not available; refresh-rate behaviour is verified with simulated frame series.
- Noto Sans TC is not bundled; CJK text uses system fonts in Phase 2A (numbers use bundled JetBrains Mono).
- Hot reload inside Docker on macOS/Windows bind mounts may need polling; untested here.
- `eslint-config-next`'s bundled react/import/jsx-a11y plugins declare peers only up to ESLint 9 (see §1).
- The idempotency ledger is bounded (1000 runs).
