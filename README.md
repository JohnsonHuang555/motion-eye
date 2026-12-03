# Motion Eye（極速之眼）

**See Fast. Think Fast. Rank Up.** — a casual competitive web game about dynamic visual recognition.
A number flies across the screen once; answer after it has completely left. Every two correct answers
raise your level, with progressively harder challenges. _Not a medical vision test._

> **Phase 2C — complete offline MVP.** Classic, configurable Practice (with pause), Profile, History,
> progress charts, Settings (sound, haptics, motion, contrast), local data export / clear and How to
> Play — in Traditional Chinese and English, for desktop, phones and short landscape screens. No accounts:
> all data stays in this browser and is unverified.

| Practice                                                             | Profile                                                             | Settings                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| ![practice](docs/screenshots/phase-2c/desktop-practice-settings.png) | ![profile](docs/screenshots/phase-2c/desktop-profile-with-data.png) | ![settings](docs/screenshots/phase-2c/desktop-settings.png) |

| Home                                                | Game (desktop)                                                 | 8 digits (phone)                                                        | Result                                                         |
| --------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| ![home](docs/screenshots/phase-2b/desktop/home.png) | ![choice](docs/screenshots/phase-2b/desktop/answer-choice.png) | ![8 digits](docs/screenshots/phase-2b/mobile/answer-input-8-digits.png) | ![result](docs/screenshots/phase-2b/desktop/personal-best.png) |

## Pages

| Route            | What                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| `/`              | Home: hero with live speed track, personal best (current ruleset), modes, how it works, Coming Soon features |
| `/play/select`   | Choose content × challenge mode (Number Rush · Classic is open; others are Coming Soon)                      |
| `/tutorial`      | ~30 s interactive tutorial — never recorded                                                                  |
| `/play`          | Number Rush · Classic run (also reachable directly)                                                          |
| `/practice`      | Practice setup (speed, digits, direction, height, answer mode, timer, rounds, presets)                       |
| `/practice/play` | Practice session: practice HUD, pause / resume, practice result                                              |
| `/profile`       | Guest profile: bests per ruleset, career stats, progress charts, milestones                                  |
| `/history`       | Classic history (sort, ruleset filter, details); `?view=practice` for practice history                       |
| `/settings`      | Language, sound, volume, haptics, reduced motion, high contrast, local data export / clear                   |
| `/how-to-play`   | Full rules, scoring formula, difficulty table (read from the game configuration)                             |

## Current features

- Classic mode: 3 lives, +1 level per 2 correct answers, Lv.1 → no cap, choice (Lv.1–6) and typed answers (Lv.7+).
- GBS v0.1 difficulty table, constant-velocity motion defined in stage widths, 1000×600 logical stage.
- Race-safe answer deadlines (monotonic clock), single settlement per question.
- Seeded question generation with quality rules R1–R5 (bounded, deterministic fallback).
- Prototype V1.1 UI: HUD (lives, level, combo, personal best, score), countdown, fixation, feedback with
  level-up / combo / speed / new-best chips, result with score chart and share, interrupted view.
- Stage size depends only on the viewport — phase or language changes never trigger the resize rule.
- Mobile number pad (no native keyboard), desktop shortcuts (1–4, digits, Backspace, Delete, Enter, R).
- zh-TW / English UI (cookie-persisted), reduced-motion support, keyboard and screen-reader friendly HUD.
- Local records (schema V2): recent runs, lifetime statistics and per-ruleset personal bests in one
  versioned payload, V1 migration, validation, verified backups before any recovery.
- Interruptions: exit (confirmation never pauses the run), tab hidden, stage resize/rotation, route change, renderer errors.
- Development-only Game Debug Panel (excluded from production bundles).
- Practice mode on the same engine (Mode Policy), never written to Classic records — see
  `docs/PRACTICE_MODE_SPEC.md`. Local data keys, export format, clearing and recovery —
  `docs/LOCAL_DATA_SPEC.md` (storage architecture: `docs/adr/ADR-001-local-storage-architecture.md`). Competitive integrity plan — `docs/ANTI_CHEAT_SPEC.md`.

## Docker development (recommended — no Node.js or pnpm on the host)

```bash
cp .env.example .env            # optional; on Linux add your ids: printf 'UID=%s\nGID=%s\n' "$(id -u)" "$(id -g)" >> .env
docker compose up --build -d app   # → http://localhost:3000 (hot reload)
docker compose logs -f app         # first start runs pnpm install inside the container
```

Source is bind-mounted; `node_modules`, `.next` and the pnpm store live in named volumes (Docker only
creates empty mount-point folders on the host). The container runs as a non-root user: uid/gid 1000 by
default, or `UID`/`GID` from `.env`, so files it writes through the bind mount belong to you.
If you change `UID`/`GID` later, recreate the volumes once: `docker compose down -v`.
If file changes are not picked up (some Docker Desktop setups), set `WATCHPACK_POLLING=true` in `.env`.

| Task                           | Command (dev container running)                                            |
| ------------------------------ | -------------------------------------------------------------------------- |
| Lint                           | `docker compose exec app pnpm lint`                                        |
| Typecheck                      | `docker compose exec app pnpm typecheck`                                   |
| Unit tests                     | `docker compose exec app pnpm test`                                        |
| Question quality (21,000 sets) | `docker compose exec app pnpm test:quality`                                |
| Production build               | `docker compose exec app pnpm build` (can run next to the dev server)      |
| Production image               | `docker compose --profile prod up --build -d prod` → http://localhost:3001 |
| E2E (Playwright)               | `docker compose --profile e2e run --build --rm e2e`                        |
| Stop / clean                   | `docker compose down` · `docker compose down -v` (also removes volumes)    |

Without a running dev container use `docker compose run --rm app pnpm <script>` instead of `exec`.
The E2E service is built from the Dockerfile `e2e` target (same Node.js 24 base, Chromium matching
`@playwright/test`), builds the app with the test harness enabled and runs `pnpm test:e2e`; reports are
written to `playwright-report/`. GitHub Actions runs all of these flows (`docker-dev`, `docker-prod`,
`docker-e2e` jobs).

## Without Docker

Requires Node.js 24 LTS (`.nvmrc`; ≥ 22.12 accepted) and corepack (`corepack enable`).

```bash
pnpm install --frozen-lockfile
pnpm dev            # http://localhost:3000
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm exec playwright install --with-deps chromium && pnpm test:e2e
```

Offline/system Chrome for E2E: `PW_CHROMIUM_EXECUTABLE=/path/to/chrome pnpm test:e2e`.

Screenshots (production build with the test harness; captures, not approved baselines):

```bash
pnpm screenshots       # Phase 2B + review + Phase 2C → docs/screenshots/phase-2b*, phase-2c
pnpm screenshots:2c    # Phase 2C only → docs/screenshots/phase-2c
pnpm test:e2e:concurrency   # multi-tab storage coordination (TD-01)
pnpm test:e2e:cross-browser # smoke on Chromium, Firefox, WebKit + mobile emulation (needs those engines)
pnpm test:frames            # deterministic frame-schedule simulation (30–240 Hz)
pnpm balance:simulate       # GBS v0.1 hypothetical-player simulation → docs/analysis/
```

## Project structure

```
src/app/                    routes: / and /play
src/features/game/domain/   pure rules (no React/DOM): engine, difficulty, scoring, RNG, generator, validator, motion
src/features/game/application/  controller, session lifecycle, stage policy
src/features/game/infrastructure/ clock, DOM renderer, LocalStorage repository
src/features/game/{components,hooks,stores}/  React UI, lifecycle hooks, Zustand snapshot mirror
tests/e2e/                  Playwright specs
docs/                       GDD, GAME_BALANCE (GBS v0.1), TECHNICAL_SPEC, ROADMAP, TEST_REPORT
```

Details: [docs/TECHNICAL_SPEC.md](docs/TECHNICAL_SPEC.md). Review fixes: [docs/PHASE_2A_REVIEW_FIXES.md](docs/PHASE_2A_REVIEW_FIXES.md).
UI: [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [docs/PROTOTYPE_MAPPING.md](docs/PROTOTYPE_MAPPING.md), [docs/PHASE_2B_UI_REVIEW.md](docs/PHASE_2B_UI_REVIEW.md).
Rules for AI agents: [CLAUDE.md](CLAUDE.md).

## Debug panel & test harness

- `pnpm dev` shows a **Game Debug Panel** (start level, seed, forced content, Lv.6/7/15/21 shortcuts, lives,
  session/question ids, phase, base vs actual travel, deadline, frame diagnostics, simulate
  correct/wrong/time-out). Debug sessions are never recorded. Production builds do not contain the panel.
- In development, `/play?level=21&seed=5&lives=1&content=0281` starts a debug session.

## Known limitations

- Docker could not run in the agent's environment (no registry access); Docker flows are verified in
  GitHub Actions. See [docs/TEST_REPORT.md](docs/TEST_REPORT.md).
- Records V1 had already pruned (beyond 200) cannot be recovered by the V2 migration.
- Full E2E runs on Chromium; a risk-based smoke suite runs on Chromium, Firefox, WebKit and mobile
  emulation in CI. Playwright engines and emulation are not real devices — real iOS / Android tests are
  NOT RUN ([docs/REAL_DEVICE_QA.md](docs/REAL_DEVICE_QA.md)).
- Game records live in the browser's IndexedDB; every save / clear is one transaction, so tabs never
  overwrite each other ([ADR-001](docs/adr/ADR-001-local-storage-architecture.md)). Data from older
  versions (localStorage) is migrated once ([docs/INDEXEDDB_MIGRATION.md](docs/INDEXEDDB_MIGRATION.md)).
  Without IndexedDB the game is playable but results are not saved.
- Visual regression is capture-only until the screenshots are design-approved (TD-05).
- See [docs/TECHNICAL_DEBT.md](docs/TECHNICAL_DEBT.md).
- All balance numbers are unvalidated initial values (GBS v0.1); the simulation in
  [docs/GAME_BALANCE_ANALYSIS.md](docs/GAME_BALANCE_ANALYSIS.md) uses hypothetical players only.
- Release risks: [docs/RELEASE_RISK_REGISTER.md](docs/RELEASE_RISK_REGISTER.md).

## Roadmap

2A core engine → 2B full UI → 2C complete MVP → 2D balance & QA → 3 launch → 4 content → 5 cloud →
6 ranked → 7 advanced play. See [docs/ROADMAP.md](docs/ROADMAP.md).
