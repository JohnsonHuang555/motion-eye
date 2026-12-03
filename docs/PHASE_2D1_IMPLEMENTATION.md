# Phase 2D-1 — engineering hardening & QA foundation (implementation)

Scope and sub-phases: `docs/PHASE_2D_PLAN.md`. Feature freeze held: Classic `gbs-0.1` (scoring, 3 lives,
+1 level per 2 correct, Lv.1–6 choice / Lv.7+ input, 5 s / 8 s, difficulty table), the motion renderer,
the mode policy, the practice configuration, Schema V2 and the design system are unchanged. No balance
change was made; findings are hypotheses for 2D-2.

Evidence labels used below: **Implemented** · **Tested (automated)** · **Simulated** · **Human-validated**
· **Real-device-validated** · **Pending decision** · **NOT RUN**.

| Area                                                                                         | State                                                                        | Where                                                                                                                                    |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| TD-01 cross-tab consistency — **replaced in the review by ADR-001** (IndexedDB transactions) | Implemented · Tested (unit fault injection + multi-tab E2E, 3 engines in CI) | `adr/ADR-001-local-storage-architecture.md`, `PHASE_2D1_REVIEW_FIXES.md`, `local-db.ts`, `concurrency.spec.ts`, `data-integrity.spec.ts` |
| Async save lifecycle (pending / saved / duplicate / failed / skipped-debug)                  | Implemented · Tested                                                         | `game-controller.ts`, `game-result.tsx`, `async-save` unit tests, E2E C-14                                                               |
| Clear vs pending save                                                                        | Implemented · Tested                                                         | data epochs, E2E C-6                                                                                                                     |
| Repository snapshot                                                                          | Implemented · Tested                                                         | `RecordRepository.snapshot()`                                                                                                            |
| Export historical completeness                                                               | Implemented · Tested                                                         | `historicalDataStatus`, `recovery`; Settings message                                                                                     |
| Cross-tab practice config / settings                                                         | Implemented · Tested                                                         | E2E C-8, C-8b, C-9                                                                                                                       |
| Flaky stage-box test                                                                         | Fixed · Tested (20 × normal, 20 × CPU load)                                  | `phase-2b.spec.ts` 21–22, `TEST_REPORT.md`                                                                                               |
| Cross-browser smoke                                                                          | Tested (automated engines + emulation)                                       | `tests/smoke`, CI job "Cross-browser smoke"                                                                                              |
| Frame-schedule simulation 30–240 Hz                                                          | Tested (algorithm, fake scheduler)                                           | `frame-schedule.test.ts`                                                                                                                 |
| Motion calibration                                                                           | Tested (Chromium measurement)                                                | `motion-calibration.spec.ts`, `GAME_BALANCE_ANALYSIS.md` §1                                                                              |
| GBS v0.1 balance analysis                                                                    | Simulated (hypothetical players)                                             | `GAME_BALANCE_ANALYSIS.md`, `docs/analysis/`                                                                                             |
| Human playtest kit                                                                           | Implemented (guide + tool) · NOT RUN                                         | `HUMAN_PLAYTEST_GUIDE.md`                                                                                                                |
| QA session export                                                                            | Implemented · Tested                                                         | `features/qa/*`, E2E QA-1 / QA-2                                                                                                         |
| Real-device matrix                                                                           | Prepared · **NOT RUN**                                                       | `REAL_DEVICE_QA.md`                                                                                                                      |
| Accessibility                                                                                | Tested (axe, keyboard E2E) · screen readers NOT RUN                          | existing axe suites, `REAL_DEVICE_QA.md` RD-20                                                                                           |
| Visual acceptance index                                                                      | Prepared · approval **Pending decision**                                     | `VISUAL_ACCEPTANCE_INDEX.md`                                                                                                             |
| Performance audit                                                                            | Tested (lab, one machine)                                                    | `PERFORMANCE_REPORT.md`                                                                                                                  |
| Release risk register                                                                        | Prepared                                                                     | `RELEASE_RISK_REGISTER.md`                                                                                                               |

## 1. Storage concurrency (TD-01)

> **Superseded by the Phase 2D-1 review.** The lock + write-sequence design below failed open under
> commit failures (review P1-01…P1-03) and was replaced by IndexedDB as the single authoritative store
> with one transaction per mutation — see `adr/ADR-001-local-storage-architecture.md` and
> `PHASE_2D1_REVIEW_FIXES.md`. The text below is kept as the record of the original evaluation.

Evaluation before implementing:

| Question              | Finding                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Browser support       | Web Locks in current Chromium, Firefox and Safari; the smoke probe found it in all five automated projects               |
| Secure context        | Web Locks need HTTPS or localhost; a plain-http LAN address has none → documented uncoordinated fallback                 |
| Sync repository API   | Kept synchronous inside the critical section; the async boundary is the lock (sinks return promises)                     |
| Completion lifecycle  | The result is still locked before feedback; only the save outcome became asynchronous (`pending`)                        |
| Clear vs save         | Data epochs: a clear wins over runs that started before it                                                               |
| Recovery vs save      | Recovery happens inside the same critical section as the save (one payload rewrite, backup first)                        |
| Is the lock enough?   | No: lock without the freshness step still lost runs (E2E C-0b) → IndexedDB write sequence (one integer, not a migration) |
| Alternatives rejected | write-then-verify / a localStorage boolean lock (not atomic across processes), full IndexedDB migration (out of scope)   |

Rules: whole read-validate-modify-write inside the lock (not only `setItem`); synchronous critical
section (no nested lock → no deadlock); bounded wait (5 s lock, 2 s freshness) → `lock-timeout` /
`lock-failed`, nothing written, never reported as saved.

## 2. Async save lifecycle

`not-saved → pending → saved | duplicate | failed(reason) | skipped-debug`. The immutable result is
shown at once; "saving…" while pending; personal best confirmed only after `saved`; restart never
cancels a pending save; an older session's outcome never updates a newer screen; debug sessions never
write. Closing / reloading the tab while a save is pending may lose that save — not guaranteed (the
browser discards the uncommitted transaction: never half-written). Review additions: `timeout`,
`uncertain`, `write-failed`, `invalid-ticket`; the ticket is read in a transaction at run start.

## 3. Snapshots and export

`snapshot()` = one read / parse / validation / recovery evaluation; Profile, History, Home summary and
export derive everything from it; reads never write. Export adds `historicalDataStatus`
(`complete` / `possibly-incomplete` / `unknown`) next to `completeness` and a recovery summary. Since
the review: Classic + practice come from one readonly IndexedDB transaction; unreadable records ⇒ the
export fails. Still a local, unverified game-data export — no
import, no backups or raw payloads.

## 4. QA tooling

- Cross-browser smoke: 9 tests × 5 projects; capability probe (Web Locks, IndexedDB, Web Audio,
  vibration, share, clipboard, localStorage, ResizeObserver, container queries, svh / dvh, rAF).
- Frame diagnostics: bounded frame-gap histogram, long frames (> 50 ms), duration error — development /
  QA only, never a rule.
- QA diagnostics setting + CSV export (no answers / shown numbers / key events).
- Balance simulation (`pnpm balance:simulate`) and calibration measurement.

## 5. Fixes found while hardening

- CI on the first push (`4b6d721`) failed: `PHASE_2D_PLAN.md` formatting; 2C-18/19 asserted the old key
  list (the coordination markers stay by design); WebKit reported aborted Next.js RSC prefetches as page
  errors (filtered by exact message only).
- Performance audit: `/practice` on a phone had CLS 0.28 (footer jump after hydration) → placeholder
  reserves the viewport, CLS 0.
- Release hygiene: the layout fixture and storage harness pages returned 404 in production, but their
  client code was still compiled into a static chunk. They are now aliased to empty stubs in non-harness
  builds (like the debug panel); `.next/static` contains no harness code.

## 6. Not done here (by design)

Balance changes, new rules or modes, answer-time changes, ruleset bump, Daily / Ranked / RP / accounts /
cloud, anti-cheat engine, Canvas renderer, data import, analytics, deployment, Phase 2D-2 decisions.
