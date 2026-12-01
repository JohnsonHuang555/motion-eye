# Roadmap

| Phase  | Goal                             | Main deliverables                                                                                                                                                       | Status           |
| ------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| **2A** | Project foundation & core engine | TypeScript domain engine, classic number mode, DOM renderer, deadlines & lifecycle, local records, minimal UI, debug panel, Docker, CI, tests                           | Done (PR #1)     |
| 2B     | Complete game UI                 | Prototype V1.1 visual design: home, mode select, tutorial, HUD polish, feedback animations, result screen, responsive & landscape layouts, accessibility pass, zh-TW/en | **This PR (#2)** |
| 2C     | Complete MVP                     | Practice mode, history & profile, achievements (local), settings (sound, motion, contrast), how-to-play; TD-03/TD-04                                                    | Next             |
| 2D     | Balance & QA                     | Player testing of GBS v0.1, telemetry plan, device matrix (iOS Safari, Android Chrome, desktop browsers), performance and readability tuning → GBS v0.2                 | Planned          |
| 3      | Public launch                    | Production hosting, monitoring, error reporting, privacy notice, analytics, SEO/OG                                                                                      | Planned          |
| 4      | Content expansion                | English words, Chinese terms (IME handling), shapes, mixed mode, time attack, survival                                                                                  | Planned          |
| 5      | Cloud features                   | Accounts, cloud sync, global leaderboards (today/week/all-time, device filters), daily challenge                                                                        | Planned          |
| 6      | Ranked                           | Asynchronous ranked seasons, placement, RP algorithm, rank tiers                                                                                                        | Planned          |
| 7      | Advanced play                    | Real-time multiplayer, boss rounds, curved motion, multiple targets                                                                                                     | Planned          |

Rules for every phase: work on a feature branch, ship with test evidence, keep GBS changes versioned,
do not start the next phase's features early.
