# Real-device QA (Phase 2D-1 matrix · executed in Phase 2D-3)

Three kinds of evidence are kept apart:

| Kind                   | What it is                                                             | Status in 2D-1                                        |
| ---------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------- |
| Automated browser test | Playwright Chromium / Firefox / WebKit **engines** on Linux (CI)       | Run — `pnpm test:e2e:cross-browser`, `TEST_REPORT.md` |
| Emulated mobile test   | Playwright device emulation (Pixel 7 on Chromium, iPhone 14 on WebKit) | Run — viewport / touch / UA only, **not a phone**     |
| Real-device test       | A person on real hardware with the shipped browser                     | **NOT RUN** — no hardware available to the agent      |

Playwright WebKit on Linux is not Safari, and emulation does not reproduce iOS / Android browser
chrome, keyboards, audio policies, vibration, refresh rates or thermal throttling. **No real-device row
below may be marked PASS without evidence** (screenshot / screen recording / CSV).

## 1. Devices to cover (record only what was actually used)

| Group   | Targets                                                                                |
| ------- | -------------------------------------------------------------------------------------- |
| Desktop | Windows Chrome · Windows Edge · macOS Chrome · macOS Safari · Firefox                  |
| Mobile  | iPhone Safari · iPhone Chrome · Android Chrome · Samsung Internet                      |
| Display | 60 Hz · 90 Hz · 120 Hz · ≥ 144 Hz (ProMotion / high-refresh Android / gaming monitors) |

## 2. Scenarios and steps

Prepare: open the build URL, Settings › Data › Clear all data, enable Settings › Testing tools › Local
QA diagnostics (for the timing scenarios). Expected results refer to the shipped behaviour.

| ID    | Scenario                      | Steps                                                                                | Expected                                                                                         |
| ----- | ----------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| RD-01 | First load                    | Open `/` on a cold cache                                                             | Page usable < 3 s on Wi-Fi; no layout jump of the hero; no error dialog                          |
| RD-02 | Fonts                         | Start a Classic run; look at the target and the HUD                                  | Digits in the monospace target font, Chinese UI text rendered (no tofu)                          |
| RD-03 | Tutorial                      | Home › Tutorial; finish all steps                                                    | Every step reachable; skip works; nothing saved as a record                                      |
| RD-04 | Classic                       | Play one run to game over                                                            | Target moves smoothly left / right; answer only after it has left; result shows and saves        |
| RD-05 | Practice                      | Practice › Beginner › Start; finish 10                                               | Practice result; Classic records unchanged                                                       |
| RD-06 | Mobile keypad                 | Practice › Advanced (input)                                                          | On-screen keypad visible without scrolling; keys ≥ 44 px; note whether a system keyboard appears |
| RD-07 | 8-digit input                 | Practice › Extreme; type 8 digits                                                    | All 8 digits fit; delete / confirm work                                                          |
| RD-08 | Pause / resume                | During practice tap pause, wait 10 s, resume                                         | Round voided; 3-2-1; new question; paused time not counted                                       |
| RD-09 | Stage resize                  | Desktop: resize the window during a Classic run                                      | Run interrupted with the resize notice (practice: paused)                                        |
| RD-10 | Orientation change            | Phone: rotate during a run                                                           | Classic interrupted / practice paused; layout correct in both orientations                       |
| RD-11 | Toolbar expand / collapse     | Phone: scroll / tap so the browser toolbar shows and hides during play (TD-06)       | Stage size stays (no interruption) unless the visible stage really changes                       |
| RD-12 | Audio unlock                  | Settings › Sound on; start a run                                                     | Sounds after the first tap (iOS needs a gesture); none while the target moves                    |
| RD-13 | Sound volume                  | Change volume to 0.2 and 1.0                                                         | Audible difference; 0 = silent                                                                   |
| RD-14 | Haptic feedback               | Settings › Vibration on; answer wrong                                                | Android: short vibration; iOS Safari: no vibration API — nothing happens, no error               |
| RD-15 | Reduced motion                | OS setting “reduce motion” on; open home and a run                                   | Decorative animation stops; target speed unchanged                                               |
| RD-16 | High contrast                 | Settings › High contrast                                                             | UI contrast up; the stage and target look identical to standard                                  |
| RD-17 | LocalStorage                  | Play a run; close and reopen the browser                                             | Record and settings persist (private mode: may not persist — note it)                            |
| RD-18 | Data export                   | Settings › Export game data                                                          | File downloads (iOS: share / Files sheet); JSON opens; marked local-unverified                   |
| RD-19 | Share                         | Result › Share                                                                       | Native share sheet where supported, else copy fallback                                           |
| RD-20 | Accessibility (screen reader) | VoiceOver (macOS / iOS), TalkBack, NVDA: navigate home → settings → a practice round | Controls announced with names; dialogs trap focus; answer options readable (recorded separately) |
| RD-21 | Refresh rate / frame quality  | QA diagnostics on; play 10 practice rounds at 480 ms; export the CSV                 | `durationErrorMs` small, `longFrames` ≈ 0; compare 60 vs 120 Hz devices                          |
| RD-22 | Multi-tab                     | Open two tabs; finish a run in each                                                  | Profile shows both runs (Web Locks available on current browsers)                                |

## 3. Result log (fill in; one row per device × scenario)

| Device | OS version | Browser version | Refresh rate | Scenario | Expected | Actual | Result  | Evidence | Issue ID |
| ------ | ---------- | --------------- | ------------ | -------- | -------- | ------ | ------- | -------- | -------- |
| —      | —          | —               | —            | RD-01…22 | §2       | —      | NOT RUN | —        | —        |

No real device has been tested in Phase 2D-1. Every row is **NOT RUN** until a person records it.

## 4. Automated / emulated coverage that already exists (not a substitute)

`tests/smoke/smoke.spec.ts` on Chromium, Firefox, WebKit, Pixel 7 emulation and iPhone 14 emulation:
capabilities probe, home + tutorial, Classic round + result + profile, Lv.7 notice + typed input +
8 digits, practice pause / resume / unlimited finish, settings (contrast, motion) + export, recovery
notice, visibility / resize interruption, reduced motion. Results: `docs/TEST_REPORT.md`. Known engine
quirk: WebKit reports aborted Next.js RSC prefetches as page errors (ignored in tests by exact message;
check RD-01 / RD-03 on real Safari for any visible effect).
