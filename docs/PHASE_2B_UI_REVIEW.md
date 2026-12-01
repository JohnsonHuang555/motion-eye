# Phase 2B — UI review: Prototype V1.1 vs. the Next.js implementation

## Sources

- **Reference:** captures of the Prototype V1.1 HTML prototype, compressed copies in
  `docs/screenshots/prototype-v1.1/`.
- **Implementation:** screenshots taken from the running production build with `pnpm screenshots` (see
  "Visual regression" below), in `docs/screenshots/phase-2b/{desktop,mobile,en}/`.
- **Rules:** where the prototype and the Phase 2A rules differ, the Phase 2A rules are kept. Every such
  case is listed in `docs/PROTOTYPE_MAPPING.md` §3.

Status legend:

- **Match** — same structure, tokens and behaviour.
- **Adapted** — intentional difference, with the reason given.
- **Open** — not done yet.

## 1. Home

| Reference                                        | Implementation                             |
| ------------------------------------------------ | ------------------------------------------ |
| ![](screenshots/prototype-v1.1/desktop-home.png) | ![](screenshots/phase-2b/desktop/home.png) |

**Match:**

- Bilingual hero title, mono slogan, lede.
- XL primary call to action.
- Personal-best card.
- Three-lane speed track: Lv.1, Lv.8 and Lv.15 at real speed, with the dashed centre gate.
- Mode strip, three-step explainer, footer.

**Adapted:**

- **Secondary call to action:** Practice → **Tutorial**. Practice is Phase 2C.
- **Leaderboard, daily and season panels:** in the prototype they showed mock players, mock RP and a
  mock ranking. They are now **Coming Soon cards with no data**.
- **Personal best:** the **current ruleset's** best. If there is none it says "尚無紀錄", and 0 is a
  valid best.
- **Header nav:** only Home, Play and Tutorial are live; the rest are marked "即將推出".
- **Header controls:** no settings or avatar in the header (no settings or profile in 2B).

**Responsive:** the mobile layout (`mobile/home.png`) stacks the personal-best card under the hero and
adds the bottom tab bar from the prototype's `.tabbar`.

## 2. Game selection

| Reference                                         | Implementation                                       |
| ------------------------------------------------- | ---------------------------------------------------- |
| ![](screenshots/prototype-v1.1/desktop-modes.png) | ![](screenshots/phase-2b/desktop/game-selection.png) |

**Match:**

- Step 1: four content cards.
- Step 2: five challenge rows with time and best.
- Sticky launch bar with the current selection.

**Adapted:**

- Only Number Rush + Classic can start. Practice (2C), Time Attack, Survival and Daily show **Coming Soon**
  and the launch button turns into a disabled "Coming Soon" button. The E2E tests check that no
  navigation happens.
- The prototype's "Full product preview" toggle is removed.

## 3. Tutorial

Implementation: `desktop/tutorial.png`, `mobile/tutorial.png`.

**Match:**

- Intro card ("目標只會出現一次", slowed target, not recorded).
- Fixation hint, one slow two-digit target, four options, correct/wrong result.
- Step dots and a skip button in the header.

**Adapted:** the prototype had one outro card. This version has two explanation cards — lives and level
up, then typed answers from Lv.7 — and a finish card with "開始正式挑戰" and "再試一次", as the 2B task
requires.

**Isolation:**

- No engine, controller or session is used.
- No records, lifetime stats, bests or seeds are touched.
- Progress is stored in `motion-eye:tutorial`.

## 4–8. Game screen

|                         | Reference                                                    | Implementation                                              |
| ----------------------- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| Choice (desktop)        | ![](screenshots/prototype-v1.1/desktop-choice.png)           | ![](screenshots/phase-2b/desktop/answer-choice.png)         |
| Feedback correct        | ![](screenshots/prototype-v1.1/desktop-feedback-correct.png) | ![](screenshots/phase-2b/desktop/feedback-correct.png)      |
| 8-digit input (desktop) | ![](screenshots/prototype-v1.1/desktop-input-8.png)          | ![](screenshots/phase-2b/desktop/answer-input.png)          |
| Lv.7 switch             | ![](screenshots/prototype-v1.1/desktop-lv7-switch.png)       | ![](screenshots/phase-2b/desktop/mode-switch.png)           |
| Choice (mobile)         | ![](screenshots/prototype-v1.1/mobile-choice.png)            | ![](screenshots/phase-2b/mobile/answer-choice.png)          |
| 8-digit input (mobile)  | ![](screenshots/prototype-v1.1/mobile-input-8.png)           | ![](screenshots/phase-2b/mobile/answer-input-8-digits.png)  |
| Landscape input         | ![](screenshots/prototype-v1.1/landscape-input-8.png)        | ![](screenshots/phase-2b/mobile/landscape-answer-input.png) |

**Match:**

- **HUD:** exit button and mode label on the left; lives (lens icons), level badge and combo with
  multiplier in the centre; personal best and score on the right.
- **Stage:** 5:3 stage with corner ticks and a centre fixation mark.
- **Countdown:** mode, level and 3·2·1 with three tips.
- **Feedback:**
  - correct: icon, word and +points;
  - wrong: diamond icon and the correct answer;
  - time-out: clock icon;
  - chips for level up, combo, last life and life lost.
- **Choice options:** 2×2 with `kbd` 1–4 hints on desktop; marks appear only after settlement.
- **Typed answer:** slots, hint row, Clear/Confirm, 3×4 keypad (4×3 in short landscape).
- **Mobile:** single-row HUD; confirm button under the keypad.

**Adapted:**

- **Lv.7 switch:** a fixed 2.5 s in-stage notice (GBS v0.1) instead of a dialog that waits for the player.
- **Exit:** the confirmation never pauses the run (fairness); confirming interrupts the run and **it is
  not recorded**. The prototype saved the score.
- **Last life:** besides the red colour there is a text label ("最後一條") in the HUD and a "最後一條生命"
  chip.
- **New milestone chips** (visual only, no scoring change): combo at 5/10/20/30, reading speed under
  1.0/0.8/0.6 s (based on base duration), and a new personal best once per run.

**Layout contract (new): the stage size depends on the viewport only.**

- The answer area is a fixed box: 252 px, or 220 px on short screens. On phones it is at least 330 px.
- Desktop and short landscape size the stage from the remaining space using container queries.
- Phone portrait uses the full width.
- The E2E test "21–22 phase changes never resize the stage" checks that the stage bounding box is
  identical across COUNTDOWN, PLAYING, ANSWERING (choice and typed) and FEEDBACK, and that a real resize
  still interrupts.

## 9. Result

| Reference                                          | Implementation                                      |
| -------------------------------------------------- | --------------------------------------------------- |
| ![](screenshots/prototype-v1.1/desktop-result.png) | ![](screenshots/phase-2b/desktop/personal-best.png) |

**Match:**

- Mode/status tags, large final score with a count-up, personal-best banner.
- Retry button (R), Share, Home.
- "本場分數成長" chart with ◆ markers for wrong answers and time-outs.
- Four-column stat grid, disclaimer.

**Adapted:**

- **Statistics:** answered / timeouts / play time are separate cards ("答錯 / 超時" is split).
- **No achievements or answer-log table:** there is no achievement system in 2B, and Storage V2 stays
  unchanged. The chart is drawn from the in-memory answer log of the run.
- **Save status line:** saved, duplicate, Debug, or failed.
- **When saving fails:** the banner says the score was higher but **not saved** (`mobile/game-result-save-failed.png`).
- **Below the best:** shows the gap to the best (`desktop/game-result.png`).
- **Fastest read:** shows "—" when there was no correct answer.
- **Share:** Web Share API with a copy fallback, then a manual-copy dialog.

## 19. Interrupted

Implementation: `desktop/interrupted.png`, `en/interrupted.png`.

The prototype's per-mode rules table (ranked, daily) is not shown, because those modes do not exist yet.

Each reason has its own icon, title and text:

- user exit
- tab hidden
- stage resized
- orientation change
- route change
- renderer error

Every reason also shows the "not recorded" note, Retry and Home.

## Responsive check (measured in E2E and capture runs)

| Viewport          | Layout                                | Verified                                                                                              |
| ----------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1440×900          | desktop                               | stage 877×526; every control on screen; stage box stable across phases (E2E 21)                       |
| 1280×720          | desktop, short                        | stage 577×346; confirm button bottom at 700 ≤ 720                                                     |
| 768×1024          | tablet (desktop grid, 2-column input) | stage 720×432; confirm button bottom at 1004 ≤ 1024                                                   |
| 430×932 / 390×844 | phone portrait                        | E2E 18 (options ≥ 44 px, never over the stage, no horizontal scroll), E2E 9 (8 digits)                |
| 360×640           | small phone                           | 8 digits plus keypad plus confirm fit (confirm button bottom at 630); `mobile/small-mobile-input.png` |
| 844×390           | short landscape                       | E2E 19: stage left of the answers, keys ≥ 44 px, all inside the viewport                              |
| 640×360           | short landscape                       | E2E 19 (same checks)                                                                                  |

**Known limit:** on 640×360 the stage is about 294 × 176 px, a usable but small reading area. On viewports
narrower than 600 px _and_ in landscape (old 568×320 phones) the default layout applies and the page
scrolls; this was not optimised.

## Visual regression

`pnpm screenshots` (`playwright.visual.config.ts`, `tests/visual/capture.spec.ts`) captures 34
screenshots from a production build. It fixes the following:

- viewport and device scale
- locale (cookie)
- harness levels and seeds
- fonts loaded (`document.fonts.ready`)
- CSS animations disabled
- decorative motion reduced
- every shot taken at a defined UI state (`data-phase` / test ids), never after a blind wait

The following are not fixed:

- digits and score of _formal_ runs, which use a random seed by design;
- the exact position of the moving target in "playing" shots.

**No pixel baselines are committed.** The instruction is that baselines must be design-approved first.
After approval these screenshots become `toHaveScreenshot` baselines (TD-05).

## Not completed / differences to review

- Tooltip and Tabs primitives are not built (nothing uses them).
- The settings, profile, leaderboard, practice, ranked and daily pages are out of scope.
- The mode-switch notice also covers the random ready delay of that one question (TD-04).
- Fonts: the screenshots were rendered on Linux Chrome. On macOS and Windows, Inter, Noto Sans TC and
  JetBrains Mono are the same self-hosted files, so the look should match apart from anti-aliasing.

## Review fixes (after the first Phase 2B review)

See `docs/PHASE_2B_REVIEW_FIXES.md`. Design-relevant changes (no redesign of hero, logo, palette,
stage, keypad, result layout or navigation):

- The Lv.7 notice is now followed by the normal fixation screen (centre mark + input hint) before the
  target moves (`docs/screenshots/phase-2b-review/desktop-lv7-notice.png`, `desktop-mode-switch-ready.png`).
- HUD numbers: full below 1,000,000 (100,000 on phones / short landscape), then compact
  ("1.25M" / "125萬"); the result always shows the full score
  (`mobile-*-hud-high.png`, `mobile-360-result-large-score-*.png`).
- On short landscape the combo multiplier pill and the "last life" word are screen-reader only.
- The tutorial has an error card with Retry (`tutorial-error-retry.png`).
- Home lede: 「每答對兩題提升一級，挑戰將逐步變得更困難。」 / "… with progressively harder challenges."

These captures are for review; they are **not** approved baselines (TD-05).
