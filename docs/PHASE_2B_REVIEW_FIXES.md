# Phase 2B review fixes

- **Branch / PR:** `feat/phase-2b-game-ui` · PR #2 (same PR, not merged)
- **Base:** `d36abbf` (Phase 2B delivery)
- **Scope:** only the review items below. No new modes, rules, scoring, storage changes or Phase 2C work.
- **Legend:** PASS = executed and passed · NOT RUN = not executed (never reported as PASS).
- Screenshots in `docs/screenshots/phase-2b-review/` are **review captures, not approved baselines**.

| ID    | Review issue                                        | Status                             | Commit(s)                                                                                      |
| ----- | --------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| P1-01 | Global Enter hijacks focused controls               | Fixed                              | `fix: preserve native keyboard interactions during gameplay`                                   |
| P1-02 | Stage `role="img"` hides interactive children       | Fixed                              | `fix: correct stage accessibility semantics`, `fix: expose hud values as screen-reader text …` |
| P2-01 | Tutorial lifecycle (stale attempts, stuck "moving") | Fixed                              | `fix: harden tutorial lifecycle and cancellation`                                              |
| P2-02 | Mobile HUD overflow at high values                  | Fixed                              | `fix: prevent mobile hud overflow at high scores`                                              |
| P2-03 | `dvh` vs `svh`                                      | Low-risk fix; real devices NOT RUN | `fix: keep stage height stable across mobile toolbar changes` (TD-06 open)                     |
| P2-04 | Lv.7 notice covers the whole READY (TD-04)          | Fixed, TD-04 closed                | `fix: separate input mode notice from fixation period`                                         |
| P3-01 | Copy claims every level is faster                   | Fixed                              | `fix: correct localized game progression copy`                                                 |
| —     | Regression coverage (browser) / docs                | Done                               | `test: add phase 2b review regression coverage`, `docs: document phase 2b review fixes`        |

---

## P1-01 — Keyboard policy

- **Problem:** `useGameKeyboard` called `submitInput()` on every Enter keydown on `window`. With focus
  on Exit, Clear or a keypad key, Enter both ran the game shortcut and was swallowed
  (`preventDefault`), so the focused button's native activation was lost (Exit did not open the
  dialog; Clear submitted). IME composition, auto-repeat (held Enter), already-handled events and
  editable targets were not considered.
- **Root cause:** a global listener with no notion of event target, focus or event state; Enter was
  handled even when the answer was incomplete.
- **Fix:** `hooks/keyboard-policy.ts` → `mayHandleShortcut(e, kind)`. Ignore when `defaultPrevented`,
  `isComposing`/229, Ctrl/Meta/Alt, auto-repeat (except Backspace), editable target, or an open modal
  dialog. For Enter/Space (`kind: 'enter'`), also ignore when the target is an interactive element, so
  the button keeps its native action. Enter submits only a **complete** answer. Digits / Backspace /
  Delete / 1–4 still work with focus on a game button. `preventDefault()` only when handled. Same
  policy for the result screen's `R` and the tutorial's 1–4. No focus-outline change.
- **Files:** `src/features/game/hooks/keyboard-policy.ts` (new), `use-game-keyboard.ts`,
  `components/game-result.tsx`, `features/onboarding/tutorial-screen.tsx`.
- **Regression tests (written first; 7 of 17 failed on `d36abbf`):**
  `hooks/__tests__/use-game-keyboard.test.tsx` (17) — Enter submits a complete answer; incomplete not
  submitted and not swallowed; Enter on Exit opens the dialog; Enter on both Clear buttons clears;
  Enter + Space on a keypad key; Enter on Confirm submits once; mouse then keyboard; Tab / Shift+Tab;
  held Enter; IME + `defaultPrevented`; Ctrl / Meta / Alt; editable fields; 1–4 with focus on an option;
  dialog blocks shortcuts (Esc closes, then shortcuts work); nothing issued while the dialog is open.
  Browser: `tests/e2e/phase-2b-review.spec.ts` — keypad click + keyboard, Enter on focused Exit opens
  the dialog without submitting, Enter elsewhere submits once; Tab keeps a visible outline. The
  existing E2E "exit dialog never pauses the run" still proves the deadline keeps running.
- **Results:** PASS (unit + E2E).
- **Screenshot:** `desktop-input-answer.png`, `desktop-exit-dialog.png` (opened with Enter on Exit).
- **Limits:** keyboard tested in jsdom (user-event) and desktop Chromium only.

## P1-02 — Stage semantics

- **Problem:** `StageFrame` was `role="img"`. Children of an image are presentational, so the
  tutorial card (dialog + Start / Skip / Next), the feedback status and the notice were hidden from
  assistive technology or exposed inconsistently.
- **Root cause:** the stage was modelled as a picture, but it is a container.
- **Fix:** `<section aria-label="遊戲區域…">` (region). Ticks, fixation mark and target stay
  `aria-hidden`. Size classes and renderer untouched. A real-browser axe run then found
  `aria-label` on generic elements (score, combo, best, countdown, final score — `aria-prohibited-attr`);
  these now use `sr-only` text with the visible value `aria-hidden`. The answer timer stays
  `role=timer` (not live), so nothing is announced per frame. Feedback keeps `role=status
aria-live=assertive` and text (not colour only).
- **Files:** `components/stage-frame.tsx`, `game-hud.tsx`, `countdown-overlay.tsx`, `game-result.tsx`.
- **Regression tests:** `components/__tests__/stage-a11y.test.tsx` (8; 3 failed on the old
  `StageFrame`) — region with the same size classes; target / fixation / ticks hidden; target text not
  readable; tutorial Start / card dialog reachable by role + axe-core (jsdom, colour contrast off);
  Skip by keyboard; Next named after feedback; feedback status semantics; exit dialog focus in / trap /
  return + axe. Browser: `phase-2b-review.spec.ts` — region contains the Start button, no
  `img` named as the stage, axe-core (Chromium, all rules incl. contrast) 0 violations on `/tutorial`
  and on the game page (with one documented exception, TD-07).
- **Results:** PASS.
- **Open item:** TD-07 — option buttons are named "選項 1：5 8" while showing "58"
  (`label-content-name-mismatch`). Outside this review; documented, rule disabled only for that check.
- **Limits:** automated checks only. **No real screen-reader acceptance (NOT RUN).**

## P2-01 — Tutorial lifecycle

- **Problem:** the fixation wait was an un-cancellable `setTimeout`; playback was not cancelled on
  skip / leave / unmount; a second Start could start a second demo; a non-completed playback returned
  silently and left the screen in "moving"; a renderer error sent the user back to the intro with no
  explanation.
- **Root cause:** one run counter guarded state updates, but timers and playbacks were not owned by
  the attempt.
- **Fix:** an `Attempt { id, timer, playback, cancelled }`. Only one live attempt; Start while one is
  live is ignored. `cancelAttempt()` clears the timer, cancels the playback, clears the target; used by
  skip, leave, finish and unmount (Strict-Mode safe). Every continuation checks `live()`. Prepare
  failure, `error` or externally `cancelled` outcome → `error` step: message + **Retry** + Skip. The
  renderer factory and fixation length are injectable props for tests only. Still no GameSession and
  no records, stats, bests or seeds.
- **Files:** `features/onboarding/tutorial-screen.tsx`, i18n (`tutorial.error.*`, `tutorial.retry`).
- **Regression tests:** `onboarding/__tests__/tutorial-lifecycle.test.tsx` (13) — complete; skip during
  moving (playback cancelled, no timers); replay; leave during fixation (timer cleared, no late play);
  leave during moving (cancel); Exit button cancels; rapid double Start → one attempt; prepare error →
  message + Retry; playback error never stuck in "moving"; retry after an external cancel; stale
  callback after skip; Strict Mode; only `motion-eye:tutorial` written. Browser: double Start + skip
  mid-flight → no page errors, no records.
- **Results:** PASS.
- **Screenshot:** `tutorial-normal.png`, `tutorial-error-retry.png` (error induced in the real build by
  hiding the target so `prepare()` cannot measure it).

## P2-02 — Large numbers in the HUD

- **Problem:** with stress values the portrait HUD overlapped (combo into score) and short landscape
  pushed the score off-screen (to x = 700 px at 640 px wide); the result page overflowed by 6 px at
  360 px (stat cards, pre-existing).
- **Root cause:** full-length numbers in a fixed-height single-row HUD; `1fr auto 1fr` on
  `land-short`; stat grid columns sized by content.
- **Fix (no rule / score change, no cap):**
  - `Translator.compact(n, from)`: full grouped number below the threshold, else compact with
    truncation (never rounds up). Thresholds: 1,000,000 (wide HUD), 100,000 (`phone` / `land-short`,
    chosen with `useMediaQuery`, not per frame). Full value always in `sr-only` text.
  - HUD grid on `land-short` = `auto minmax(0,1fr) auto`; combo multiplier pill and the "last life"
    word become screen-reader text there; slightly smaller gaps on phones.
  - Result: final score always full; font shrinks only if it would not fit
    (`min(clamp(64px,9vw,112px), 100cqi / (0.6 × chars))`). Stat cards: equal columns, fluid value size.
  - Harness-only layout fixture `/dev/layout-fixture` (static snapshot; 404 in normal builds).
- **Files:** `i18n/translate.ts`, `lib/use-media-query.ts`, `components/game-hud.tsx`,
  `game-result.tsx`, `ui/stat-card.tsx`, `components/layout-fixture.tsx`,
  `app/dev/layout-fixture/page.tsx`, `game-screen.tsx` (exports `GameLayout`).
- **Regression tests:** `components/__tests__/hud-large-numbers.test.tsx` (14) — thresholds and
  truncation in zh-TW / en; the 5 stress rows × 2 locales; narrow HUD; result full score.
  `tests/e2e/hud-stress.spec.ts` (11) — 6 viewports (360×640, 390×844, 430×932, 640×360, 844×390,
  1440×900) × 5 stress rows × zh-TW / en: no horizontal overflow, no overlap between exit / lives /
  level / combo / score, all inside the viewport, full value in sr text, **stage box identical** to the
  0-score layout; result shows `99,999,999` unclipped at 360 / 390 / 640×360 / 1440 in both locales;
  fixture writes no player data.
- **Results:** PASS. Tightest case: 360×640, Lv.1000 + combo 1999 + "9990萬" — 3 px between combo and
  score.
- **Screenshots:** `mobile-360-hud-high.png`, `mobile-390-hud-high.png`, `mobile-640x360-hud-high.png`,
  `mobile-390-input-8-digits.png`, `mobile-360-result-large-score-{zh-TW,en}.png`.
- **Limits:** Chromium viewport emulation, not real phones.

## P2-03 — Dynamic viewport height

- **Analysis:** portrait phones are width-bound (stage = full width × 3/5), so a toolbar height change
  never changes the stage width. Desktop / `land-short` stages are `min(100cqw, 100cqh·5/3)`: on a
  landscape phone the stage is **height-bound**. With `h-dvh`, a toolbar show/hide changes the cell
  height by ~50–60 px → stage width by ~90 px → above the 24 px / 3 % tolerance →
  `stage-resized` interruption mid-run, plus a visibly resizing stage. This follows from the layout
  maths and the existing resize policy; it was **not** reproduced on a real device, and Chromium
  emulation cannot tell `dvh` from `svh` (both equal the emulated viewport).
- **Fix (low risk):** play and tutorial layouts use `h-svh` (small viewport: stable while the toolbar
  moves; equals `vh` on desktop; same browser support as `dvh`). Portrait keeps `min-h-dvh`.
  ResizeObserver, the stage baseline and the resize/orientation policy are unchanged (orientation
  change still interrupts — existing tests).
- **Files:** `components/game-screen.tsx`, `onboarding/tutorial-screen.tsx`, `vitest.config.ts`
  (`#debug-panel` alias so `GameLayout` can be rendered in tests).
- **Regression test:** `components/__tests__/viewport-units.test.tsx` (2) — CSS contract only.
- **Results:** unit PASS. **Real iOS / Android toolbar behaviour: NOT RUN** — acceptance steps in
  `docs/TECHNICAL_DEBT.md` (TD-06, Phase 2D). Playwright is not evidence for this item.

## P2-04 — Lv.7 notice and READY (TD-04)

- **Problem:** the notice stayed for 2500 ms + the random ready delay, and the fixation mark never
  appeared on the first typed question.
- **Root cause:** a single READY flag in the snapshot and one combined timer.
- **Fix:** controller-owned sub-stage `readyStage: 'notice' | 'fixation' | null`. With a notice:
  schedule 2500 ms → (still same session & question?) → `fixation`, publish → schedule the fixation
  length → PLAYING. The fixation length is the same single `timingRandom.int(READY_MIN, READY_MAX)`
  draw at the same point as before (no extra RNG draw). Same engine phase, ids, deadline and stale
  guards; no second state machine; no GBS / ruleset change. UI: notice when `readyStage === 'notice'`,
  fixation mark + input hint when `fixation`.
- **Files:** `application/game-controller.ts`, `components/ready-overlay.tsx`, `game-stage.tsx`,
  `answer-area.tsx`.
- **Regression tests:** `application/__tests__/ready-notice.test.ts` (8; 6 failed on
  `d36abbf`) — Lv.6 → Lv.7 notice stage; exactly 2500 ms; separate fixation afterwards (target hidden);
  fixation 800–1500 ms for 5 seeds, then PLAYING; 8 s deadline from the target's exit; hidden tab
  during the notice interrupts and the old timer does nothing; exit during the notice; restart after
  exit unaffected by the old timer; ordinary READY has only `fixation`. Component: notice gone in the
  fixation stage. Browser: notice ≈ 2.5 s, then READY with fixation visible, then PLAYING, input mode.
  Stage size unchanged — existing E2E 21 (Lv.6 → Lv.7 stage box) still PASS.
- **Results:** PASS. **TD-04 closed.**
- **Screenshots:** `desktop-lv7-notice.png`, `desktop-mode-switch-ready.png`.

## P3-01 — Copy

- **Problem:** home said every two correct answers make it faster (zh 「速度就再快一級」, en "it gets
  faster"); the tutorial and the content description implied the same. Not every level is faster
  (some add digits or switch answer mode).
- **Fix:** `home.lede` set to the requested zh / en text; `content.number.desc` and
  `tutorial.lives.text` now say difficulty rises progressively; README lede aligned. Checked and kept:
  tutorial intro, selection, countdown tips, level-up chip (states the actual level / digits / time),
  slogan, the "not a medical assessment" notices.
- **Files:** `i18n/messages/zh-TW.ts`, `en.ts`, `README.md`.
- **Regression tests:** `i18n/__tests__/translate.test.ts` (+2) — exact lede in both languages; no
  catalogue entry promises "faster each level".
- **Results:** PASS. Visible in the refreshed `docs/screenshots/phase-2b/*home*.png`.

---

## Verification (local, final commit)

| Command                                             | Result                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                    | PASS                                                                                        |
| `pnpm format:check` / `lint` / `typecheck`          | PASS                                                                                        |
| `pnpm test`                                         | PASS 322 / 322 (29 files; 257 before + 65 new)                                              |
| `pnpm test:quality` (21,000 sets)                   | PASS — R1–R4 0, R5 99.71 %, fallbacks 0                                                     |
| `pnpm build` (no harness)                           | PASS — `/dev/layout-fixture` → 404; debug panel and fixture code absent from `.next/static` |
| `pnpm test:e2e`                                     | PASS 38 / 38 (22 before + 16 new)                                                           |
| `pnpm screenshots`                                  | PASS — 34 Phase 2B captures refreshed + 12 review captures                                  |
| CI (5 jobs incl. Docker)                            | see PR #2 (run on the final commit)                                                         |
| Real iOS / Android, WebKit, Firefox, screen readers | **NOT RUN**                                                                                 |

## Open items

- TD-01, TD-03, TD-05 unchanged. TD-02 fixed (2B). TD-04 fixed here.
- TD-06 (new): real-device toolbar acceptance — Phase 2D.
- TD-07 (new): option accessible name vs visible text.
