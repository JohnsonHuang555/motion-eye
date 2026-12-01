/** Small explanatory illustrations for "How it works" (decorative, Prototype V1.1 step art). */
export function StepArt({ step }: { step: 1 | 2 | 3 }) {
  const frame = (
    <rect x="2" y="2" width="156" height="92" rx="12" fill="#0D1525" stroke="#34465F" />
  );
  if (step === 1)
    return (
      <svg viewBox="0 0 160 96" aria-hidden="true" className="h-auto w-full">
        {frame}
        <path d="M80 34v28M66 48h28" stroke="#2DD4BF" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="80" cy="48" r="5" fill="#0B1120" stroke="#2DD4BF" strokeWidth="2" />
      </svg>
    );
  if (step === 2)
    return (
      <svg viewBox="0 0 160 96" aria-hidden="true" className="h-auto w-full">
        {frame}
        <text
          x="96"
          y="58"
          fill="#F8FAFC"
          fontFamily="JetBrains Mono Variable, monospace"
          fontWeight="700"
          fontSize="26"
        >
          5832
        </text>
        <path
          d="M20 48h52"
          stroke="#60A5FA"
          strokeWidth="2"
          strokeDasharray="4 5"
          strokeLinecap="round"
        />
        <path
          d="m66 43 7 5-7 5"
          fill="none"
          stroke="#60A5FA"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  const cells = [
    [18, 16, '5832'],
    [82, 16, '5823'],
    [18, 52, '5882'],
    [82, 52, '5332'],
  ] as const;
  return (
    <svg viewBox="0 0 160 96" aria-hidden="true" className="h-auto w-full">
      {frame}
      {cells.map(([x, y, label], i) => (
        <g key={label}>
          <rect
            x={x}
            y={y}
            width="60"
            height="28"
            rx="6"
            fill={i === 0 ? 'rgba(34,197,94,.16)' : '#151E2F'}
            stroke={i === 0 ? '#22C55E' : '#34465F'}
          />
          <text
            x={x + 30}
            y={y + 19}
            textAnchor="middle"
            fill="#F8FAFC"
            fontFamily="JetBrains Mono Variable, monospace"
            fontWeight="700"
            fontSize="13"
          >
            {label}
          </text>
        </g>
      ))}
    </svg>
  );
}
