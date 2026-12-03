# Performance report (Phase 2D-1)

**Lab data only.** Measured on one Linux machine (Intel Xeon 2.10 GHz, 2 vCPU, 7 GB RAM, Google Chrome
for Testing 153, headless) against `next start` on `127.0.0.1` — **no network latency, no throttling,
no real users**. These are not Core Web Vitals field data; nothing here proves the targets for real
players. Candidate product targets: LCP ≤ 2.5 s · CLS ≤ 0.1 · INP ≤ 200 ms.

Build: production build **without** the test harness (`pnpm build`), 2026-12-03. Script: a Playwright
probe using `PerformanceObserver` (LCP, layout shift, Event Timing), Resource Timing (transfer sizes,
gzip as served by `next start`) and CDP `Performance.getMetrics` (heap, listeners, nodes) — kept out of
the repository; the method is described here so it can be repeated.

## 1. Routes (desktop 1440 × 900 unless marked)

| Route              | LCP (ms) | FCP (ms) |    CLS | HTML (kB) | JS (kB, files) | CSS (kB) | Fonts (kB, files) | Total (kB) |
| ------------------ | -------: | -------: | -----: | --------: | -------------: | -------: | ----------------: | ---------: |
| `/`                |      400 |      400 |      0 |       9.2 |      186.2 (9) |     50.2 |        973.0 (15) |     1230.8 |
| `/play/select`     |      332 |      332 |      0 |       7.6 |      182.5 (9) |     50.2 |        835.4 (13) |     1086.2 |
| `/play` (Classic)  |      356 |      212 |      0 |       5.6 |     209.0 (10) |     50.2 |         530.4 (9) |      795.8 |
| `/practice`        |      352 |      164 |      0 |       5.3 |      183.2 (9) |     50.2 |        825.1 (13) |     1072.7 |
| `/profile`         |      348 |      180 | 0.0060 |       5.9 |      184.7 (8) |     50.2 |        835.4 (13) |     1090.1 |
| `/history`         |      320 |      180 | 0.0036 |       6.0 |      186.0 (9) |     50.2 |        686.9 (11) |      942.3 |
| `/settings`        |      248 |      248 |      0 |       8.9 |      185.6 (9) |     50.2 |        942.7 (15) |     1196.2 |
| `/how-to-play`     |      324 |      324 |      0 |      10.2 |      181.5 (8) |     50.2 |       1077.9 (17) |     1330.3 |
| `/` mobile 390×844 |      216 |      216 |      0 |       9.2 |      186.2 (9) |     50.2 |        973.0 (15) |     1230.8 |
| `/practice` mobile |      344 |      152 |      0 |       5.3 |      183.2 (9) |     50.2 |        825.1 (13) |     1072.7 |
| `/play` mobile     |      192 |      192 |      0 |       5.6 |     209.0 (10) |     50.2 |         530.4 (9) |      795.8 |

- **Fixed in 2D-1:** `/practice` on a 390 × 844 phone had **CLS 0.28** (desktop 0.053): the footer jumped
  when the setup form (read from local storage after hydration) replaced an empty placeholder. The
  placeholder now reserves one viewport height; measured CLS 0 on both viewports afterwards.
- **Fonts dominate the transfer** (0.5–1.1 MB per page): Noto Sans TC is split into ~70 kB
  `unicode-range` subsets and a page loads the 7–15 subsets its characters need, plus Inter (47 kB) and
  JetBrains Mono (40 kB, the target font). Not changed: the fonts are required for the Chinese UI and the
  fixed target font. Candidate follow-up (2D-3, no fairness impact): measure a real-network load, then
  consider fewer weights or subsetting UI-only text.
- JS ≈ 180–210 kB (gzip) per route, shared framework chunks; the Classic route adds the game runtime
  (~25 kB). No obvious unnecessary bundle. Harness pages (`/dev/layout-fixture`, `/dev/storage-harness`)
  now compile to empty stubs in non-harness builds (their code was previously present in a static chunk
  although the routes returned 404); a scan of `.next/static` finds no harness code.

## 2. Interaction and game entry

| Check                                                         | Result                                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Longest Event Timing entry (settings toggles, presets, start) | 16 ms (50 events ≥ 16 ms threshold) — lab INP proxy                       |
| `document.fonts.ready` on `/play`                             | 250 ms after navigation start                                             |
| First target visible after navigating to `/play`              | 4.8 s — includes the 3 s countdown and the 0.8–1.5 s fixation (by design) |
| Home hero animation                                           | no layout shift; LCP 216–400 ms                                           |

## 3. Cleanup across restarts (memory / listeners)

Practice, same tab, 11 sessions started with "Practice again" (client-side), each ended after the first
target appeared; garbage collected before each sample:

| After session | JS heap (MB) | Event listeners | DOM nodes | Documents |
| ------------: | -----------: | --------------: | --------: | --------: |
|             1 |         5.05 |             364 |       234 |         1 |
|             6 |         5.42 |             364 |       234 |         1 |
|            11 |         5.63 |             368 |       325 |         1 |

Listeners, nodes and documents do not accumulate per session (the last sample's small differences come
from the result screen still mounting). The heap grew by ~0.06 MB per session — too small to call a leak
from 11 samples; recorded for monitoring (RR-20). Timer, frame and renderer cleanup per session are
covered by the existing unit tests (`practice-async-lifecycle`, session disposal) and by the
"≤ 2 snapshot publishes during motion" frame test (no per-frame React renders).

## 4. Not measured (NOT RUN)

Real devices and networks, CPU / network throttling profiles, Lighthouse (not installed in the agent
environment), Safari / Firefox performance, high-refresh-rate frame pacing on hardware, field data.
