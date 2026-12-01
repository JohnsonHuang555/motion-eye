# Motion Eye Design System (Phase 2B)

The source is Prototype V1.1, `css/tokens.css` and `components.css`. Its stated intent: **competitive,
calm and precise. A timing track, not a neon arcade.** The game area keeps only high-contrast white
digits.

All tokens live in `src/styles/globals.css` (`@theme` + `:root`). Components use Tailwind utilities
generated from those tokens, for example `bg-surface`, `text-text-2`, `rounded-lg`, `shadow-2` and
`animate-pop-in`. **Do not hard-code colours in components.**

The only exceptions are a few decorative SVGs that mirror the prototype artwork: the brand mark, the
step art and the score chart. Their colours are the same token values.

## Tokens

### Colour

| Token                                            | Value                             | Use                                                                |
| ------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------ |
| `bg`                                             | `#0B1120`                         | page background                                                    |
| `bg-deep`                                        | `#080D19`                         | deep background                                                    |
| `surface` / `surface-2` / `surface-3`            | `#151E2F` / `#1A2539` / `#22304A` | cards, raised and pressed surfaces                                 |
| `stage`                                          | `#0D1525`                         | game stage background                                              |
| `stage-tick`                                     | `#3B5070`                         | stage corner ticks                                                 |
| `primary` (+`-hover`, `-press`, `-ink`, `-soft`) | `#2DD4BF`                         | main actions, fixation, positive emphasis                          |
| `secondary` (+`-soft`)                           | `#60A5FA`                         | level, links, timer                                                |
| `success` (+`-soft`)                             | `#22C55E`                         | correct                                                            |
| `danger` (+`-soft`)                              | `#F43F5E`                         | wrong, last life, save failed                                      |
| `warning` (+`-soft`)                             | `#FBBF24`                         | time-out, combo, personal best, Coming Soon                        |
| `text` / `text-2` / `text-3`                     | `#F8FAFC` / `#94A3B8` / `#7486A0` | primary, secondary and tertiary text (`text-3` is 4.6 : 1 on `bg`) |
| `border` / `border-2` / `border-3`               | `#263449` / `#34465F` / `#4A5F80` | dividers, controls, hover                                          |
| `focus`                                          | `#93C5FD`                         | focus ring (2 px, offset 2 px)                                     |
| `scrim`                                          | `rgb(3 6 14 / .72)`               | dialog backdrop                                                    |

Colour is never the only signal:

- **Correct, wrong and time-out** each have their own icon (check, diamond ✕, clock) and their own word.
- **Lost lives** are drawn outlined and struck through.
- **The last life** has a text label.

### Typography

| Role                     | Family                  | Notes                                             |
| ------------------------ | ----------------------- | ------------------------------------------------- |
| UI (Latin)               | Inter Variable          | self-hosted (`@fontsource-variable/inter`)        |
| UI (Traditional Chinese) | Noto Sans TC Variable   | self-hosted (`@fontsource-variable/noto-sans-tc`) |
| Numbers, scores, answers | JetBrains Mono Variable | tabular numerals                                  |

About Noto Sans TC:

- It is about 4.3 MB in total, split into 108 `unicode-range` woff2 subsets. The browser downloads only
  the subsets that a page actually uses.
- It is used with `font-display: swap`.
- There is no CDN dependency; everything works offline and in the Docker production image.

The **game target font** is managed separately by the Phase 2A Target Font Policy
(`renderer/target-font.ts`):

- It is fixed for each session and decided before the target is measured.
- If it is not ready in time, an explicit fallback without JetBrains Mono is used.

UI fonts never influence the target.

Sizes:

- Hero title: `clamp(44px, 7.2vw, 88px)`, weight 900.
- Page titles: `clamp(28px, 3.4vw, 44px)`, weight 800.
- Body: 15–17 px.
- Labels: 12–14 px.
- Stage text: scales with container query units (`cqi`) so it follows the stage's size.

Large numbers (Phase 2B review P2-02):

| Where                             | Rule                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| HUD score / best (wide)           | full grouped number up to 999,999; from 1,000,000 compact, truncated (`1.25M`, `125萬`) |
| HUD score (`phone`, `land-short`) | full up to 99,999; from 100,000 compact (`999K`, `99.9萬`)                              |
| Screen readers                    | always the full value (`sr-only` text)                                                  |
| Result final score                | always the full number; size `min(clamp(64px, 9vw, 112px), 100cqi / (0.6 × chars))`     |
| Result stat cards                 | equal columns (`minmax(0,1fr)`), value size `clamp(20px, 6.2vw, 28px)`                  |

Lives, level and score keep priority. On `land-short` the combo multiplier pill and the "last life"
word become screen-reader text (the struck-through life icons stay). Scores are never capped.

### Spacing, radius, elevation, z-index, motion

- **Spacing:** Tailwind 4 px scale. The prototype values 4, 8, 12, 16, 24, 32, 48 and 64 all fall on it.
- **Radius:** `sm` 8, `md` 12, `lg` 16, `xl` 24 (and 14 or 18 for options and the stage).
- **Shadows:** `shadow-1` (cards, toast), `shadow-2` (dialog, launch bar), `shadow-glow` (mobile Play tab).
- **Z-index** (`:root`): `--z-stage-overlay` 5, `--z-nav` 20, `--z-dialog` 50, `--z-toast` 60, `--z-debug` 70.
- **Durations:** `--dur-fast` 120 ms, `--dur` 200 ms, `--dur-slow` 360 ms.
- **Easing:** `ease-out-soft`, `ease-standard`.
- **Animations:** `view-in`, `pop-in`, `fade-in`, `count-in` (countdown), `fb-in` (feedback), `bump` (score and combo), `pb-in` (best banner), `caret`.

### Breakpoints and variants

| Name               | Media query                        | Purpose                                                                   |
| ------------------ | ---------------------------------- | ------------------------------------------------------------------------- |
| `sm` / `md` / `lg` | 600 / 900 / 1200 px                | site layouts (the prototype's 599 / 899 px container breakpoints)         |
| `phone`            | `max-width: 599.98px` and portrait | game: one-row HUD, full-width stage, answers below                        |
| `land-short`       | landscape and `max-height: 500px`  | game: stage left, answers right, compact HUD (play/tutorial height `svh`) |
| `short`            | `max-height: 700px`                | game: shorter answer area                                                 |
| `can-hover`        | `hover: hover` and `pointer: fine` | keyboard hints, hover styles (hidden on touch)                            |

## Components

**Primitives (`src/ui`):**

- `Button` / `ButtonLink`: primary, secondary, ghost and danger variants; sizes sm, md, lg and xl; optional icon and `kbd` hint.
- `IconButton`: 44 × 44, accessible name required.
- `Card` / `Panel`.
- `Badge`: neutral, primary, blue, warn, danger, success and soon tones.
- `ComingSoon`.
- `Dialog`: focus moves in, Tab is trapped, Esc closes, focus returns afterwards; it becomes a bottom sheet below 600 px. While a modal dialog is open, game shortcuts are off (the run is never paused).
- `Toast`.
- `ProgressBar`, `SectionHeading`, `StatCard`, `EmptyState`, `LoadingState`.
- `BrandLogo` / `BrandMark`.
- `Icon`: an original set of 57 glyphs (Phase 2C added pause, stop, download, trash, database, sound, vibrate, contrast, medal, desktop, mobile, coffee). `LifeGlyph` is the life icon.
- Form controls (Phase 2C, `form-controls.tsx`, native elements): `Segmented` (radio group in a fieldset), `Slider` (range input + output), `Switch` (checkbox with `role=switch`). Every target ≥ 44 × 44 px; keyboard and touch work natively.
- `StatCard` `text` variant for dates / durations (smaller, wraps instead of clipping).

**Site (`src/site`):** `SiteHeader` (navigation, `LanguageSwitcher`, mobile tab bar), `SiteFooter`.

**Game (`src/features/game/components`):**

- HUD: `GameHud` (`LifeIndicator`, `LevelIndicator`, `ComboIndicator`, `ScoreDisplay`, `PersonalBestIndicator`).
- Stage: `GameStage`, `StageFrame` (a labelled region; decorative parts and the target are `aria-hidden`).
- Overlays: `CountdownOverlay`, `ReadyOverlay` (includes `ModeSwitchNotice`), `FeedbackOverlay`.
- Answering: `AnswerArea`, `AnswerOptions`, `AnswerInput`, `NumberKeypad`, `AnswerTimer`.
- End of run: `GameResult`, `ScoreChart`, `InterruptedView`, `ExitDialog`.

Not created because nothing uses them yet: `Tooltip` and `Tabs`. Native `title` and `aria-label`
attributes, and radio cards, cover the current needs. They will be added when a page needs them.

## High contrast (Phase 2C)

`html[data-contrast='high']` raises `text-2` / `text-3`, all border tokens, surfaces and the focus ring
(yellow, 3 px). Inside `[data-stage-standard]` (the stage) every token is reset to the standard values,
so the Classic stage background, ticks and the target's colour, font and size never change. Reduced
motion has a matching `html[data-motion='reduced']` block. New pages (Practice, Profile, History,
Settings, How to Play) use `text-text-2` for secondary text on surfaces so they pass axe colour contrast.
New charts (`TrendChart`) use token colours via CSS variables; no chart library.
