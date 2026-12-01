# Practice Mode specification (Phase 2C)

> Practice uses custom, **untested** difficulty combinations. Nothing here is a balanced game mode or a
> GBS change. Classic rules (`docs/GAME_BALANCE.md`) are unchanged.

## 1. Policy

| Item                         | Classic                       | Practice                                   |
| ---------------------------- | ----------------------------- | ------------------------------------------ |
| Lives                        | 3                             | none (never lost)                          |
| Difficulty                   | rises with correct answers    | fixed, chosen by the player                |
| Answer time                  | 5 s choice / 8 s typed        | off, standard (5 s / 8 s) or custom 2–15 s |
| Pause                        | not allowed                   | allowed (manual + automatic)               |
| Score / combo multiplier     | yes                           | no score; streak shown only                |
| Official best / career stats | recorded                      | never                                      |
| Leaderboard eligibility      | future (server-verified only) | never                                      |
| End                          | lives reach 0                 | round limit reached, or the player ends it |

Architecture: **one `GameEngine`**. `GameConfig.mode` selects a Mode Policy
(`domain/mode-policy.ts`): `classicPolicy` (GBS v0.1 table, level-up, lives, points) or
`practicePolicy(config)` (fixed `QuestionSpec`, no lives, no level-up, no points, round limit, can pause,
can finish early). Question generation, answer validation (full length, leading zeros), the renderer,
clock, stage observation and session lifecycle are shared. The target still appears once and answers
open only after it has fully left.

## 2. PracticeConfig (`domain/practice.ts`, version 1)

| Field                 | Values                                                     | Default    |
| --------------------- | ---------------------------------------------------------- | ---------- |
| `contentType`         | `number`                                                   | `number`   |
| `baseDurationMs`      | 480–3000, step 10                                          | 1530       |
| `digits`              | 2–8                                                        | 3          |
| `direction`           | `ltr` · `rtl` · `random`                                   | `ltr`      |
| `height`              | `center` · `random`                                        | `center`   |
| `answerMode`          | `choice` · `input`                                         | `choice`   |
| `timer`               | `off` · `standard` · `custom`                              | `standard` |
| `customAnswerSeconds` | 2–15                                                       | 8          |
| `roundLimit`          | 10 · 20 · 50 · `null` (unlimited)                          | 20         |
| `sourceLevel`         | Classic level it was loaded from, or `null` (display only) | `null`     |

`validatePracticeConfig(raw)` never throws: numbers are rounded and clamped, unknown enums and
non-numbers fall back to the default, so a config can never cause an infinite wait (except the
explicit "timer off", which has no deadline by design), an invalid speed or a renderer error.

Timer: `off` → `answerTimeMs = Infinity` (the engine's deadline is never reached; the controller never
arms a timer for a non-finite deadline; the UI shows "No time limit"). `standard` → Classic's 5 s / 8 s
by answer mode. `custom` → seconds × 1000.

Presets (practice combinations, not Classic levels): Beginner 2 digits / 2400 ms / choice ·
Intermediate 3 / 1130 / choice · Advanced 4 / 970 / input · Expert 6 / 620 / input · Extreme 8 / 480 /
input. Classic level presets (Lv.6, 7, 10, 15, 21) call `getDifficulty(level)` — no second table.

## 3. Gameplay and statistics

- Countdown 3·2·1 at the start (and after each resume), fixation 800–1500 ms, one pass, answer window.
- No lives lost, level fixed, `pointsAwarded = 0`, combo = current streak, `maxCombo` = longest streak.
- Choice options keep R1–R4 at 2–8 digits (tested); typed answers need every digit.
- HUD: Practice badge, rounds done / limit, accuracy, streak, speed (base time) and length, Pause and
  End buttons. No Classic score, level, lives or best.

**Average answer time** = mean of `responseMs` over answers the player **submitted** (correct + wrong),
measured from the moment the answer window opened to the submission. Time-outs are not submissions:
they are excluded from the average and reported separately. `null` (shown as "—") when nothing was
submitted. **Accuracy** = correct / rounds (0 → "—", never NaN).

## 4. Pause / resume lifecycle

Triggers: Pause button, `Esc` or `P`, page hidden, an effective stage resize, an orientation change
(the Classic interruption policy is unchanged — those events still _interrupt_ Classic runs).

On pause (`GameController.pause` → `GameEngine.pause`):

1. every pending session timer (countdown, fixation, deadline, feedback) and the playback are cancelled;
2. the renderer clears the target — nothing stays readable;
3. an unsettled question (READY / PLAYING / ANSWERING) is **voided**: not wrong, not a time-out, not a
   completed round, accuracy unaffected; stale operations on it are refused;
4. a settled question (FEEDBACK) stays settled — never rolled back or counted twice;
5. a modal Pause dialog (Resume / End practice) is shown; game shortcuts are off.

On resume: a new 3·2·1 countdown → a **new** question. The current stage size becomes the new baseline
(that is usually why the session paused).

### 4.1 Round attempts (Review P1-03)

Pause / resume keeps the SAME session, so "is this the current session?" cannot tell a late callback of
a voided round from the current one. Every round therefore runs as a **round attempt** — session +
generation + question id (+ the renderer for renderer callbacks). Start, pause, resume, finish,
interrupt, restart, dispose, presentation and each new round bump the generation. Countdown, mode-switch
notice, fixation, prepare resolve / reject, playback completion / cancel / error, answer deadline and
feedback callbacks check the attempt and the phase **before any side effect** (renderer, playback
reference, snapshot, motion diagnostics, error handling). Only a failure of the current attempt is a
`renderer-error`.

- **Playback ownership:** `GameSession.clearPlaybackIfCurrent(p)` — a late outcome of an older playback
  can never clear or replace a newer playback; pause still cancels the current one.
- **Renderer:** a prepare that resumes after a newer prepare / clear / session is stale and rejects
  without touching the DOM, the font state or the measurement (`prepareToken`).
- **Renderer remount:** a callback from a replaced renderer is ignored; the round that lost its renderer
  is voided (practice pauses with `stage-resized`; Classic stops with `renderer-error` as before).
- **Countdown label:** the practice countdown says "Practice" and shows no level.

**Effective practice time** = (end − start) − Σ paused intervals. Countdowns after a resume count as
active time. `pausedMs` is reported separately.

## 5. Result and storage

Result: config line, rounds, correct, wrong (time-ups excluded), time-ups, accuracy, longest streak,
average answer time (+ number of submissions), effective time (+ paused time), Practise again (same
config), Change settings, Home. Never shows a Classic score or "new personal best".

Storage (`infrastructure/storage/practice-repository.ts`):

- `motion-eye:practice:config` — `{ version: 1, config }` (last used config; in-memory fallback when
  storage is blocked).
- `motion-eye:practice:history` — `{ version: 1, sessions[≤100] }`, newest first, deduped by id,
  aggregate numbers only (no per-question answers or contents). Damaged history → verified backup
  `motion-eye:practice:history:corrupted:<ts>` before it is replaced; newer versions are read-only.
- Sessions with zero rounds are not stored.

Isolation: practice summaries go only to the practice repository (the controller routes by mode); the
Classic repository and `validateRecord` also reject `mode !== 'classic'`. Practice never reads or writes
`motion-eye:records`, lifetime stats or ruleset bests. Classic Schema V2 is unchanged.

## 6. Tests

`domain/__tests__/practice.test.ts` (validation, presets, level presets, fixed difficulty, directions /
heights, R1–R4 at 2–8 digits, leading zeros, no lives / level-up / points, round limit, timers,
pause voiding, no rollback, effective time, finish, Classic cannot pause, summary averages) ·
`application/__tests__/practice-controller.test.ts` (lifecycle, isolation, auto-pause, untimed,
stale callbacks, restart) · `data/__tests__/local-data.test.ts` (practice storage) ·
`tests/e2e/phase-2c.spec.ts` (setup, choice, typed, untimed, pause / resume, fixed rounds, unlimited,
isolation, mobile 8 digits).
