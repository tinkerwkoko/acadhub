/** A word with a pen line through it. */
export function Struck({ children }: { children: string }) {
  return (
    <span className="relative inline-block">
      {children}
      <svg aria-hidden="true" viewBox="0 0 300 40" preserveAspectRatio="none" className="strike absolute -inset-x-[4%] top-[44%] h-[0.3em] w-[108%] overflow-visible text-wineMuted">
        <path d="M4 25 C60 12 120 30 176 17 S262 12 296 20" fill="none" stroke="currentColor" strokeWidth="0.09em" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}
