interface SegmentsProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** A row of choices where a wine pill slides under the chosen one. */
export function Segments<T extends string>({ label, options, value, onChange, className = 'bg-oat' }: SegmentsProps<T>) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      role="group"
      aria-label={label}
      className={`relative inline-grid rounded-full p-1 ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 rounded-full bg-wine transition-transform duration-240"
        style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative min-h-11 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors cursor-pointer sm:px-5 ${
            value === o.value ? 'text-white' : 'text-slateWarm hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
