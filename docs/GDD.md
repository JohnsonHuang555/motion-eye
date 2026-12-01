# Motion Eye（極速之眼）— Game Design Document

> Version: Phase 2C · Ruleset GBS v0.1 · Status: complete offline MVP (Classic, Practice, Profile, History, Settings, How to Play)

## 1. Product positioning

Motion Eye is a **casual competitive web game built around dynamic visual recognition**.
Targets (numbers now; words and shapes later) fly across the screen exactly once; the player answers only
after the target has completely left the play field. Each correct answer brings the player closer to a
faster, longer target.

- Slogan: **See Fast. Think Fast. Rank Up.**
- Platforms: desktop and mobile browsers (portrait supported, no forced rotation).
- No sign-in is required for Classic play.
- **Motion Eye is not a medical vision test.** Scores describe game performance only.

## 2. Core loop

```
countdown (first round only) → fixation 0.8–1.5 s → target crosses once → answer (5 s / 8 s)
→ feedback 0.8 s → next round … until lives run out → result → retry
```

- The target starts fully off-stage and must fully exit before answering opens.
- No replays and no pausing in official runs (Practice may pause; the open question is voided).
- Answers: Lv.1–6 choose 1 of 4 options; Lv.7+ type the full number.

## 3. Classic mode (implemented in Phase 2A)

| Rule                                | Value                                                     |
| ----------------------------------- | --------------------------------------------------------- |
| Start level / lives / score / combo | Lv.1 / 3 / 0 / 0                                          |
| Level up                            | every **2 cumulative** correct answers (no streak needed) |
| Wrong or time-out                   | −1 life, combo → 0, level unchanged, score kept           |
| Lives                               | never restored, no paid revive                            |
| End                                 | lives = 0 → result locked immediately                     |
| Caps                                | no maximum level, no maximum score                        |

Full numbers live in [GAME_BALANCE.md](GAME_BALANCE.md).

## 4. MVP scope (Phase 2A → 2C)

| Area                                                              | Phase 2A (this PR)           | Later              |
| ----------------------------------------------------------------- | ---------------------------- | ------------------ |
| Number · Classic                                                  | ✅ playable, engine complete | visual polish (2B) |
| Choice / typed answers, mobile number pad                         | ✅                           | —                  |
| Local records (best score)                                        | ✅ save + read; minimal UI   | history UI (2C)    |
| Debug panel (dev only)                                            | ✅                           | —                  |
| Practice, tutorial, daily, achievements, leaderboard UI           | ❌                           | 2B–2C              |
| Accounts, cloud, global leaderboard, ranked                       | ❌                           | 5–6                |
| Words / Chinese terms / shapes, boss rounds, curves, multi-target | ❌                           | 4, 7               |

## 4b. Phase 2C — complete offline MVP

| Area                                                                                                                               | Status                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Practice (custom speed / digits / direction / height / answer mode / timer / rounds, pause)                                        | ✅ never recorded as an official result — `docs/PRACTICE_MODE_SPEC.md` |
| Profile (bests per ruleset, career stats, progress charts, milestones) and History (≤ 200 Classic runs, separate practice history) | ✅ guest / local only                                                  |
| Settings (sound, volume, haptics, reduced motion, high contrast, language) and local data export / clear                           | ✅ `docs/LOCAL_DATA_SPEC.md`                                           |
| How to Play                                                                                                                        | ✅ numbers read from the game configuration                            |
| Competitive integrity                                                                                                              | specification only — `docs/ANTI_CHEAT_SPEC.md`                         |
| Accounts, cloud, leaderboards, daily, ranked                                                                                       | ❌ Phases 5–6                                                          |

## 5. Long-term direction

Casual puzzle play → personal bests → global leaderboards → daily challenges → asynchronous ranked
seasons → real-time multiplayer. See [ROADMAP.md](ROADMAP.md).

## 6. Design principles

1. **Readable, fair motion** — constant speed, no blur, no trails, high contrast stage.
2. **Same rules on every device** — one 1000×600 logical stage; speed is defined in stage widths.
3. **Easy to start, hard to master** — 1–3 minute runs; difficulty keeps rising without a cap.
4. **Honest records** — interrupted, debug and test runs never become official records.
