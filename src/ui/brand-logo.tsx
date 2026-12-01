import Link from 'next/link';

/** Brand mark — eye aperture with a speed slit (original, Prototype V1.1). */
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="flex-none">
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#151E2F" stroke="#263449" />
      <path
        d="M6 20c3.6-6 8.3-9 14-9s10.4 3 14 9c-3.6 6-8.3 9-14 9S9.6 26 6 20z"
        fill="none"
        stroke="#2DD4BF"
        strokeWidth="2.4"
      />
      <circle cx="20" cy="20" r="4.6" fill="#2DD4BF" />
      <path d="M1 20h7" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M3 15.5h4M3 24.5h4"
        stroke="#60A5FA"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".7"
      />
    </svg>
  );
}

export function BrandLogo({ label }: { label: string }) {
  return (
    <Link href="/" className="text-text flex items-center gap-2.5 no-underline" aria-label={label}>
      <BrandMark />
      <span className="flex flex-col leading-[1.05]">
        <b className="text-[17px] font-extrabold tracking-[-.01em]">Motion Eye</b>
        <small className="text-text-2 text-[11.5px] font-medium tracking-[.06em]">極速之眼</small>
      </span>
    </Link>
  );
}
