# Game Balance Specification — GBS v0.1

> **Status: initial parameters. None of these values has been validated by player testing.**
> They are design assumptions to be tuned in Phase 2D. Code source of truth:
> `src/features/game/domain/difficulty.ts`, `scoring.ts`, `question-generator.ts`.
> Results record `rulesetVersion: "gbs-0.1"` so future changes can be told apart.

## 1. Difficulty table

| Level | Digits | Base duration | Direction | Height | Answer |
| ----- | ------ | ------------- | --------- | ------ | ------ |
| 1     | 2      | 2400 ms       | LTR       | Center | Choice |
| 2     | 2      | 2060 ms       | LTR       | Center | Choice |
| 3     | 2      | 1780 ms       | Random    | Center | Choice |
| 4     | 3      | 1530 ms       | Random    | Center | Choice |
| 5     | 3      | 1310 ms       | Random    | Random | Choice |
| 6     | 3      | 1130 ms       | Random    | Random | Choice |
| 7     | 3      | 1130 ms       | Random    | Random | Input  |
| 8     | 4      | 970 ms        | Random    | Random | Input  |
| 9     | 4      | 840 ms        | Random    | Random | Input  |
| 10    | 4      | 720 ms        | Random    | Random | Input  |
| 11    | 5      | 720 ms        | Random    | Random | Input  |
| 12    | 5      | 620 ms        | Random    | Random | Input  |
| 13    | 5      | 530 ms        | Random    | Random | Input  |
| 14    | 6      | 530 ms        | Random    | Random | Input  |
| 15–17 | 6      | 480 ms        | Random    | Random | Input  |
| 18–20 | 7      | 480 ms        | Random    | Random | Input  |
| 21+   | 8      | 480 ms        | Random    | Random | Input  |

- Minimum base duration: **480 ms**. There is no maximum level.
- Lv.6 → Lv.7 keeps speed and length; only the answer mode changes (choice → input).

## 2. Speed definition

- Logical stage: **1000 × 600**. Displayed size scales uniformly; logic never uses screen pixels.
- **Base duration** = time to travel **one logical stage width**.
- `velocity = stageWidth / baseDuration` — identical for every content length at the same level.
- `travelDuration = (stageWidth + targetWidth) / velocity` — from fully off-stage to fully off-stage.
- Base duration and actual travel duration are recorded separately and never mixed.
- Vertical placement keeps the whole target inside a 40-unit safety margin (no clipping).

## 3. Round timing

| Step                                      | Duration                                   |
| ----------------------------------------- | ------------------------------------------ |
| Countdown                                 | 3 · 2 · 1, 1000 ms each (first round only) |
| Fixation / ready                          | random 800–1500 ms                         |
| Target motion                             | per the table above                        |
| Choice answer                             | 5000 ms                                    |
| Typed answer                              | 8000 ms                                    |
| Feedback                                  | 800 ms                                     |
| Mode-switch notice (first input question) | 2500 ms, answer clock not running          |

Deadline rule: `now < deadline` → accepted; `now ≥ deadline` → time-out. No tolerance window.

## 4. Lives

- 3 lives at start; wrong answers and time-outs cost one; never restored.
- Lives = 0 → the result is locked immediately.

## 5. Scoring

```
comboMultiplier = 1 + min(max(combo, 1) − 1, 10) × 0.05      (max 1.5)
score           = round(100 × questionLevel × comboMultiplier)
```

On a correct answer, in order: combo +1 → score with the question's level → add score → correct +1 →
max combo → highest passed level → fastest successful base duration → level-up check.

On a wrong answer or time-out: no points, existing score kept, combo → 0, wrong +1, life −1.
A time-out is a kind of wrong answer: `totalAnswered = correct + wrong` (time-outs are inside
`wrong`, also counted separately as `timeoutCount`). `accuracy = correct / totalAnswered`, or 0 with no answers.
No speed bonus.

## 6. Question generation

- Content: ASCII digits `0–9`, 2–8 digits, repeats and leading zeros allowed, always stored as a string.
- Seeded RNG (Mulberry32): the same seed, ruleset and action sequence reproduce the same questions.
- Multiple-choice options (Lv.1–6):

| Rule | Requirement                                                               | Type                 |
| ---- | ------------------------------------------------------------------------- | -------------------- |
| R1   | 4 options, same length, unique, the answer exactly once                   | required             |
| R2   | for every position, the answer's character also appears in ≥ 1 distractor | required             |
| R3   | distractor changes cover ≥ 2 distinct positions                           | required             |
| R4   | each distractor's Hamming distance is 1 … min(3, digits)                  | required             |
| R5   | per-position majority vote does not reconstruct the answer                | quality, best effort |

- Strategies: adjacent swap, single replacement, two-position replacement, similar-glyph replacement
  (0/8, 3/8, 6/9, 5/6, 1/7 and a few more), order adjustment (swap two apart).
- Bounded: ≤ 160 sampling attempts; then a deterministic O(1) fallback that satisfies R1–R5.
- The correct option's position is shuffled with the seeded RNG.
- Measured (21,000 sets): R1–R4 violations 0, R5 99.71 %, fallback used 0 times. See TEST_REPORT.md.

## 7. Open assumptions to validate (Phase 2D)

1. Lv.1 at 2.40 s is slow enough for first-time players on mobile.
2. 480 ms base duration is reachable but hard for skilled players; 8 digits at 480 ms may be too hard.
3. 5 s / 8 s answer windows are neither punishing nor exploitable for memorisation.
4. +1 level per 2 correct answers gives a 1–3 minute run for typical players.
5. Combo cap 1.5 and no speed bonus give the right balance between safety and risk.
6. Distractor difficulty (similar glyphs) is fair at small sizes on mobile screens.
7. The 40-unit vertical margin and the 112-unit font size are readable on 360-px-wide phones.
8. A 2.5 s mode-switch notice is long enough to read and short enough not to break flow.

## 8. Ruleset versioning and records

- **Ruleset version** (`gbs-0.1`) identifies the game rules and balance numbers a run was played with.
  It is independent of the **schema version** (layout of stored data, currently 2) and the **app
  version** (`package.json`). The storage schema migration in the Phase 2A review fixes did **not**
  change any rule, so the ruleset stays `gbs-0.1`.
- Any change to a value in this document bumps the ruleset version (e.g. `gbs-0.2`) and records why.
- Stored records keep the ruleset version they were played with. A new ruleset never invalidates or
  deletes older records, and older scores are never recalculated with new rules.
- Scores of different rulesets are not considered comparable. The home page shows the personal best of
  the **current** ruleset only (or "尚無紀錄" when there is none). Bests of every ruleset are kept
  (`rulesetBests`) for a future profile page. Lifetime totals (games, answers, play time …) are counted
  across all rulesets and are not reset by a ruleset update.

## 9. Practice mode (Phase 2C) — not part of GBS

Practice is written down here because CLAUDE.md requires every mode's rules before implementation.
Full specification: [PRACTICE_MODE_SPEC.md](PRACTICE_MODE_SPEC.md).

- Uses the same engine through a Mode Policy; **no GBS value above changes** and the ruleset stays
  `gbs-0.1`. Practice results are never recorded with a ruleset best or in lifetime statistics.
- Fixed player-chosen difficulty: base time 480–3000 ms (never faster than the Classic minimum),
  2–8 digits, direction LTR / RTL / random, height centre / random, choice or typed answers.
- Answer window: off (no deadline), standard (= the Classic 5 s / 8 s above) or custom 2–15 s.
- No lives, no level-up, no points, no combo multiplier (the streak is shown only).
- Round limit 10 / 20 / 50 / unlimited; pause voids the open question; resume starts a new countdown.
- Practice presets and custom timers are **untested practice tools**, not balanced modes (TD-09).
