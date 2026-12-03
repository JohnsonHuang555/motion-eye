# Human playtest guide (for Phase 2D-2)

Goal: collect **real-player evidence** for the hypotheses in `docs/GAME_BALANCE_ANALYSIS.md`, without
changing any rule. Everything here uses the shipped game: Classic, Practice (custom setup) and the
local QA diagnostics. Nothing is uploaded; testers hand over files themselves.

## 0. Before a session

1. Consent: explain what is recorded (§6) and that the tester can stop at any time.
2. Use the build under test (its app version is in every QA CSV header, `appVersion`).
3. Fresh profile: a private / guest browser window, or Settings › Data › "Clear all data".
4. Turn on **Settings › Testing tools › Local QA diagnostics** (off by default).
5. Note the device (desktop / phone / tablet), browser, input (mouse, keyboard, touch) and, if known,
   the display refresh rate. Phones: portrait unless the test says otherwise.
6. Breaks: offer one after every ~10 minutes; stop when the tester reports fatigue.

The QA export is in **this tab's memory only**: export it from the result screen (“Export QA log
(CSV)”) **before** starting the next run or leaving the page. Choose the device type in the export
box. One CSV per run.

## 1. Classic playtest (per tester)

Order: Tutorial → Classic run 1 → run 2 → run 3 → one custom Practice → short interview.

Observe without helping (note if help was needed). Record on the sheet (§7):

| Item                                    | How                                            |
| --------------------------------------- | ---------------------------------------------- |
| Understood the rules after the tutorial | yes / partly / no + what was unclear           |
| Level reached in run 1, best level      | result screen                                  |
| Best score, accuracy per run            | result screen / QA CSV                         |
| Duration of run 1                       | QA CSV (`end` row `atMs`) or stopwatch         |
| Hardest level                           | ask: “where did it get hard?”                  |
| Understood base crossing time           | ask them to explain it in their words          |
| Understood the Lv.7 switch              | did the notice make sense? any confusion?      |
| Mis-taps / input trouble                | observe keypad / keyboard; count obvious slips |
| Willing to play again after 3 runs      | 1–5 scale + why                                |

## 2. Difficulty isolation (Practice)

Practice › Custom: set **Digits** and **Base crossing time**, direction **random**, height **random**,
answer mode as listed, timer **Standard**, **10 questions**. Each row is one practice session (export
the QA CSV after each).

| #   | Digits | Base (ms) | Answer | Classic reference  |
| --- | -----: | --------: | ------ | ------------------ |
| 1   |      2 |      2400 | choice | Lv.1 speed         |
| 2   |      2 |      1130 | choice | Lv.6 speed         |
| 3   |      3 |      1530 | choice | Lv.4               |
| 4   |      3 |      1130 | choice | Lv.6               |
| 5   |      4 |      1130 | input  | Lv.6 speed, 4 d    |
| 6   |      4 |       840 | input  | Lv.9               |
| 7   |      5 |       720 | input  | Lv.11              |
| 8   |      6 |       620 | input  | 6 d at Lv.12 speed |
| 9   |      7 |       480 | input  | Lv.18              |
| 10  |      8 |       480 | input  | Lv.21              |

Fatigue and learning effects: split into 2–3 blocks on different days if needed, and **counterbalance
the order** (half of the testers 1 → 10, the other half 10 → 1, or a Latin square). Record the order.

## 3. Lv.7 isolation experiment

Two practice sessions with identical motion: 3 digits, 1130 ms, direction random, height random,
timer Standard, 10 questions:

- A: answer mode **choice** (Lv.6 conditions);
- B: answer mode **input** (Lv.7 conditions).

Alternate A / B order between testers. Compare accuracy, response time (QA CSV `responseMs`),
time-outs and the tester's rating (1–5) per session, separately for phones and desktops. Question: does
Lv.7 get harder because of reading, remembering without options, or typing?

## 4. Competitive answer-window experiment (candidates only)

**For a future competitive mode only — Classic keeps 5 s / 8 s.** Practice › Custom › timer
**Custom**. Practice accepts **whole seconds (2–15 s)**, so half-second candidates are bracketed:

| Answer mode | Classic | Candidate | Run in Practice |
| ----------- | ------: | --------: | --------------- |
| choice      |     5 s |       3 s | 3 s             |
| 3 digits    |     8 s |       3 s | 3 s             |
| 4 digits    |     8 s |     3.5 s | 3 s **and** 4 s |
| 5 digits    |     8 s |       4 s | 4 s             |
| 6 digits    |     8 s |     4.5 s | 4 s **and** 5 s |
| 7 digits    |     8 s |       5 s | 5 s             |
| 8 digits    |     8 s |     5.5 s | 5 s **and** 6 s |

Use a speed that the tester reads reliably (e.g. the level where their Classic runs ended, minus one)
so the window, not reading, is measured. Compare accuracy, time-out rate, `responseMs` of correct
answers, completion rate of typed answers, and touch vs keyboard effort. A shorter window does **not**
prove protection against recording / OCR (`docs/ANTI_CHEAT_SPEC.md`).

## 5. Interview (2 minutes)

What was the hardest moment? Was anything unfair (target hidden, keypad, layout)? Would you play
again tomorrow? Anything confusing on the result / profile screens?

## 6. What the QA CSV contains (and does not)

Header lines (`# …`): QA schema version, `verification: local-unverified-qa`, app and ruleset
version, mode, QA session id (random, not linked to a person), device type chosen by the tester,
logical stage 1000 × 600, settled rounds, export time, practice config.

One row per settled round: `atMs` (since run start), round, level, digits, base duration, answer mode,
answer time, planned / actual travel, outcome (correct / wrong / timeout), response time, frame count,
mean / max frame gap, long frames (> 50 ms), duration error, target font, viewport and stage size; plus
`pause`, `interrupt` and `end` rows with a reason.

Never included: the shown number, the options, the typed or chosen answer, key events, the tester's
identity, device fingerprints, screen content, camera. QA rows never become game records, lifetime
stats or rankings, and nothing is uploaded.

## 7. Data sheet (one row per tester)

`tester id (pseudonym) · date · device · OS / browser · refresh rate (if known) · input · tutorial
understood · run 1 level / score / accuracy / duration · best level · best score · hardest level ·
base time understood · Lv.7 switch understood · mis-taps · play again (1–5) · isolation order ·
QA CSV file names · notes`

## 8. Analysis hand-off

Collect the CSVs per tester; aggregate per row of §2–§4 (accuracy, median `responseMs`, time-out
rate), split by device type. Compare with the hypotheses in `GAME_BALANCE_ANALYSIS.md` §3–§4. Decisions
(new ruleset version or keep `gbs-0.1`) are made by the product owner in Phase 2D-2.
