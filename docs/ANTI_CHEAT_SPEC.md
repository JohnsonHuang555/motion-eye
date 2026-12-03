# Motion Eye — Competitive integrity & anti-cheat specification

> **Status: specification only (Phase 2C).** Nothing in this document is implemented as an
> anti-cheat engine. It defines the threat model, the trust boundaries and the future server-authority
> design so that later phases (5 Cloud, 6 Ranked) start from explicit decisions.
>
> **Decision status labels (Phase 2C Review P3-01).** Only the principles in §0 and the trust
> boundaries in §2 are **Confirmed**. Everything about future Daily Challenge and Ranked _product
> rules_ is a **Proposed / Candidate Policy (TBD, requires product validation)** — see §3.5. No
> mitigation in this document removes all residual risk; server authority _reduces_ the risk of forged
> results but cannot guarantee a server implementation without vulnerabilities.

## 0. Principles

1. **A web page cannot stop a determined player from seeing what it shows.** Operating-system
   screenshots, screen recording, a phone camera pointed at the screen, DOM inspection, memory
   inspection and modified clients cannot be reliably prevented or detected by browser code.
   Canvas rendering, JavaScript obfuscation and DevTools detection raise effort slightly; **none of
   them is a security boundary.** We never claim that cheating can be fully prevented.
2. **Trust is decided on the server.** Only results produced under server authority (§3) can ever be
   verified, ranked or put on a leaderboard. Everything computed only on the client is _unverified_.
3. **Signals, not verdicts.** Behaviour analysis (§4) produces risk signals for review. Speed or high
   accuracy alone never proves cheating and never triggers an automatic ban.
4. **Minimal, proportionate data.** No raw keystroke logs, webcam, screen content or invasive device
   fingerprinting. Any future data collection needs a stated purpose, retention limit, privacy notice
   and an appeal process.

## 1. Threat model

Impact / likelihood: L = low, M = medium, H = high (for a future _ranked_ or _leaderboard_ context —
Classic Offline has no competitive impact today).

| #   | Threat                     | Attack surface                                            | Impact                    | Likelihood                       | Mitigation (planned)                                                                                                                         | Residual risk                                                                     | Phase             |
| --- | -------------------------- | --------------------------------------------------------- | ------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------- |
| 1   | OS screenshot              | Player captures the moving target                         | H                         | M                                | Short exposure (base time ≥ 480 ms), one pass, no replay; answer window opens only after exit; competitive answer-window experiment (§5)     | Cannot be prevented                                                               | 6                 |
| 2   | Screen recording           | Recorder replays the target frame by frame                | H                         | M                                | Same as 1; server-side timing (answer latency vs. travel) as a signal                                                                        | Cannot be prevented                                                               | 6                 |
| 3   | External camera            | Phone films the screen                                    | H                         | L–M                              | Same as 1; behaviour signals only                                                                                                            | Cannot be prevented or detected                                                   | 6                 |
| 4   | DOM inspection             | Target text is in the DOM while it moves                  | H                         | H                                | Server sends one question at a time (§3); content never present before playback; cleared after; optional server-rendered target image (§3.4) | Text / pixels visible during motion by design                                     | 5–6               |
| 5   | JS memory inspection       | Reading the question / answer / seed from memory          | H                         | M                                | No answer or future question on the client in ranked; validation on the server                                                               | Current question is necessarily on the client                                     | 5–6               |
| 6   | Client code modification   | Patched bundle slows motion, auto-answers, alters scoring | H                         | M                                | Server computes score, deadlines and validation; client values are display only                                                              | Display can be faked locally; it never counts                                     | 5–6               |
| 7   | Timer manipulation         | Changing `performance.now`, throttling rAF, slow-motion   | H                         | M                                | Server deadlines with a latency policy; server measures dispatch → answer time                                                               | Small skew within the latency allowance                                           | 5–6               |
| 8   | LocalStorage modification  | Editing records / bests                                   | M (local) / none (server) | H                                | Local data is labelled unverified; never imported into leaderboards; structural validation only                                              | Players can edit their own local view                                             | 2C (labelling), 5 |
| 9   | OCR                        | Software reads the target from screen captures            | H                         | M                                | Same as 1–4; behaviour signals (latency distribution vs. difficulty)                                                                         | Cannot be prevented                                                               | 6                 |
| 10  | AI bot                     | Vision model reads and answers automatically              | H                         | M                                | Behaviour signals; rate limits; optional human challenge before ranked queue (to be evaluated)                                               | Hard to distinguish strong humans from bots                                       | 6                 |
| 11  | Automated input            | Scripts submit answers / inputs                           | H                         | M                                | Server validation, rate limits, input-interval signals                                                                                       | Scripted correct answers look like fast humans                                    | 6                 |
| 12  | API request forgery        | Crafted requests claim results                            | H                         | H (if the API trusts the client) | Server-generated session & questions, signed per-question tokens, server-side scoring                                                        | Reduced, not zero: server auth / validation / token-handling bugs remain possible | 5                 |
| 13  | Replay attack              | Re-sending an earlier valid answer / session              | H                         | M                                | Idempotency keys, single-use question tokens, ordering checks, session expiry                                                                | Implementation errors in token, ordering or expiry checks                         | 5                 |
| 14  | Seed prediction            | Deriving future questions from a seed                     | H                         | M                                | Ranked: no seed and no future question on the client; server RNG                                                                             | Weak or leaked server RNG / keys                                                  | 5–6               |
| 15  | Multiple accounts          | Many attempts, keep the best                              | M                         | H                                | Attempt limits and account requirements — **Candidate Policy, TBD** (§3.5); e.g. a limited number of counted attempts per period             | Determined users can still create accounts                                        | 5–6               |
| 16  | Ranked session abandonment | Quit when a run goes badly                                | M                         | H                                | Server-side abandonment policy — **Proposed, TBD** (§3.5); e.g. an abandoned session could count with its state at abandonment               | Network-loss false positives need an appeal path                                  | 6                 |

## 2. Trust boundaries

| Context                     | Where rules run                                                    | Data                                     | Competitive eligibility                                           |
| --------------------------- | ------------------------------------------------------------------ | ---------------------------------------- | ----------------------------------------------------------------- |
| **Classic Offline** (today) | Client engine                                                      | LocalStorage, **unverified client data** | None — personal records only; never imported into any leaderboard |
| **Practice**                | Client engine (practice policy)                                    | Separate practice storage                | **Never** eligible                                                |
| **Tutorial**                | Client, isolated                                                   | Tutorial progress only                   | **Never** eligible                                                |
| **Debug / test harness**    | Client, debug sessions                                             | Never stored                             | **Never** eligible                                                |
| Future **Classic Online**   | Server authority (§3)                                              | Server                                   | Eligible for leaderboards if the session is verified              |
| Future **Daily Challenge**  | Server authority; question set and counted attempts **TBD** (§3.5) | Server                                   | Eligible only if verified (rules TBD)                             |
| Future **Ranked**           | Server authority; RP / placement / eligibility **TBD** (§3.5)      | Server                                   | Eligible only if verified and not flagged (rules TBD)             |

Rules:

- Local history can be exported (Phase 2C) but **can never become a verified result**; a future import
  (not implemented) would only restore local, unverified data.
- Practice, Tutorial and Debug results are structurally separated today (separate storage, the Classic
  repository rejects any non-Classic result) and stay ineligible forever.

## 3. Future server authority (design)

### 3.1 Session

- The server creates the session id, chooses the ruleset version and owns the RNG (no seed is sent
  to the client in competitive modes).
- Questions are dispatched **one at a time**. The client never holds a future question or a seed
  that predicts it. Each question carries a single-use, signed token (session, index, issued-at).
- Even with one-at-a-time dispatch, **the current question is necessarily on the client while it is
  displayed** (DOM text or pixels). This limit is accepted and documented; it is the reason behaviour
  signals and short exposure matter.

### 3.2 Answers, scoring and time

- Answers are validated on the server (string comparison, leading zeros, length) and the score is
  computed on the server with the ruleset version of the session. Client score is display only.
- **Round ordering**: a question can be answered only after it was dispatched and only once; out-of-
  order or duplicate submissions are rejected (idempotency key per question).
- **Deadline policy**: the server records dispatch time and the client reports playback end; the
  answer deadline is enforced server-side as `dispatch + travel + answer window + latency allowance`.
- **Network latency policy** (_Proposed, TBD_): a bounded allowance measured per session (e.g. from a
  pre-run round trip sample); latency above a threshold could mark the session as not eligible rather
  than penalising the player silently.
- **Replay protection & rate limiting**: single-use tokens, per-account and per-IP request limits,
  session expiry (e.g. 30 min).
- **Abandonment** (_Proposed, TBD_ — §3.5): a competitive session not completed before expiry is
  closed by the server; whether and how it counts (current state, penalty, disconnect exception) is a
  product decision that is not made yet.
- **Verified result**: produced only by the server after the last settlement; it records ruleset,
  session id, timings and an eligibility flag. **Leaderboard eligibility** is a separate decision
  (verified + not flagged + within attempt limits).

### 3.3 What stays on the client

Rendering (motion is still time-based and fair across devices), input, local display of HUD values,
and an _estimate_ of the score. None of it is trusted.

### 3.4 Server-generated target image (evaluation only)

The server could render each target to an image (or short sprite) so the DOM never contains the
digits as text. Costs: server CPU / CDN per question, latency before every round, font consistency,
accessibility impact. Benefit: removes the trivial DOM read; **does not** stop screenshots, recording,
cameras or OCR. Decision deferred to Phase 6 after measuring the real cheating rate. Not implemented.

### 3.5 Undecided competitive policies (Proposed / Candidate — TBD)

These are **not specifications**. They need product design and validation with real players before
Phase 5 / 6. Nothing here may be implemented or communicated as a rule.

| Area            | Open question                                                    | Status                                  |
| --------------- | ---------------------------------------------------------------- | --------------------------------------- |
| Daily Challenge | How many counted attempts per day (one? several?)                | TBD — Requires Product Validation       |
| Daily Challenge | Can it be replayed (uncounted) after the counted attempt?        | TBD                                     |
| Daily Challenge | Keep the first result or the best one?                           | TBD                                     |
| Daily Challenge | Identical questions for everyone, or equivalent-difficulty sets? | Candidate Policy — needs fairness study |
| Daily Challenge | How to limit answer sharing and memorised question sets          | Proposed mitigations only (TBD)         |
| Ranked          | RP algorithm                                                     | TBD                                     |
| Ranked          | Abandonment penalty                                              | Proposed (TBD)                          |
| Ranked          | Network disconnect policy                                        | TBD                                     |
| Ranked          | Reconnect policy                                                 | TBD                                     |
| Ranked          | Placement matches                                                | TBD                                     |
| Ranked          | Suspicious result review process                                 | Proposed (TBD) — must include appeals   |
| Ranked          | Match / queue eligibility (account age, verification, latency)   | Candidate Policy (TBD)                  |
| Ranked          | Competitive answer window (§5)                                   | Experiment only — Requires Validation   |

**Confirmed principles** (independent of the open questions above):

- Server authority for every competitive result; the client's results are never trusted.
- Practice, Tutorial and Debug are never eligible for any ranking.
- LocalStorage history is never imported into an official leaderboard.
- Screenshots, recordings and external cameras cannot be fully prevented by a web page.
- Behaviour analysis produces risk signals only; a suspicious signal is not proof of cheating.
- No invasive monitoring (webcam, screen content, raw keystroke streams, invasive fingerprints).

## 4. Behaviour analysis (future)

Candidate signals (risk scores for review, never automatic verdicts):

- answer latency after the target exits, per difficulty;
- input interval regularity (digit-to-digit timing);
- accuracy by difficulty compared with the population;
- attempt frequency and time-of-day patterns;
- frame quality (playback diagnostics: dropped frames, slow-motion indicators);
- abnormal session patterns (repeated abandonment, impossible streaks across sessions).

Constraints:

- Fast answers or high accuracy alone never establish cheating.
- Not collected now, and never collected in future without need: raw keyboard event streams,
  recordings, webcam, screen content, invasive fingerprints.
- Before any collection: define the minimal data, retention period, privacy notice and an appeal
  process.

## 5. Answer-window experiment (not a rule)

Shorter answer windows for competitive modes reduce the time available to consult a screenshot. These
candidates are **not rules** and do not change Classic (which keeps 5 s choice / 8 s typed):

| Answer mode | Candidate time |
| ----------- | -------------: |
| Choice      |            3 s |
| 3 digits    |            3 s |
| 4 digits    |          3.5 s |
| 5 digits    |            4 s |
| 6 digits    |          4.5 s |
| 7 digits    |            5 s |
| 8 digits    |          5.5 s |

Phase 2D can measure the load on normal players with **Practice → Custom timer** (2–15 s). The final
competitive windows are decided only after real player testing.

## 6. Current implementation status (Phase 2C)

- Implemented: data isolation (Practice / Tutorial / Debug never become Classic records), local data
  labelled `local-unverified` in exports, no import, no client claims of verified results.
- Not implemented (by design): server authority, tokens, behaviour analysis, OCR / screenshot / webcam
  detection, server-rendered targets, anti-cheat engine.
- Phase 2C Review (P3-01): undecided Daily Challenge / Ranked rules re-labelled as Proposed / TBD
  (§3.5); "no residual risk" statements removed (threats 12–14). Specification only — no new
  anti-cheat feature.

### Phase 2D-1 additions

- Local QA diagnostics (`HUMAN_PLAYTEST_GUIDE.md` §6) are marked `local-unverified-qa`, live only in the
  tab's memory, contain no shown numbers / answers / key events / fingerprints and are never eligible for
  any ranking. Frame-quality figures (long frames, duration error) are diagnostics only: no threshold
  disqualifies a run or flags cheating — device performance is not evidence of cheating, and any future
  competitive threshold needs real-device and fairness validation first.
- The competitive answer-window candidates (§5) are to be measured with Practice custom timers in
  Phase 2D-2 (whole seconds; half-second candidates bracketed). Classic answer times are unchanged.
