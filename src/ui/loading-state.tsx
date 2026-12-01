/** Neutral loading placeholder (no spinner flashing). `label` is announced politely. */
export function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="text-text-2 grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-3 font-semibold tracking-[.02em]">
        <span className="bg-primary block size-2.5 rounded-full" aria-hidden="true" />
        {label}
      </div>
    </div>
  );
}
