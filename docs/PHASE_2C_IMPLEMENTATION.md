# Phase 2C — Complete Offline MVP: implementation plan & record

- **Branch:** `feat/phase-2c-offline-mvp` (from `main` @ `7f19455`, PR #2 merged, CI green)
- **Scope:** Practice mode, Profile, History, Settings (sound / haptics / motion / contrast), local data
  export & clear, TD-03 recovery, How to Play, Anti-Cheat specification, TD-07 and small 2B debts.
- **Not in scope:** cloud, accounts, leaderboards, daily, ranked, new content types, Canvas, import,
  IndexedDB, Classic balance or scoring changes, Phase 2D.

## 1. Module responsibilities and dependencies

```
domain/ (pure)
  mode-policy.ts      Classic vs Practice rules the engine asks for (question spec, lives, level-up,
                      scoring, end condition, pause / finish permissions). Classic = GBS v0.1 table.
  practice.ts         PracticeConfig type, runtime validation (→ safe defaults), presets, level presets
                      (read from difficulty.ts), timer resolution.
  game-engine.ts      + policy, + PAUSED phase (practice only), + finish() (practice only),
                      + responseMs per answer, + paused-time accounting. Classic paths unchanged.
application/
  game-controller.ts  + practice start options, pause / resume / finishPractice, practice-aware
                      interruption (visibility / resize / orientation → pause), untimed answers,
                      commit routing: Classic → RecordRepository, Practice → PracticeRepository.
infrastructure/storage/
  local-storage-repository.ts   TD-03 block-level recovery + health(); Schema V2 kept.
  practice-repository.ts        motion-eye:practice:config (v1), motion-eye:practice:history (v1, ≤100).
  settings-repository.ts        motion-eye:settings (v1).
  local-data.ts                 owned-key registry, export (JSON), scoped clears.
lib/
  audio (Web Audio, lazy, user-gesture unlock), haptics (Vibration API, safe no-op).
features/
  practice/   setup page, play screen wiring (reuses GameLayout pieces), practice HUD, pause dialog,
              practice result.
  profile/    overview (bests, lifetime, milestones, charts), recovery notice.
  history/    Classic records list (sort, ruleset filter, load more, detail dialog) and a separate
              Practice history section.
  settings/   settings page, data management.
  help/       How to Play.
```

Dependency order (build order): domain policy & practice config → engine → controller → storage
(practice, settings, recovery, local data) → settings runtime (motion / contrast / audio / haptics) →
pages (practice, profile, history, settings, how-to) → navigation → tests / screenshots / docs.

## 2. Key decisions

1. **One engine, explicit Mode Policy.** No copy of the engine. `GameConfig.mode` selects
   `classicPolicy` (the existing GBS behaviour, byte-for-byte the same decisions) or
   `practicePolicy(config)`. All existing Classic tests must pass unchanged.
2. **Practice isolation is structural:** the controller routes a practice result only to the practice
   repository; the Classic repository and `validateRecord` both reject `mode !== 'classic'`
   (defence in depth). Practice never reads or writes `motion-eye:records`.
3. **Pause = PAUSED phase in the engine** (practice only). Pausing voids the unsettled question
   (never counted), keeps settled answers, cancels every session timer and the playback, clears the
   target. Resume → a fresh 3-2-1 countdown → a NEW question. Paused intervals are excluded from the
   effective practice time.
4. **Untimed answers** use `answerTimeMs = +∞` (deadline never reached); the controller never arms a
   timer for a non-finite deadline, and the UI shows "No time limit".
5. **Average answer time** = mean of `responseMs` (answer window opened → submission) over answers the
   player actually submitted (correct + wrong). Time-outs are excluded and reported separately.
6. **Storage recovery (TD-03)** validates each block of the V2 payload separately and keeps every valid,
   mutually consistent block; nothing is summed; unrecoverable data is kept in a verified backup.
7. **Settings** live in their own versioned key; the locale stays in the existing cookie.
8. **High contrast** changes UI tokens only; the stage (background, target colour, font, size) is
   excluded by construction and by test.

## 3. Outcome

| Area             | Delivered                                                                                                                                                                                                                       | Spec                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Practice         | config + validation, presets, Classic level presets, fixed-difficulty engine policy, pause / resume / finish, auto-pause, untimed answers, practice HUD, pause dialog, result, separate history                                 | `PRACTICE_MODE_SPEC.md` |
| Profile          | guest identity, local-data notice, per-ruleset bests, career stats, progress charts (4 metrics × 5 ranges × ruleset filter), milestones without dates, recovery notice                                                          | `LOCAL_DATA_SPEC.md` §3 |
| History          | ≤ 200 Classic records, 4 sorts, ruleset filter, load more, summary-only detail dialog; separate practice view                                                                                                                   | §4                      |
| Settings         | language (cookie policy), sound + volume + test, haptics, reduced motion (system / reduced), UI high contrast, reset                                                                                                            | §2                      |
| Local data       | JSON export (`local-unverified`), five scoped clears with confirmation, same-tab sync                                                                                                                                           | §5–6                    |
| Recovery (TD-03) | block-level validation, lower bounds lifted by max only, flags, verified backup, `health()`                                                                                                                                     | §7                      |
| How to Play      | 14 sections, formula, difficulty table, controls, interruption, practice, data, rest reminder                                                                                                                                   | —                       |
| Anti-cheat       | threat model (16 threats), trust boundaries, server-authority design, behaviour signals, answer-window experiment                                                                                                               | `ANTI_CHEAT_SPEC.md`    |
| 2B debts         | TD-07 fixed, tutorial keyboard policy tests, held-Enter guard, cancellable tutorial wait                                                                                                                                        | `TECHNICAL_DEBT.md`     |
| Navigation       | desktop nav (Practice, Profile, How to play; soon items from `xl`), settings gear, mobile tab bar (Home, Practice, Play, Profile, How to play), footer links, Home "Practice & progress" cards, Practice live in mode selection | —                       |

## 4. Storage keys (all `localStorage`, owned prefix `motion-eye:`)

`motion-eye:records` (V2, unchanged schema; optional `meta.recovery`) · `…:corrupted:<ts>:<id>` ·
`…:quarantine:<ts>:<id>` · `motion-eye:practice:config` (v1) · `motion-eye:practice:history` (v1) ·
`…:history:corrupted:<ts>:<id>` (legacy `…:<ts>` backups still recognised — Review P2-03) · `motion-eye:tutorial` (v1) · `motion-eye:settings` (v1). Locale stays in
the `motion-eye-locale` cookie.

## 4a. Review fixes

The PR #3 review (P1-01 … P3-01) is recorded in `docs/PHASE_2C_REVIEW_FIXES.md`: runtime validation of
recovery metadata, cross-block statistic consistency with persistent recovery notes (TD-03 closed),
round attempts for the practice async lifecycle and playback ownership, practice config reset on clear,
an explicit export outcome, collision-resistant backup keys, the cross-ruleset notice, and the
anti-cheat policy labels. Local data export is a _game data export_, not a system backup
(`motion-eye-export-YYYY-MM-DD.json`).

## 5. Known limitations

- Pages follow the V1.1 prototype sources and the Phase 2B design system; not a pixel-exact
  reproduction (TD-08). No practice live-preview animation, no practice font-size option (the target
  font is fixed for fairness).
- Charts can only show the ≤ 200 stored records; nothing older is estimated.
- Milestones have no dates (never stored).
- No import of exported data (by design).
- Sound / haptics verified in Chromium and unit tests only (TD-10); real-device viewport (TD-06);
  cross-tab write race (TD-01).
- Practice presets and custom timers are untested practice tools (TD-09); not a balanced mode.

## 6. Phase 2D acceptance plan (recommended)

1. Device matrix: iOS Safari / Chrome, Android Chrome / Samsung Internet, desktop Safari / Firefox — run
   Classic, Practice (pause on tab switch, rotation, toolbar), Settings (sound unlock, vibration).
2. TD-06 real-device toolbar steps (`TECHNICAL_DEBT.md`).
3. Player testing of GBS v0.1 plus the answer-window candidates using Practice → Custom timer.
4. Screen-reader pass (VoiceOver, TalkBack, NVDA) on Practice, Profile, History, Settings.
5. Product-owner review of `docs/screenshots/phase-2c/`; approve baselines (TD-05).
6. TD-01 cross-tab write protection (Web Locks).
