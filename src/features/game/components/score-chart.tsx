'use client';
/** Score growth of this run, drawn from the real answer log (no sample data). */
import { useI18n } from '@/i18n/i18n-provider';
import type { ScorePoint } from '../presentation/result-model';

const W = 560;
const H = 260;
const PAD = { l: 44, r: 16, t: 16, b: 28 };

export function ScoreChart({ points }: { points: readonly ScorePoint[] }) {
  const { t, num } = useI18n();
  const max = Math.max(1, ...points.map((p) => p.score));
  const n = Math.max(1, points.length - 1);
  const x = (i: number) => PAD.l + (i / n) * (W - PAD.l - PAD.r);
  const y = (s: number) => PAD.t + (1 - s / max) * (H - PAD.t - PAD.b);
  const line = points
    .map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.score).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)} ${y(0)} L${x(0)} ${y(0)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const final = points[points.length - 1]?.score ?? 0;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={t('result.chartAria', { score: num(final), n: points.length - 1 })}
      data-testid="score-chart"
      className="h-full min-h-[220px] w-full"
      preserveAspectRatio="none"
    >
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#263449" strokeWidth="1" />
          <text
            x={PAD.l - 8}
            y={y(v) + 4}
            textAnchor="end"
            fill="#7486A0"
            fontSize="11"
            fontFamily="JetBrains Mono Variable, monospace"
          >
            {num(v)}
          </text>
        </g>
      ))}
      <path d={area} fill="rgba(45,212,191,.10)" />
      <path d={line} fill="none" stroke="#2DD4BF" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p, i) =>
        p.outcome === 'wrong' || p.outcome === 'timeout' ? (
          <rect
            key={i}
            x={x(i) - 4.5}
            y={y(p.score) - 4.5}
            width="9"
            height="9"
            transform={`rotate(45 ${x(i)} ${y(p.score)})`}
            fill={p.outcome === 'timeout' ? '#FBBF24' : '#F43F5E'}
          />
        ) : p.outcome === 'correct' ? (
          <circle key={i} cx={x(i)} cy={y(p.score)} r="3" fill="#2DD4BF" />
        ) : null,
      )}
      <text
        x={PAD.l}
        y={H - 8}
        fill="#7486A0"
        fontSize="11"
        fontFamily="JetBrains Mono Variable, monospace"
      >
        0
      </text>
      <text
        x={W - PAD.r}
        y={H - 8}
        textAnchor="end"
        fill="#7486A0"
        fontSize="11"
        fontFamily="JetBrains Mono Variable, monospace"
      >
        Q{points.length - 1}
      </text>
    </svg>
  );
}
