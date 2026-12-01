# Prototype V1.1 → Next.js mapping (Phase 2B)

**Source of the design:** Motion Eye UI/UX Prototype V1.1. This is the hand-built HTML prototype from the
design phase:

- markup and behaviour in `js/pages/*.js`, `js/game/controller.js` and `js/ui/*`
- styles in `css/tokens.css`, `base.css`, `components.css`, `game.css` and `pages.css`
- reference captures in `screenshots/desktop|mobile` and `ux/<viewport>`

It is not part of this repository. It was read in full before implementation. The prototype is the
source of truth for **visuals and interaction**. Phase 2A (`docs/GAME_BALANCE.md`, the domain engine)
is the source of truth for **rules**. Wherever the two differ, the rules win. Each such case is
listed in §3.

Nothing was copied wholesale. The prototype's template strings and CSS were re-expressed as React
components and Tailwind utilities that use design tokens (`docs/DESIGN_SYSTEM.md`).

## 1. Pages

| Prototype page                           | Prototype file                              | Next.js route                 | Main components                                                                                    | Phase | Status                                           |
| ---------------------------------------- | ------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------ |
| 01 Home                                  | `pages/home.js`                             | `/`                           | `SiteShell`, `Hero`, `SpeedTrack`, `PersonalBestCard`, `ModeStrip`, `HowItWorks`, `FutureFeatures` | 2B    | Implemented                                      |
| 02 Game Selection                        | `pages/modes.js`                            | `/play/select`                | `ContentTypeCards`, `ChallengeModeList`, `LaunchBar`                                               | 2B    | Implemented (Number Rush + Classic only)         |
| 03 Tutorial                              | `game/controller.js` (tutorial intro/outro) | `/tutorial`                   | `TutorialScreen` (isolated runner)                                                                 | 2B    | Implemented                                      |
| 04 Game Ready (countdown)                | `controller.js` `begin()`                   | `/play`                       | `CountdownOverlay`                                                                                 | 2B    | Implemented                                      |
| 05 Game Playing (fixation + motion)      | `controller.js` `round()`, `game/stage.js`  | `/play`                       | `GameStage` (Phase 2A DOM renderer), `ReadyOverlay`                                                | 2B    | Implemented                                      |
| 06 Multiple Choice                       | `controller.js` `showAnswer()`              | `/play`                       | `AnswerOptions`, `AnswerTimer`                                                                     | 2B    | Implemented                                      |
| 07 Input Answer                          | `controller.js` `showAnswer()`              | `/play`                       | `AnswerInput`, `NumberKeypad`, `AnswerTimer`                                                       | 2B    | Implemented                                      |
| 08 Answer Feedback                       | `controller.js` `feedback()`                | `/play`                       | `FeedbackOverlay`                                                                                  | 2B    | Implemented                                      |
| 09 Game Result                           | `pages/result.js`                           | `/play` (result state)        | `GameResult`, `ScoreChart`, `StatCard`, `ShareButton`                                              | 2B    | Implemented                                      |
| 19 Game Interrupted                      | `pages/interrupted.js`                      | `/play` (interrupted state)   | `InterruptedView`                                                                                  | 2B    | Implemented                                      |
| Lv.7 switch                              | `controller.js` `switchTip()`               | `/play`                       | `ModeSwitchNotice`                                                                                 | 2B    | Implemented as a fixed 2.5 s notice (§3)         |
| Exit confirmation                        | `controller.js` `quit()`                    | `/play`                       | `ExitDialog` (`Dialog`)                                                                            | 2B    | Implemented; the clock keeps running             |
| 10 Practice setup                        | `pages/practice.js`                         | `/practice`, `/practice/play` | `PracticeSetupPage`, `GameScreen mode="practice"`, `PracticeHud`, `PauseDialog`, `PracticeResult`  | 2C    | Implemented (see §4)                             |
| 16 Profile (guest)                       | `pages/profile.js`                          | `/profile`, `/history`        | `ProfilePage`, `HistoryPage`, `ProfileShell`, `TrendChart`                                         | 2C    | Implemented (guest only, no mock account / rank) |
| 18 Settings                              | `pages/settings.js`                         | `/settings`                   | `SettingsPage`, `Segmented`, `Slider`, `Switch`                                                    | 2C    | Implemented (see §4)                             |
| 20 How to Play                           | `pages/how.js`                              | `/how-to-play`                | `HowToPlayPage`                                                                                    | 2C    | Implemented (numbers from the domain)            |
| Leaderboard, Ranked, Daily, Achievements | `pages/*.js`                                | —                             | `ComingSoon` entries                                                                               | 5–6   | Out of scope                                     |

`/play` still starts a Classic run directly, so existing links, tests and the harness keep working.

## 2. Components and styles

| Prototype                                               | Next.js                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `tokens.css` colours, type, spacing, radius, motion     | `src/styles/globals.css` `@theme` tokens (`docs/DESIGN_SYSTEM.md`)                                                              |
| `.btn` variants and sizes                               | `ui/button.tsx`                                                                                                                 |
| `.ibtn`                                                 | `ui/icon-button.tsx`                                                                                                            |
| `.card`, `.panel`                                       | `ui/card.tsx`                                                                                                                   |
| `.tag`, `.tag-soon`                                     | `ui/badge.tsx`, `ui/coming-soon.tsx`                                                                                            |
| `.dialog` + `.scrim`                                    | `ui/dialog.tsx` (focus trap, Esc, return focus)                                                                                 |
| `.stat`                                                 | `ui/stat-card.tsx`                                                                                                              |
| `.state`                                                | `ui/empty-state.tsx`, `ui/loading-state.tsx`                                                                                    |
| `.progress`, `.timer`                                   | `ui/progress-bar.tsx`, `game/components/answer-timer.tsx`                                                                       |
| `.section-head`                                         | `ui/section-heading.tsx`                                                                                                        |
| icon set (`ui/icons.js`), `lifeIcon`, `brandMark`       | `ui/icons.tsx`, `ui/brand-logo.tsx` (same original glyphs)                                                                      |
| `.topnav` / `.mtop`                                     | `site/site-header.tsx` (`Navigation`, `LanguageSwitcher`)                                                                       |
| `.footer`                                               | `site/site-footer.tsx`                                                                                                          |
| `.hud`, `.lives`, `.lvl`, `.combo`, `.score`, `.hud-pb` | `game/components/game-hud.tsx` (+ `LifeIndicator`, `LevelIndicator`, `ComboIndicator`, `ScoreDisplay`, `PersonalBestIndicator`) |
| `.stage`, `.stage-tick`, `.fix`, `.target`              | `game/components/game-stage.tsx`                                                                                                |
| `.ov .count`, `.ready`                                  | `game/components/countdown-overlay.tsx`, `ready-overlay.tsx`                                                                    |
| `.fb`, `.fb-chip`                                       | `game/components/feedback-overlay.tsx`                                                                                          |
| `.controls`, `.opts`, `.opt`                            | `game/components/answer-area.tsx`, `answer-options.tsx`                                                                         |
| `.inp`, `.slots`, `.pad`, `.pad-confirm`                | `game/components/answer-input.tsx`, `number-keypad.tsx`                                                                         |
| `#app[data-short]` short landscape                      | `@custom-variant land-short` (`max-height: 500px` and landscape)                                                                |
| `pages.css` `.res-*`, `.pb-banner`                      | `game/components/game-result.tsx`                                                                                               |
| `.intr`                                                 | `game/components/interrupted-view.tsx`                                                                                          |

## 3. Conflicts between the prototype and Phase 2A rules (rules win)

| Topic                                      | Prototype V1.1                                                  | Phase 2B implementation                                                                       | Reason                                |
| ------------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------- |
| Lv.7 switch                                | Dialog that waits for the player                                | Fixed 2.5 s notice inside the stage; the answer clock does not run during it                  | GBS v0.1 §3                           |
| Quitting a Classic run                     | Saved the current score                                         | Interrupted and **not recorded**; the confirmation dialog never pauses the clock              | Phase 2A lifecycle and fairness rules |
| Lost lives                                 | "Eye lens" icon with a slash; colour turns red on the last life | Same glyph, outlined and slashed; the last life also gets a text label and the Last Life chip | Do not rely on colour alone           |
| Leaderboard and season preview on Home     | Mock players and mock RP                                        | `ComingSoon` cards only; no fake rankings, players or ranks                                   | Phase 2B rule                         |
| Practice entry on Home                     | Live                                                            | Coming Soon (Phase 2C)                                                                        | Roadmap                               |
| Answer log on Result                       | Full table                                                      | Score chart plus summary, from the in-memory answer log of this run                           | Storage V2 is not changed             |
| Achievements on Result                     | New-achievement cards                                           | Not shown                                                                                     | No achievement system in 2B           |
| Time-out epsilon                           | `t > deadline + 4 ms`                                           | `now ≥ deadline` (unchanged engine)                                                           | GBS v0.1                              |
| Fonts                                      | Google Fonts CDN                                                | Self-hosted: Inter, JetBrains Mono, Noto Sans TC (variable, unicode-range subsets)            | No CDN dependency                     |
| Device preview frame, Design Preview Panel | Present                                                         | Development-only Game Debug Panel                                                             | Production must not expose debug      |

## 4. Phase 2C pages — differences from Prototype V1.1 (rules / scope win)

The prototype sources of Pages 10, 16, 18 and 20 and the reference captures `10-practice-setup.png` and
`13-profile.png` were used. Settings and How to Play had no reference captures; they follow the
prototype markup and the Phase 2B design system. **This is not a pixel-exact reproduction** (TD-08).

| Topic                                            | Prototype V1.1                              | Phase 2C                                                                 | Reason                                                          |
| ------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Practice speed range                             | 400–3000 ms                                 | 480–3000 ms                                                              | never faster than the Classic minimum                           |
| Practice live preview / font size                | animated preview, S/M/L font                | static summary with a travel-time estimate; no font option               | the target font is fixed for fair recognition; preview deferred |
| Practice timer                                   | show / hide timer toggle                    | Off / Standard / Custom (2–15 s)                                         | Phase 2C requirement                                            |
| Practice rounds                                  | —                                           | 10 / 20 / 50 / Unlimited                                                 | Phase 2C requirement                                            |
| Practice results                                 | not recorded                                | separate practice history (≤ 100)                                        | Phase 2C requirement                                            |
| Profile                                          | mock member, rank, achievements, mode table | guest only, real local data, per-ruleset bests, milestones without dates | no fake accounts / ranks; no achievement engine                 |
| Score history                                    | last 30 runs, one line                      | 10 / 20 / 50 / 100 / all, one ruleset per line, 4 metrics                | ruleset comparability                                           |
| Settings: music, UI motion "Off", contrast stage | present                                     | no music; Follow system / Reduced; contrast never changes the stage      | Phase 2C rules (fair recognition)                               |
| Data                                             | copy JSON, clear everything                 | JSON file export, five scoped clears with confirmation                   | Phase 2C requirement                                            |
| How to Play: leaderboard / ranked section        | present                                     | replaced by Practice and local-data sections                             | features not built                                              |
