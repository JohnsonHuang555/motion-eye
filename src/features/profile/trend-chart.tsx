'use client';
/**
 * Small SVG line chart for real record series (Phase 2C) — same technique as the result ScoreChart,
 * no chart library. Handles empty data, a single point and narrow screens; it has no animation, so
 * reduced motion needs nothing special. Colours come from design tokens.
 */
import type { TrendPoint } from './profile-model';

const W = 640;
const H = 240;
const PAD = { l: 48, r: 16, t: 16, b: 26 };

export function TrendChart({
  points,
  format,
  label,
  maxValue,
  testId,
}: {
  points: readonly TrendPoint[];
  format: (v: number) => string;
  label: string;
  /** Fixed top of the scale (e.g. 1 for accuracy); otherwise the series maximum. */
  maxValue?: number | undefined;
  testId?: string | undefined;
}) {
  const max = Math.max(maxValue ?? 0, ...points.map((p) => p.value), maxValue ? 0 : 1);
  const n = points.length;
  const x = (i: number) =>
    n <= 1 ? (PAD.l + W - PAD.r) / 2 : PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const line = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`)
    .join(' ');
  const ticks = [0, 0.5, 1].map((f) => max * f);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      data-testid={testId}
      data-points={n}
      className="h-auto w-full"
    >
      {ticks.map((v) => (
        <g key={v}>
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--color-border)"
            strokeWidth="1"
          />
          <text
            x={PAD.l - 8}
            y={y(v) + 4}
            textAnchor="end"
            fill="var(--color-text-3)"
            fontSize="12"
            fontFamily="var(--font-mono)"
          >
            {format(v)}
          </text>
        </g>
      ))}
      {n > 1 && (
        <path
          d={line}
          fill="none"
          stroke="var(--color-secondary)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      )}
      {points.map((p, i) => (
        <circle
          key={p.sessionId}
          cx={x(i)}
          cy={y(p.value)}
          r={n > 40 ? 2 : 3.5}
          fill="var(--color-secondary)"
        />
      ))}
      <text x={PAD.l} y={H - 6} fill="var(--color-text-3)" fontSize="12">
        {n > 0 ? '1' : ''}
      </text>
      <text x={W - PAD.r} y={H - 6} textAnchor="end" fill="var(--color-text-3)" fontSize="12">
        {n > 1 ? String(n) : ''}
      </text>
    </svg>
  );
}
