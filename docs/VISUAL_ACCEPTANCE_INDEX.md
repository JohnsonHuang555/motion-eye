# Visual acceptance index (Phase 2D-1)

Every capture comes from the running Next.js production build (Playwright, `pnpm screenshots`). They are
**candidate** references for review. **None is an approved visual baseline**: TD-05 approval belongs to
the product owner and no screenshot test compares against them yet. Differences from Prototype V1.1
are listed in `docs/PROTOTYPE_MAPPING.md` §3–§4 (TD-08: sign-off, not pixel identity). Prototype
reference captures: `docs/screenshots/prototype-v1.1/`.

Viewport = PNG size ÷ device scale (mobile captures use scale 2). Locale = zh-TW unless the file is in `en/` or named `en-` / `-en`.

Approval status values: **Candidate** (not reviewed) · Approved (PO, with date) · Rejected (issue id).

## Phase 2B (`docs/screenshots/phase-2b/`, 34)

| Page / state            | Viewport (≈ CSS px)  | Locale | Path                                          | Prototype reference | Approval  |
| ----------------------- | -------------------- | ------ | --------------------------------------------- | ------------------- | --------- |
| answer-choice           | 1440×900             | zh-TW  | `phase-2b/desktop/answer-choice.png`          | 06 Multiple Choice  | Candidate |
| answer-input            | 1440×900             | zh-TW  | `phase-2b/desktop/answer-input.png`           | 07 Input Answer     | Candidate |
| countdown               | 1440×900             | zh-TW  | `phase-2b/desktop/countdown.png`              | 04 Game Ready       | Candidate |
| feedback-correct        | 1440×900             | zh-TW  | `phase-2b/desktop/feedback-correct.png`       | 08 Answer Feedback  | Candidate |
| feedback-timeout        | 1440×900             | zh-TW  | `phase-2b/desktop/feedback-timeout.png`       | 08 Answer Feedback  | Candidate |
| feedback-wrong          | 1440×900             | zh-TW  | `phase-2b/desktop/feedback-wrong.png`         | 08 Answer Feedback  | Candidate |
| game-playing            | 1440×900             | zh-TW  | `phase-2b/desktop/game-playing.png`           | 05 Game Playing     | Candidate |
| game-result             | 1440×900             | zh-TW  | `phase-2b/desktop/game-result.png`            | 09 Game Result      | Candidate |
| game-selection          | 1440×900             | zh-TW  | `phase-2b/desktop/game-selection.png`         | 02 Game Selection   | Candidate |
| home                    | 1440×900             | zh-TW  | `phase-2b/desktop/home.png`                   | 01 Home             | Candidate |
| interrupted             | 1440×900             | zh-TW  | `phase-2b/desktop/interrupted.png`            | 19 Game Interrupted | Candidate |
| level-up                | 1440×900             | zh-TW  | `phase-2b/desktop/level-up.png`               | 08 Answer Feedback  | Candidate |
| mode-switch             | 1440×900             | zh-TW  | `phase-2b/desktop/mode-switch.png`            | Lv.7 switch         | Candidate |
| personal-best           | 1440×900             | zh-TW  | `phase-2b/desktop/personal-best.png`          | 09 Game Result      | Candidate |
| tutorial                | 1440×900             | zh-TW  | `phase-2b/desktop/tutorial.png`               | 03 Tutorial         | Candidate |
| answer-input            | 1440×900             | en     | `phase-2b/en/answer-input.png`                | 07 Input Answer     | Candidate |
| game-result             | 1440×900             | en     | `phase-2b/en/game-result.png`                 | 09 Game Result      | Candidate |
| game-selection          | 1440×900             | en     | `phase-2b/en/game-selection.png`              | 02 Game Selection   | Candidate |
| home                    | 1440×900             | en     | `phase-2b/en/home.png`                        | 01 Home             | Candidate |
| interrupted             | 1440×900             | en     | `phase-2b/en/interrupted.png`                 | 19 Game Interrupted | Candidate |
| mobile-answer-choice    | 390×844              | en     | `phase-2b/en/mobile-answer-choice.png`        | 06 Multiple Choice  | Candidate |
| tutorial                | 1440×900             | en     | `phase-2b/en/tutorial.png`                    | 03 Tutorial         | Candidate |
| answer-choice           | 390×844              | zh-TW  | `phase-2b/mobile/answer-choice.png`           | 06 Multiple Choice  | Candidate |
| answer-input-8-digits   | 390×844              | zh-TW  | `phase-2b/mobile/answer-input-8-digits.png`   | 07 Input Answer     | Candidate |
| answer-input            | 390×844              | zh-TW  | `phase-2b/mobile/answer-input.png`            | 07 Input Answer     | Candidate |
| game-playing            | 390×844              | zh-TW  | `phase-2b/mobile/game-playing.png`            | 05 Game Playing     | Candidate |
| game-result-save-failed | 390×1498 (full page) | zh-TW  | `phase-2b/mobile/game-result-save-failed.png` | 09 Game Result      | Candidate |
| game-result             | 390×1447 (full page) | zh-TW  | `phase-2b/mobile/game-result.png`             | 09 Game Result      | Candidate |
| game-selection          | 390×844              | zh-TW  | `phase-2b/mobile/game-selection.png`          | 02 Game Selection   | Candidate |
| home                    | 390×844              | zh-TW  | `phase-2b/mobile/home.png`                    | 01 Home             | Candidate |
| landscape-answer-input  | 844×390              | zh-TW  | `phase-2b/mobile/landscape-answer-input.png`  | 07 Input Answer     | Candidate |
| landscape-playing       | 844×390              | zh-TW  | `phase-2b/mobile/landscape-playing.png`       | 05/07 (landscape)   | Candidate |
| small-mobile-input      | 360×640              | zh-TW  | `phase-2b/mobile/small-mobile-input.png`      | 07 Input Answer     | Candidate |
| tutorial                | 390×844              | zh-TW  | `phase-2b/mobile/tutorial.png`                | 03 Tutorial         | Candidate |

## Phase 2B review (`docs/screenshots/phase-2b-review/`, 12)

| Page / state                        | Viewport (CSS px) | Locale | Path                                                      | Prototype reference | Approval  |
| ----------------------------------- | ----------------- | ------ | --------------------------------------------------------- | ------------------- | --------- |
| desktop-exit-dialog                 | 1440×900          | zh-TW  | `phase-2b-review/desktop-exit-dialog.png`                 | Exit confirmation   | Candidate |
| desktop-input-answer                | 1440×900          | zh-TW  | `phase-2b-review/desktop-input-answer.png`                | 07 Input Answer     | Candidate |
| desktop-lv7-notice                  | 1440×900          | zh-TW  | `phase-2b-review/desktop-lv7-notice.png`                  | Lv.7 switch         | Candidate |
| desktop-mode-switch-ready           | 1440×900          | zh-TW  | `phase-2b-review/desktop-mode-switch-ready.png`           | Lv.7 switch         | Candidate |
| mobile-360-hud-high                 | 360×640           | zh-TW  | `phase-2b-review/mobile-360-hud-high.png`                 | 05 Game Playing     | Candidate |
| mobile-360-result-large-score-en    | 360×640           | en     | `phase-2b-review/mobile-360-result-large-score-en.png`    | 09 Game Result      | Candidate |
| mobile-360-result-large-score-zh-TW | 360×640           | zh-TW  | `phase-2b-review/mobile-360-result-large-score-zh-TW.png` | 09 Game Result      | Candidate |
| mobile-390-hud-high                 | 390×844           | zh-TW  | `phase-2b-review/mobile-390-hud-high.png`                 | 05 Game Playing     | Candidate |
| mobile-390-input-8-digits           | 390×844           | zh-TW  | `phase-2b-review/mobile-390-input-8-digits.png`           | 07 Input Answer     | Candidate |
| mobile-640x360-hud-high             | 640×360           | zh-TW  | `phase-2b-review/mobile-640x360-hud-high.png`             | 05 Game Playing     | Candidate |
| tutorial-error-retry                | 1440×900          | zh-TW  | `phase-2b-review/tutorial-error-retry.png`                | 03 Tutorial         | Candidate |
| tutorial-normal                     | 1440×900          | zh-TW  | `phase-2b-review/tutorial-normal.png`                     | 03 Tutorial         | Candidate |

## Phase 2C (`docs/screenshots/phase-2c/`, 29)

| Page / state                    | Viewport (CSS px)     | Locale | Path                                           | Prototype reference | Approval  |
| ------------------------------- | --------------------- | ------ | ---------------------------------------------- | ------------------- | --------- |
| desktop-data-clear-confirmation | 1440×900              | zh-TW  | `phase-2c/desktop-data-clear-confirmation.png` | 18 Settings         | Candidate |
| desktop-history-detail          | 1440×900              | zh-TW  | `phase-2c/desktop-history-detail.png`          | 16 Profile          | Candidate |
| desktop-history                 | 1440×1597 (full page) | zh-TW  | `phase-2c/desktop-history.png`                 | 16 Profile          | Candidate |
| desktop-how-to-play             | 1440×4078 (full page) | zh-TW  | `phase-2c/desktop-how-to-play.png`             | 20 How to Play      | Candidate |
| desktop-practice-choice         | 1440×900              | zh-TW  | `phase-2c/desktop-practice-choice.png`         | 10 Practice setup   | Candidate |
| desktop-practice-input          | 1440×900              | zh-TW  | `phase-2c/desktop-practice-input.png`          | 10 Practice setup   | Candidate |
| desktop-practice-paused         | 1440×900              | zh-TW  | `phase-2c/desktop-practice-paused.png`         | 10 Practice setup   | Candidate |
| desktop-practice-playing        | 1440×900              | zh-TW  | `phase-2c/desktop-practice-playing.png`        | 10 Practice setup   | Candidate |
| desktop-practice-result         | 1440×900              | zh-TW  | `phase-2c/desktop-practice-result.png`         | 10 Practice setup   | Candidate |
| desktop-practice-settings       | 1440×1450 (full page) | zh-TW  | `phase-2c/desktop-practice-settings.png`       | 10 Practice setup   | Candidate |
| desktop-profile-empty           | 1440×900              | zh-TW  | `phase-2c/desktop-profile-empty.png`           | 16 Profile          | Candidate |
| desktop-profile-with-data       | 1440×2440 (full page) | zh-TW  | `phase-2c/desktop-profile-with-data.png`       | 16 Profile          | Candidate |
| desktop-progress-charts         | 1154×681              | zh-TW  | `phase-2c/desktop-progress-charts.png`         | 16 Profile          | Candidate |
| desktop-settings                | 1440×2307 (full page) | zh-TW  | `phase-2c/desktop-settings.png`                | 18 Settings         | Candidate |
| en-how-to-play                  | 1440×4508 (full page) | en     | `phase-2c/en-how-to-play.png`                  | 20 How to Play      | Candidate |
| en-practice-settings            | 1440×1529 (full page) | en     | `phase-2c/en-practice-settings.png`            | 10 Practice setup   | Candidate |
| en-profile                      | 1440×2440 (full page) | en     | `phase-2c/en-profile.png`                      | 16 Profile          | Candidate |
| en-settings                     | 1440×2461 (full page) | en     | `phase-2c/en-settings.png`                     | 18 Settings         | Candidate |
| large-number-statistics         | 390×3022 (full page)  | zh-TW  | `phase-2c/large-number-statistics.png`         | 16 Profile          | Candidate |
| mobile-history                  | 390×2636 (full page)  | zh-TW  | `phase-2c/mobile-history.png`                  | 16 Profile          | Candidate |
| mobile-how-to-play              | 390×5373 (full page)  | zh-TW  | `phase-2c/mobile-how-to-play.png`              | 20 How to Play      | Candidate |
| mobile-landscape-practice       | 844×390               | zh-TW  | `phase-2c/mobile-landscape-practice.png`       | 05/07 (landscape)   | Candidate |
| mobile-practice-input-8-digits  | 390×844               | zh-TW  | `phase-2c/mobile-practice-input-8-digits.png`  | 10 Practice setup   | Candidate |
| mobile-practice-pause           | 390×844               | zh-TW  | `phase-2c/mobile-practice-pause.png`           | 10 Practice setup   | Candidate |
| mobile-practice-result          | 390×1108 (full page)  | zh-TW  | `phase-2c/mobile-practice-result.png`          | 10 Practice setup   | Candidate |
| mobile-practice-settings        | 390×2489 (full page)  | zh-TW  | `phase-2c/mobile-practice-settings.png`        | 10 Practice setup   | Candidate |
| mobile-profile                  | 390×3022 (full page)  | zh-TW  | `phase-2c/mobile-profile.png`                  | 16 Profile          | Candidate |
| mobile-settings                 | 390×3245 (full page)  | zh-TW  | `phase-2c/mobile-settings.png`                 | 18 Settings         | Candidate |
| storage-recovery-notice         | 1440×900              | zh-TW  | `phase-2c/storage-recovery-notice.png`         | 16 Profile          | Candidate |

## Phase 2C review (`docs/screenshots/phase-2c-review/`, 13)

| Page / state                          | Viewport (CSS px)    | Locale | Path                                                        | Prototype reference | Approval  |
| ------------------------------------- | -------------------- | ------ | ----------------------------------------------------------- | ------------------- | --------- |
| desktop-clear-practice-confirmation   | 1440×900             | zh-TW  | `phase-2c-review/desktop-clear-practice-confirmation.png`   | 10 Practice setup   | Candidate |
| desktop-export-failed                 | 1440×900             | zh-TW  | `phase-2c-review/desktop-export-failed.png`                 | 18 Settings         | Candidate |
| desktop-export-partial-confirmation   | 1440×900             | zh-TW  | `phase-2c-review/desktop-export-partial-confirmation.png`   | 18 Settings         | Candidate |
| desktop-history-cross-ruleset-warning | 1440×900             | zh-TW  | `phase-2c-review/desktop-history-cross-ruleset-warning.png` | 16 Profile          | Candidate |
| desktop-practice-paused               | 1440×900             | zh-TW  | `phase-2c-review/desktop-practice-paused.png`               | 10 Practice setup   | Candidate |
| desktop-practice-resumed              | 1440×900             | zh-TW  | `phase-2c-review/desktop-practice-resumed.png`              | 10 Practice setup   | Candidate |
| desktop-profile-partial-recovery      | 1440×900             | zh-TW  | `phase-2c-review/desktop-profile-partial-recovery.png`      | 16 Profile          | Candidate |
| desktop-profile-unrecoverable         | 1440×900             | zh-TW  | `phase-2c-review/desktop-profile-unrecoverable.png`         | 16 Profile          | Candidate |
| mobile-clear-data-confirmation        | 390×844              | zh-TW  | `phase-2c-review/mobile-clear-data-confirmation.png`        | 18 Settings         | Candidate |
| mobile-export-failed                  | 390×844              | zh-TW  | `phase-2c-review/mobile-export-failed.png`                  | 18 Settings         | Candidate |
| mobile-practice-pause                 | 390×844              | zh-TW  | `phase-2c-review/mobile-practice-pause.png`                 | 10 Practice setup   | Candidate |
| mobile-practice-result                | 390×1108 (full page) | zh-TW  | `phase-2c-review/mobile-practice-result.png`                | 10 Practice setup   | Candidate |
| mobile-profile-recovery-notice        | 390×844              | zh-TW  | `phase-2c-review/mobile-profile-recovery-notice.png`        | 16 Profile          | Candidate |

## Phase 2D-1 review (`docs/screenshots/phase-2d1-review/`, 14)

Storage states after ADR-001 (`pnpm screenshots:2d1-review`); faults injected per isolated context.

| Page / state                                | Viewport (≈ CSS px) | Locale | Path                                                              | Prototype reference | Approval  |
| ------------------------------------------- | ------------------- | ------ | ----------------------------------------------------------------- | ------------------- | --------- |
| result saving…                              | 1440×900            | zh-TW  | `phase-2d1-review/desktop-result-saving.png`                      | 09 Game Result      | Candidate |
| result save failed (write rolled back)      | 390×844             | zh-TW  | `phase-2d1-review/mobile-result-save-failed.png`                  | 09 Game Result      | Candidate |
| result storage unavailable                  | 390×844             | zh-TW  | `phase-2d1-review/mobile-result-storage-unavailable.png`          | 09 Game Result      | Candidate |
| result cleared during the run               | 1440×900            | zh-TW  | `phase-2d1-review/desktop-result-session-cleared.png`             | 09 Game Result      | Candidate |
| result save uncertain                       | 390×844             | en     | `phase-2d1-review/mobile-result-uncertain-en.png`                 | 09 Game Result      | Candidate |
| profile loading                             | 1440×900            | zh-TW  | `phase-2d1-review/desktop-profile-loading.png`                    | — (no prototype)    | Candidate |
| profile records unavailable                 | 1440×900            | zh-TW  | `phase-2d1-review/desktop-profile-unavailable.png`                | — (no prototype)    | Candidate |
| home records unavailable                    | 1440×900            | zh-TW  | `phase-2d1-review/desktop-home-records-unavailable.png`           | 01 Home             | Candidate |
| history migration failed                    | 390×844             | zh-TW  | `phase-2d1-review/mobile-history-migration-failed.png`            | — (no prototype)    | Candidate |
| profile recovery notice                     | 1440×900            | zh-TW  | `phase-2d1-review/desktop-profile-recovery-notice.png`            | — (no prototype)    | Candidate |
| settings partial clear                      | 1440×900            | zh-TW  | `phase-2d1-review/desktop-settings-partial-clear.png`             | — (no prototype)    | Candidate |
| settings clear failed                       | 390×844             | zh-TW  | `phase-2d1-review/mobile-settings-clear-failed.png`               | — (no prototype)    | Candidate |
| settings export failed (records unreadable) | 1440×900            | zh-TW  | `phase-2d1-review/desktop-settings-export-failed-unavailable.png` | — (no prototype)    | Candidate |
| settings export partial                     | 1440×900            | en     | `phase-2d1-review/desktop-settings-export-partial-en.png`         | — (no prototype)    | Candidate |

## Earlier Phase 2A captures

`docs/screenshots/*.png` (6, root) document the Phase 2A prototype integration and are superseded by the sets above; not candidates.

Total candidates: 102. Approval decisions are recorded here by the product owner (Phase 2D-3).
