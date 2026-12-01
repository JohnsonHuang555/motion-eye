# GBS gbs-0.1 simulation (generated — do not edit)

Command: `pnpm balance:simulate` · 2000 sessions per row · base seed 20261201 · skill shifts -0.5 / 0 / 0.5.
**Hypothetical players — not real-player data, not a retention estimate, not validation.**

## Difficulty curve (from `getDifficulty`)

|  Lv | Base (ms) | Digits | Direction | Height | Answer | Time (s) | Speed × Lv.1 | Δ speed | ≈ Travel (ms) | Changes vs previous | Index* |
| --: | --------: | -----: | --------- | ------ | ------ | -------: | -----------: | ------: | ------------: | ------------------- | -----: |
|   1 |      2400 |      2 | ltr       | center | choice |        5 |         1.00 |       — |          2741 | —                   |   0.00 |
|   2 |      2060 |      2 | ltr       | center | choice |        5 |         1.17 | +16.5 % |          2353 | speed               |   0.22 |
|   3 |      1780 |      2 | random    | center | choice |        5 |         1.35 | +15.7 % |          2033 | speed, direction    |   0.68 |
|   4 |      1530 |      3 | random    | center | choice |        5 |         1.57 | +16.3 % |          1850 | speed, digits       |   1.35 |
|   5 |      1310 |      3 | random    | random | choice |        5 |         1.83 | +16.8 % |          1584 | speed, height       |   1.82 |
|   6 |      1130 |      3 | random    | random | choice |        5 |         2.12 | +15.9 % |          1366 | speed               |   2.04 |
|   7 |      1130 |      3 | random    | random | input  |        8 |         2.12 |       — |          1366 | answer mode         |   2.64 |
|   8 |       970 |      4 | random    | random | input  |        8 |         2.47 | +16.5 % |          1238 | speed, digits       |   3.31 |
|   9 |       840 |      4 | random    | random | input  |        8 |         2.86 | +15.5 % |          1072 | speed               |   3.51 |
|  10 |       720 |      4 | random    | random | input  |        8 |         3.33 | +16.7 % |           919 | speed               |   3.74 |
|  11 |       720 |      5 | random    | random | input  |        8 |         3.33 |       — |           967 | digits              |   4.19 |
|  12 |       620 |      5 | random    | random | input  |        8 |         3.87 | +16.1 % |           833 | speed               |   4.40 |
|  13 |       530 |      5 | random    | random | input  |        8 |         4.53 | +17.0 % |           712 | speed               |   4.63 |
|  14 |       530 |      6 | random    | random | input  |        8 |         4.53 |       — |           747 | digits              |   5.08 |
|  15 |       480 |      6 | random    | random | input  |        8 |         5.00 | +10.4 % |           677 | speed               |   5.22 |
|  16 |       480 |      6 | random    | random | input  |        8 |         5.00 |       — |           677 | —                   |   5.22 |
|  17 |       480 |      6 | random    | random | input  |        8 |         5.00 |       — |           677 | —                   |   5.22 |
|  18 |       480 |      7 | random    | random | input  |        8 |         5.00 |       — |           709 | digits              |   5.67 |
|  19 |       480 |      7 | random    | random | input  |        8 |         5.00 |       — |           709 | —                   |   5.67 |
|  20 |       480 |      7 | random    | random | input  |        8 |         5.00 |       — |           709 | —                   |   5.67 |
|  21 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | digits              |   6.12 |
|  22 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  23 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  24 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  25 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  26 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  27 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  28 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  29 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |
|  30 |       480 |      8 | random    | random | input  |        8 |         5.00 |       — |           741 | —                   |   6.12 |

\* hypothetical difficulty index of the model (balance-model.ts), only for ranking risk.

## Simulated sessions

| Model       | Skill shift | Mean (s) | Median (s) | P90 (s) | Mean end Lv | Score P10 / P50 / P90 / max   | Combo P50 / P90 |    Lv.7 |  Lv.15 | Lv.21 | Time-out rate |
| ----------- | ----------: | -------: | ---------: | ------: | ----------: | ----------------------------- | --------------- | ------: | -----: | ----: | ------------: |
| beginner    |        -0.5 |     68.4 |       68.0 |    81.4 |         4.7 | 1255 / 2135 / 3475 / 6725     | 6 / 8           |   2.9 % |  0.0 % | 0.0 % |         0.3 % |
| beginner    |          +0 |     79.2 |       78.4 |    95.5 |         5.6 | 1835 / 3250 / 4940 / 7775     | 7 / 10          |  19.4 % |  0.0 % | 0.0 % |         0.3 % |
| beginner    |        +0.5 |     91.6 |       93.8 |   104.4 |         6.6 | 2950 / 4825 / 6375 / 8910     | 9 / 12          |  63.8 % |  0.0 % | 0.0 % |         0.3 % |
| casual      |        -0.5 |     81.2 |       82.2 |    92.9 |         6.3 | 2670 / 4475 / 5675 / 7990     | 8 / 11          |  48.1 % |  0.0 % | 0.0 % |         0.0 % |
| casual      |          +0 |     92.4 |       92.3 |   103.2 |         7.2 | 4475 / 5675 / 7425 / 10175    | 10 / 13         |  88.6 % |  0.0 % | 0.0 % |         0.0 % |
| casual      |        +0.5 |    103.1 |      102.5 |   113.6 |         8.0 | 5675 / 7425 / 9415 / 12860    | 12 / 14         |  99.0 % |  0.0 % | 0.0 % |         0.0 % |
| experienced |        -0.5 |     94.8 |       94.8 |   103.5 |         7.8 | 5675 / 7425 / 8975 / 12860    | 12 / 14         |  99.1 % |  0.0 % | 0.0 % |         0.0 % |
| experienced |          +0 |    105.1 |      104.6 |   116.5 |         8.8 | 7425 / 9375 / 11975 / 16135   | 14 / 16         |  99.9 % |  0.0 % | 0.0 % |         0.0 % |
| experienced |        +0.5 |    120.1 |      120.6 |   133.3 |        10.2 | 9545 / 13120 / 16135 / 22030  | 16 / 19         | 100.0 % |  0.0 % | 0.0 % |         0.0 % |
| expert      |        -0.5 |    113.5 |      114.3 |   125.1 |        10.3 | 10045 / 13455 / 16135 / 23540 | 16 / 19         | 100.0 % |  0.0 % | 0.0 % |         0.0 % |
| expert      |          +0 |    128.6 |      128.6 |   140.5 |        11.8 | 14120 / 18005 / 21685 / 27640 | 19 / 22         | 100.0 % |  0.1 % | 0.0 % |         0.0 % |
| expert      |        +0.5 |    145.3 |      146.4 |   157.4 |        13.5 | 19120 / 24075 / 28310 / 36225 | 22 / 26         | 100.0 % | 12.2 % | 0.0 % |         0.0 % |

## End-level distribution (skill shift 0)

| Model       |     1 |     2 |     3 |      4 |      5 |      6 |    7–14 | 15–20 |   21+ |
| ----------- | ----: | ----: | ----: | -----: | -----: | -----: | ------: | ----: | ----: |
| beginner    | 0.0 % | 0.1 % | 0.5 % | 11.2 % | 35.9 % | 32.9 % |  19.4 % | 0.0 % | 0.0 % |
| casual      | 0.0 % | 0.0 % | 0.0 % |  0.1 % |  2.3 % |  9.0 % |  88.6 % | 0.0 % | 0.0 % |
| experienced | 0.0 % | 0.0 % | 0.0 % |  0.0 % |  0.0 % |  0.1 % |  99.9 % | 0.0 % | 0.0 % |
| expert      | 0.0 % | 0.0 % | 0.0 % |  0.0 % |  0.0 % |  0.0 % | 100.0 % | 0.1 % | 0.0 % |
