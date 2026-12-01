/**
 * `pnpm balance:simulate` — writes docs/analysis/gbs-0.1-simulation.{json,md}. Reproducible: fixed
 * seeds, fixed session counts. Simulated players are NOT real players (see balance-model.ts).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { RULESET_VERSION } from '../domain/types';
import { difficultyCurve, PLAYER_MODELS, summarize, type ModelSummary } from './balance-model';

const SESSIONS = 2000;
const BASE_SEED = 20261201;
const SHIFTS = [-0.5, 0, 0.5];

it('simulate GBS v0.1 with hypothetical player models', () => {
  const curve = difficultyCurve(30);
  const results: ModelSummary[] = [];
  for (const m of PLAYER_MODELS)
    for (const shift of SHIFTS) results.push(summarize(m, SESSIONS, BASE_SEED, shift));
  const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
  const f1 = (x: number) => x.toFixed(1);
  const lines = [
    `# GBS ${RULESET_VERSION} simulation (generated — do not edit)`,
    '',
    `Command: \`pnpm balance:simulate\` · ${SESSIONS} sessions per row · base seed ${BASE_SEED} · skill shifts ${SHIFTS.join(' / ')}.`,
    '**Hypothetical players — not real-player data, not a retention estimate, not validation.**',
    '',
    '## Difficulty curve (from `getDifficulty`)',
    '',
    '| Lv | Base (ms) | Digits | Direction | Height | Answer | Time (s) | Speed × Lv.1 | Δ speed | ≈ Travel (ms) | Changes vs previous | Index* |',
    '| --: | --: | --: | --- | --- | --- | --: | --: | --: | --: | --- | --: |',
    ...curve.map(
      (r) =>
        `| ${r.level} | ${r.baseDurationMs} | ${r.digits} | ${r.direction} | ${r.height} | ${r.answerMode} | ${r.answerTimeMs / 1000} | ${r.relativeSpeed.toFixed(2)} | ${r.speedChangePct ? `+${r.speedChangePct.toFixed(1)} %` : '—'} | ${Math.round(r.approxTravelMs)} | ${r.changes.join(', ') || '—'} | ${r.difficultyIndex.toFixed(2)} |`,
    ),
    '',
    '\\* hypothetical difficulty index of the model (balance-model.ts), only for ranking risk.',
    '',
    '## Simulated sessions',
    '',
    '| Model | Skill shift | Mean (s) | Median (s) | P90 (s) | Mean end Lv | Score P10 / P50 / P90 / max | Combo P50 / P90 | Lv.7 | Lv.15 | Lv.21 | Time-out rate |',
    '| --- | --: | --: | --: | --: | --: | --- | --- | --: | --: | --: | --: |',
    ...results.map(
      (r) =>
        `| ${r.model} | ${r.skillShift >= 0 ? '+' : ''}${r.skillShift} | ${f1(r.durationMeanS)} | ${f1(r.durationMedianS)} | ${f1(r.durationP90S)} | ${f1(r.levelMean)} | ${r.scoreP10} / ${r.scoreMedian} / ${r.scoreP90} / ${r.scoreMax} | ${r.comboMedian} / ${r.comboP90} | ${pct(r.reachLv7)} | ${pct(r.reachLv15)} | ${pct(r.reachLv21)} | ${pct(r.timeoutRate)} |`,
    ),
    '',
    '## End-level distribution (skill shift 0)',
    '',
    '| Model | ' + ['1', '2', '3', '4', '5', '6', '7–14', '15–20', '21+'].join(' | ') + ' |',
    '| --- |' + ' --: |'.repeat(9),
    ...results
      .filter((r) => r.skillShift === 0)
      .map(
        (r) =>
          `| ${r.model} | ` +
          ['1', '2', '3', '4', '5', '6', '7–14', '15–20', '21+']
            .map((b) => pct((r.endLevel[b] ?? 0) / r.sessions))
            .join(' | ') +
          ' |',
      ),
    '',
  ];
  mkdirSync('docs/analysis', { recursive: true });
  writeFileSync(
    'docs/analysis/gbs-0.1-simulation.json',
    JSON.stringify(
      { ruleset: RULESET_VERSION, sessions: SESSIONS, baseSeed: BASE_SEED, curve, results },
      null,
      2,
    ) + '\n',
  );
  writeFileSync('docs/analysis/gbs-0.1-simulation.md', lines.join('\n'));
  expect(results).toHaveLength(PLAYER_MODELS.length * SHIFTS.length);
});
