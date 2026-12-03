# Phase 2D — Balance & QA: plan

Phase 2D turns the offline MVP (Phase 2C, PR #3) into a release candidate. It is split into three
sub-phases that run strictly in order. **Feature freeze** for the whole phase: Classic `gbs-0.1`
(scoring, 3 lives, +1 level per 2 correct, Lv.1–6 choice / Lv.7+ input, 5 s / 8 s, difficulty table),
the motion renderer, the mode policy, the practice configuration, Schema V2 and the design system are
not changed. Balance findings are recorded with evidence and candidate options for 2D-2.

## Sub-phases

| Sub-phase | Goal                                  | Scope                                                                                                                                                                                                                                                                                                                                                                                                                              | Depends on                          | Acceptance (summary)                                                                                                                                                   |
| --------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2D-1**  | Engineering hardening & QA foundation | TD-01 cross-tab storage coordination (locks, data epochs, async save lifecycle); repository snapshots; export historical completeness; cross-tab practice config / settings; flaky-test hardening; cross-browser smoke; frame-schedule simulation; motion calibration report; GBS v0.1 balance analysis + simulation; human playtest kit; local QA session export; real-device QA matrix; performance audit; release risk register | PR #3 merged                        | `PHASE_2D1_IMPLEMENTATION.md` + acceptance checklist in §24 of the 2D-1 brief: all tests green, CI green, no Classic rule change, every untested device marked NOT RUN |
| 2D-2      | Game balance & human playtesting      | Run `HUMAN_PLAYTEST_GUIDE.md` sessions, collect QA exports, analyse against `GAME_BALANCE_ANALYSIS.md`, decide GBS v0.2 (new ruleset version) or keep v0.1, decide competitive answer windows, practice presets (TD-09)                                                                                                                                                                                                            | 2D-1 tools; product-owner decisions | Decisions documented with real-player evidence; any rule change bumps the ruleset version with tests                                                                   |
| 2D-3      | Release acceptance                    | Real-device matrix (`REAL_DEVICE_QA.md`, TD-06 / TD-10), screen-reader pass, visual baseline approval (TD-05), prototype parity sign-off (TD-08), performance field targets, final risk review                                                                                                                                                                                                                                     | 2D-1 + 2D-2                         | Every release blocker in `RELEASE_RISK_REGISTER.md` closed or accepted by the product owner; real-device evidence attached                                             |

## Release blockers (tracked in `RELEASE_RISK_REGISTER.md`)

1. Cross-tab data loss (TD-01) — engineering fix in 2D-1; residual risk for browsers without Web Locks
   documented.
2. Real-device viewport / input (TD-06) — needs real devices (2D-3).
3. Visual baseline approval (TD-05) — product owner (2D-3).
4. Human validation of the GBS v0.1 difficulty curve, especially Lv.6 → Lv.7 (2D-2).

Not blockers by themselves: anti-cheat residual risk (offline build has no competitive results),
prototype pixel parity (TD-08, needs sign-off, not pixel identity), sound / haptics on devices without
support (graceful degradation).

## Out of scope for the whole phase

New modes, Daily / Ranked / RP / seasons, accounts, cloud sync, leaderboards, anti-cheat engine,
Canvas renderer, data import, analytics, ads, payments, production deployment. 2D-1 must not perform
2D-2 balance changes.
