interface BrandLogoProps {
  size?: 'sm' | 'md';
  onDark?: boolean;
}

export function BrandLogo({ size = 'md', onDark = false }: BrandLogoProps) {
  const dim = size === 'sm' ? 30 : 34;
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={dim} height={dim} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect width="36" height="36" rx="10" fill="#8E2D3E" />
        <path
          d="M9.5 25.5V13.8C9.5 11.7 11.2 10 13.3 10H17.2V25.5H9.5Z"
          stroke="#FCF9EF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M26.5 25.5V13.8C26.5 11.7 24.8 10 22.7 10H18.8V25.5H26.5Z"
          stroke="#FCF9EF"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M13 21.5L18 13.2L23 21.5"
          stroke="#FCF9EF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`${size === 'sm' ? 'text-lg' : 'text-xl'} font-bold tracking-[-0.035em] ${
          onDark ? 'text-body' : 'text-ink'
        }`}
      >
        acadhub
      </span>
    </span>
  );
}
