# GBS v0.1 — balance analysis baseline (Phase 2D-1)

**Status: analysis only.** No rule, number or ruleset version was changed (`gbs-0.1` stays). Every
statement about players below is a **hypothesis** to be checked with real people in Phase 2D-2
(`docs/HUMAN_PLAYTEST_GUIDE.md`). Simulated players are not players: nothing here is a retention
estimate, a measured accuracy or a validation of any difficulty.

| Evidence type used here      | Source                                                                   |
| ---------------------------- | ------------------------------------------------------------------------ |
| Code (authoritative numbers) | `getDifficulty()` in `src/features/game/domain/difficulty.ts`            |
| Browser measurement          | `tests/e2e/motion-calibration.spec.ts` (Chromium, this CI / dev machine) |
| Simulation (hypothetical)    | `src/features/game/analysis/balance-model.ts` → `docs/analysis/…`        |
| Real players                 | **none yet** — Phase 2D-2                                                |

Reproduce: `pnpm balance:simulate` (fixed base seed 20261201, 2000 sessions per row) regenerates
`docs/analysis/gbs-0.1-simulation.md` / `.json`. The simulation drives the real `GameEngine` (same
rules, scoring, lives and level-ups) and never touches storage or a RecordRepository.

## 1. Speed definition (verified)

Logical stage 1000 × 600. `velocity = 1000 / baseDuration`; full pass
`travel = (1000 + targetWidth) / velocity = base × (1 + targetWidth / 1000)`. **Base duration is not
the full off-screen → off-screen time**; it is the time to cross one stage width. Scoring uses level
and combo (unchanged); the speed milestone and "fastest successful" use the base duration.

Chromium measurement (production build, harness levels; target width in logical units):

|  Lv | Digits | Base (ms) | Velocity (u/s) | Target width | Planned pass (ms) | Measured (ms) | Error (ms) |
| --: | -----: | --------: | -------------: | -----------: | ----------------: | ------------: | ---------: |
|   1 |      2 |      2400 |          416.7 |          147 |              2753 |          2762 |         +9 |
|   4 |      3 |      1530 |          653.6 |          216 |              1860 |          1851 |        −10 |
|   6 |      3 |      1130 |          885.0 |          216 |              1374 |          1376 |         +2 |
|   7 |      3 |      1130 |          885.0 |          216 |              1374 |          1380 |         +6 |
|   8 |      4 |       970 |         1030.9 |          286 |              1247 |          1237 |        −10 |
|  10 |      4 |       720 |         1388.9 |          286 |               926 |           929 |         +3 |
|  11 |      5 |       720 |         1388.9 |          355 |               976 |           971 |         −4 |
|  14 |      6 |       530 |         1886.8 |          425 |               755 |           754 |         −1 |
|  15 |      6 |       480 |         2083.3 |          425 |               684 |           691 |         +7 |
|  18 |      7 |       480 |         2083.3 |          494 |               717 |           720 |         +3 |
|  21 |      8 |       480 |         2083.3 |          564 |               751 |           752 |         +1 |

Same base ⇒ same speed (Lv.6 / Lv.7; Lv.15 / 18 / 21); more digits ⇒ longer pass at the same speed
(Lv.10 → 11, Lv.15 → 21). Measured on one machine at its refresh rate; not real-device or
high-refresh evidence (`docs/REAL_DEVICE_QA.md`). Frame-rate independence is covered by the
deterministic frame-schedule tests (30–240 Hz, `pnpm test:frames`).

Terminology check (copy in `src/i18n/messages`): the result screen and Profile label the fastest
success with「基準橫越時間」/ "base crossing time"; How to Play defines it as the time to move one
stage width and explains separately that the full pass is longer for longer numbers; the result screen
states the game is not a medical-grade visual assessment. Nothing presents the base time as a reaction
time or a "dynamic visual acuity" score.

## 2. Difficulty curve Lv.1–30 (from code)

The generated table (`docs/analysis/gbs-0.1-simulation.md`, "Difficulty curve") lists base duration,
digits, direction, height, answer mode, answer time, relative speed, Δ speed and the approximate pass
time for every level 1–30. Summary:

| Range    | What happens                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------- |
| Lv.1–2   | 2 digits, left → right, centred, choice, 5 s. Speed +16.5 %.                                    |
| Lv.3     | **direction becomes random** + speed +15.7 %.                                                   |
| Lv.4     | **3 digits** + speed +16.3 %.                                                                   |
| Lv.5     | **random height** + speed +16.8 %.                                                              |
| Lv.6     | speed +15.9 % (1130 ms, 2.12 × Lv.1).                                                           |
| Lv.6 → 7 | **choice → typed input** (5 s → 8 s); speed, digits, direction, height unchanged.               |
| Lv.8     | **4 digits** + speed +16.5 % — the first input level after the switch adds two changes at once. |
| Lv.9–10  | speed only (840, 720 ms).                                                                       |
| Lv.11    | **5 digits**, speed unchanged.                                                                  |
| Lv.12–13 | speed only (620, 530 ms).                                                                       |
| Lv.14    | **6 digits**, speed unchanged.                                                                  |
| Lv.15–17 | **speed floor** 480 ms reached (5 × Lv.1); Lv.16–17 identical to 15.                            |
| Lv.18–20 | **7 digits** at the floor.                                                                      |
| Lv.21+   | **8 digits** at the floor; every level from 21 on is identical (endless).                       |

## 3. Possible difficulty cliffs (risk hypotheses)

Ranked by how many conditions change at once and by the hypothetical index of the model (log₂ speed

- 0.45 × extra digit + 0.6 input + 0.25 random direction + 0.25 random height — **assumed weights**):

| Step                                  | Changes                      | Index Δ (model) | Hypothesis to test                                                                                |
| ------------------------------------- | ---------------------------- | --------------: | ------------------------------------------------------------------------------------------------- |
| Lv.6 → 7                              | answer mode (choice → input) |           +0.60 | Recognition is unchanged; difficulty comes from recall without options + typing (mobile keypad).  |
| Lv.7 → 8                              | speed + digits               |           +0.67 | Two increases right after the mode switch may stack into a cliff (Lv.6 → 8: +1.27 in two levels). |
| Lv.3 → 4                              | speed + digits               |           +0.67 | First extra digit together with a faster target.                                                  |
| Lv.2 → 3                              | speed + random direction     |           +0.46 | Direction surprise may cost more than modelled for beginners.                                     |
| Lv.4 → 5                              | speed + random height        |           +0.47 | Vertical search added.                                                                            |
| Lv.10 → 11, 13 → 14, 17 → 18, 20 → 21 | digits only                  |           +0.45 | Digit steps at constant speed — probably smooth; 7 → 8 digits near the floor speed is untested.   |
| Lv.21+                                | nothing changes              |               0 | Endless plateau: does it feel like progression or like a wall?                                    |

These are candidates for observation, not proven player behaviour.

## 4. Session simulation (hypothetical players)

Models (all values are ASSUMPTIONS, `PLAYER_MODELS` in `balance-model.ts`): accuracy is a logistic
function of the difficulty index (`skill` = index with 50 % reading accuracy, `slope`), choice
questions add a 1-in-4 guess; response times are log-normal (choice median, typed = base + per digit).
Each model is run at skill shifts −0.5 / 0 / +0.5 for sensitivity.

Results at skill shift 0 (2000 sessions each; full table with P10 / P90, combo and time-out rate in
`docs/analysis/gbs-0.1-simulation.md`):

| Model       | Median run (s) | P90 (s) | Mean end Lv | Median score | Reach Lv.7 | Reach Lv.15 | Reach Lv.21 |
| ----------- | -------------: | ------: | ----------: | -----------: | ---------: | ----------: | ----------: |
| beginner    |           78.4 |    95.5 |         5.6 |         3250 |     19.4 % |       0.0 % |       0.0 % |
| casual      |           92.3 |   103.2 |         7.2 |         5675 |     88.6 % |       0.0 % |       0.0 % |
| experienced |          104.6 |   116.5 |         8.8 |         9375 |     99.9 % |       0.0 % |       0.0 % |
| expert      |          128.6 |   140.5 |        11.8 |        18005 |    100.0 % |       0.1 % |       0.0 % |

Observations _of the model_ (not of players):

- Under these assumptions almost every run ends between Lv.4 and Lv.14; beginners mostly at Lv.4–6,
  everyone else in Lv.7–14. Lv.15 is reached only by the strongest variant (expert +0.5: 12.2 %) and
  Lv.21 never — the 8-digit endless content would be practically unreachable **if** real players
  resembled these models. Real players learn, so this needs human data before any decision.
- Typical simulated runs last 1.3–2.4 minutes; time-outs are rare (≤ 0.3 %), i.e. in the model runs
  end by misreads, not by the 5 s / 8 s windows.
- Sensitivity: ±0.5 skill moves the Lv.7 reach rate of beginners from 2.9 % to 63.8 % — the model is
  very sensitive to its own assumptions, which is exactly why it cannot replace playtests.

Limits of the model: no learning or fatigue within / across runs, no input errors or keypad cost on
phones, independent questions, no motivation, an approximate target width, and an invented difficulty
index. The engine and rules, however, are the real ones.

## 5. Candidate options for Phase 2D-2 (not decisions)

Only if playtests confirm a problem; any change creates a new ruleset version with tests:

1. Lv.6 → 8 stacking: separate the 4th digit from Lv.8's speed step, or keep Lv.8's speed for one
   more level.
2. Lv.7 input on phones: per-device answer windows are **not** proposed for Classic; first measure the
   recognition vs typing share (`HUMAN_PLAYTEST_GUIDE.md` §4).
3. Lv.15–17 / 21+ plateaus: accept as "mastery" levels, or add variation that is not speed.
4. Competitive answer windows (Daily / Ranked only, never Classic): use the measured typing times.
5. Practice presets (TD-09) aligned with the levels where real runs end.

## 6. Open product questions

- Which end-level distribution is the target for a first-time player?
- Is Lv.7 meant as a deliberate "second stage" (accept a cliff) or a smooth continuation?
- Should 8-digit endless play be reachable by typical experienced players?
