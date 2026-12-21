import { Link } from 'react-router';

/**
 * Canonical public landing page route for the AcadHub brand logo and write-up.
 * Always navigates to `/` regardless of authentication state without signing the user out.
 */
export const BRAND_HOME_PATH = '/';

interface BrandLogoProps {
  size?: 'sm' | 'md';
  onDark?: boolean;
  showWordmark?: boolean;
}

export function BrandLogo({ size = 'md', onDark = false, showWordmark = true }: BrandLogoProps) {
  const dim = size === 'sm' ? 32 : 36;
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={dim} height={dim} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect width="64" height="64" rx="15" fill="#8E2D3E" />
        <path
          d="M31.1 10V24.9A2.45 2.45 0 1 0 32.9 24.9V10L46 41.2Q42.2 41.6 38.6 43.2C38.4 36.8 35.8 34 32 34C28.2 34 25.6 36.8 25.4 43.2Q21.8 41.6 18 41.2Z"
          fill="#FCF9EF"
        />
        <path
          d="M12.6 43.4C19.8 42.8 26.6 44.8 32 50C37.4 44.8 44.2 42.8 51.4 43.4L54.6 50.2C46.6 47.6 39 48.8 33.5 53.6H30.5C25 48.8 17.4 47.6 9.4 50.2Z"
          fill="#FCF9EF"
        />
      </svg>
      {showWordmark ? (
        <span
          className={`font-serif ${size === 'sm' ? 'text-xl' : 'text-2xl'} font-bold leading-none tracking-[-0.03em] ${
            onDark ? 'text-body' : 'text-ink'
          }`}
        >
          acadhub
        </span>
      ) : null}
    </span>
  );
}

interface BrandLinkProps extends BrandLogoProps {
  tagline?: string;
  className?: string;
  ariaLabel?: string;
}

export function BrandLink({
  size = 'md',
  onDark = false,
  showWordmark = true,
  tagline,
  className = '',
  ariaLabel = 'acadhub home'
}: BrandLinkProps) {
  return (
    <Link
      to={BRAND_HOME_PATH}
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-3 hover:opacity-90 transition-opacity ${className}`.trim()}
    >
      <BrandLogo size={size} onDark={onDark} showWordmark={showWordmark} />
      {tagline ? <span className="text-xs text-slateWarm">{tagline}</span> : null}
    </Link>
  );
}
