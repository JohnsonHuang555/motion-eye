# Motion Eye（極速之眼）

**See Fast. Think Fast. Rank Up.** — a casual competitive web game about dynamic visual recognition.
A number flies across the screen once; answer after it has completely left. Every two correct answers
make it faster and, later, longer. _Not a medical vision test._

> **Phase 2A — project foundation & core game engine.** Classic number mode is fully playable with a
> functional (not final) UI. The full visual design arrives in Phase 2B.

| Desktop                                        | Mobile (390×844)                                        |
| ---------------------------------------------- | ------------------------------------------------------- |
| ![choice](docs/screenshots/desktop-choice.png) | ![8 digits](docs/screenshots/mobile-input-8-digits.png) |

## Current features

- Classic mode: 3 lives, +1 level per 2 correct answers, Lv.1 → no cap, choice (Lv.1–6) and typed answers (Lv.7+).
- GBS v0.1 difficulty table, constant-velocity motion defined in stage widths, 1000×600 logical stage.
- Race-safe answer deadlines (monotonic clock), single settlement per question.
- Seeded question generation with quality rules R1–R5 (bounded, deterministic fallback).
- Mobile number pad (no native keyboard), desktop shortcuts (1–4, digits, Backspace, Delete, Enter).
- Local records (schema V2): recent runs, lifetime statistics and per-ruleset personal bests in one
  versioned payload, V1 migration, validation, verified backups before any recovery.
- Interruptions: exit, tab hidden, stage resize/rotation, route change, renderer errors.
- Development-only Game Debug Panel (excluded from production bundles).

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
- E2E runs on Chromium only so far; Safari/Firefox and real devices are pending (Phase 2D).
- UI is functional, not the final design; Traditional Chinese text uses system CJK fonts.
- All balance numbers are unvalidated initial values (GBS v0.1).

## Roadmap

2A core engine → 2B full UI → 2C complete MVP → 2D balance & QA → 3 launch → 4 content → 5 cloud →
6 ranked → 7 advanced play. See [docs/ROADMAP.md](docs/ROADMAP.md).
