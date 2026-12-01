/**
 * Original stroke icon set (24×24, 1.8 stroke) — same glyphs as Prototype V1.1 `js/ui/icons.js`.
 * Decorative by default (aria-hidden); give the surrounding control an accessible name.
 */
import type { SVGProps } from 'react';

const PATHS = {
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M10 21v-6h4v6" />
    </>
  ),
  play: (
    <>
      <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" />
    </>
  ),
  ranked: (
    <>
      <path d="M12 2.5 20 6v6c0 5-3.5 8.3-8 9.5C7.5 20.3 4 17 4 12V6z" />
      <path d="m8 13 4-3.5 4 3.5" />
      <path d="m8 16.5 4-3.5 4 3.5" />
    </>
  ),
  board: (
    <>
      <path d="M8 21V10h8v11" />
      <path d="M2.5 21v-6H8" />
      <path d="M16 21v-8h5.5v8" />
      <path d="M1.5 21h21" />
      <path d="m12 2.6.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2L9.1 4.8l2-.3z" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.5-2.7 4" />
      <path d="M12 17.6v.1" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5c2.6 2.7 3.9 5.9 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-5.9-3.9-9.5S9.4 5.2 12 2.5z" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12M18 6 6 18" />
    </>
  ),
  check: (
    <>
      <path d="m4.5 12.5 5 5 10-11" />
    </>
  ),
  x: (
    <>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 6.5V12l3.5 2.5" />
    </>
  ),
  restart: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3 3.5v5h5" />
    </>
  ),
  exit: (
    <>
      <path d="M14 4h5v16h-5" />
      <path d="M10 8l-4 4 4 4" />
      <path d="M6 12h10" />
    </>
  ),
  chev: (
    <>
      <path d="m9 5 7 7-7 7" />
    </>
  ),
  chevl: (
    <>
      <path d="m15 5-7 7 7 7" />
    </>
  ),
  chevd: (
    <>
      <path d="m5 9 7 7 7-7" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>
  ),
  bolt: (
    <>
      <path d="M13 2.5 4.5 13.5H12L11 21.5l8.5-11H12z" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="m8.2 10.8 7.6-4.6M8.2 13.2l7.6 4.6" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" />
      <path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" />
    </>
  ),
  flame: (
    <>
      <path d="M12 21.5c4 0 7-2.8 7-6.8 0-4.5-4-6.5-4.5-11.2C11 5.5 9.5 8.5 9.5 10.5 8.3 9.8 7.5 8.6 7.3 7 5.9 8.6 5 10.7 5 14.7c0 4 3 6.8 7 6.8z" />
    </>
  ),
  star: (
    <>
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 11v6M12 7.5v.1" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 22 20.5H2z" />
      <path d="M12 10v4.5M12 17.5v.1" />
    </>
  ),
  tab: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
      <path d="M2.5 9h19M8 4.5V9" />
    </>
  ),
  rotate: (
    <>
      <rect x="7" y="2.5" width="10" height="16" rx="2" />
      <path d="M20.5 13a8.5 8.5 0 0 1-8.5 8.5" />
      <path d="m14.5 19 -2.5 2.5 2.5 2.5" />
    </>
  ),
  bug: (
    <>
      <rect x="7" y="7" width="10" height="13" rx="5" />
      <path d="M9 7a3 3 0 0 1 6 0M3 13h4M17 13h4M4 7l3 2M20 7l-3 2M4 19l3-2M20 19l-3-2M12 11v9" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2" y="6" width="20" height="13" rx="2.5" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14.5h6" />
    </>
  ),
  backspace: (
    <>
      <path d="M21 5H9l-6.5 7L9 19h12z" />
      <path d="m12 9 6 6M18 9l-6 6" />
    </>
  ),
  up: (
    <>
      <path d="m6 14 6-6 6 6" />
    </>
  ),
  eye: (
    <>
      <path d="M1.8 12C4.4 7.2 8 5 12 5s7.6 2.2 10.2 7c-2.6 4.8-6.2 7-10.2 7s-7.6-2.2-10.2-7z" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  motion: (
    <>
      <path d="M3 8h6M2 12h8M3 16h6" />
      <path d="M13 7.5h4.5a4.5 4.5 0 0 1 0 9H13z" />
    </>
  ),
  word: (
    <>
      <path d="M3 18 7.5 6 12 18M4.6 14h5.8" />
      <path d="M15 12.5a3 3 0 1 1 0 4.5V10m0 8v-1" />
    </>
  ),
  shape: (
    <>
      <path d="m7 3.5 5 8.5H2z" />
      <circle cx="17.5" cy="7.5" r="4" />
      <rect x="12.5" y="14" width="8" height="7" rx="1" />
    </>
  ),
  mixed: (
    <>
      <path d="M4 4h6v6H4zM14 14h6v6h-6z" />
      <path d="M17 4v6M14 7h6M4 17h6" />
    </>
  ),
  hash: (
    <>
      <path d="M9 3 7 21M17 3l-2 18M3.5 8.5h17M3 15.5h17" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13.5" r="8" />
      <path d="M12 9.5v4l2.5 1.5M9.5 2.5h5" />
    </>
  ),
  infinity: (
    <>
      <path d="M7.5 15.5C5 15.5 3 14 3 12s2-3.5 4.5-3.5c4 0 5 7 9 7 2.5 0 4.5-1.5 4.5-3.5s-2-3.5-4.5-3.5c-4 0-5 7-9 7z" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </>
  ),
  trend: (
    <>
      <path d="m3 17 6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9.5 5-9.5 5-9.5-5z" />
      <path d="m2.5 13 9.5 5 9.5-5" />
    </>
  ),
  minus: (
    <>
      <path d="M5 12h14" />
    </>
  ),
  pause: (
    <>
      <path d="M9 5v14M15 5v14" />
    </>
  ),
  stop: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19.5h14" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M9.5 7V4.5h5V7" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="2.8" />
      <path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" />
    </>
  ),
  sound: (
    <>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  vibrate: (
    <>
      <rect x="7.5" y="3.5" width="9" height="17" rx="2" />
      <path d="M4 8.5v7M20 8.5v7" />
    </>
  ),
  contrast: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" />
    </>
  ),
  medal: (
    <>
      <circle cx="12" cy="15" r="5" />
      <path d="M8.5 11 6 3.5h4.5L12 8M15.5 11 18 3.5h-4.5L12 8" />
    </>
  ),
  desktop: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16.5V20" />
    </>
  ),
  mobile: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.2" />
      <path d="M11 17.5h2" />
    </>
  ),
  coffee: (
    <>
      <path d="M5 9.5h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M11 3.5v2.5M14 3.5v2.5" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  className = 'size-5',
  ...rest
}: { name: IconName } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}

/** Life marker — an "eye lens": filled when available, outlined and struck through when lost. */
export function LifeGlyph({
  lost,
  className = 'size-[26px]',
}: {
  lost: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 26 26" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M2 13C5 7.6 8.8 5 13 5s8 2.6 11 8c-3 5.4-6.8 8-11 8S5 18.4 2 13z"
        fill={lost ? 'none' : 'currentColor'}
        fillOpacity={0.22}
        stroke="currentColor"
        strokeWidth={2}
      />
      {lost ? (
        <path d="M6 20 20 6" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      ) : (
        <circle cx={13} cy={13} r={3.6} fill="currentColor" />
      )}
    </svg>
  );
}
