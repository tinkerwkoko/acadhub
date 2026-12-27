interface FloatingInkFieldProps {
  variant?: 'auth' | 'onboarding';
}

export function FloatingInkField({ variant = 'auth' }: FloatingInkFieldProps) {
  const rightIllus = variant === 'auth' ? '/illustrations/partners.webp' : '/illustrations/quizzes.webp';

  return (
    <div className="hidden lg:block pointer-events-none select-none absolute inset-0 max-w-[1380px] mx-auto overflow-hidden">
      {/* Upper-Left Balanced Editorial Illustration */}
      <img
        src="/illustrations/hero-study.webp"
        alt=""
        className="float-slow absolute top-[12%] left-[6%] w-36 illus-blend opacity-85"
      />
      {/* Lower-Left Tiny Scattered Doodles */}
      <svg className="float-alt absolute top-[52%] left-[5%] w-12 opacity-75" viewBox="0 0 64 64" fill="none">
        <rect x="10" y="18" width="44" height="10" rx="3" fill="#F3ECDA" stroke="#1D1917" strokeWidth="2" />
        <rect x="14" y="30" width="40" height="10" rx="3" fill="#F7E8EB" stroke="#8E2D3E" strokeWidth="2" />
        <rect x="8" y="42" width="46" height="10" rx="3" fill="#FCF9EF" stroke="#1D1917" strokeWidth="2" />
      </svg>
      <svg className="float-slow absolute bottom-[18%] left-[13%] w-14 opacity-80" viewBox="0 0 72 72" fill="none">
        <rect x="12" y="10" width="38" height="48" rx="6" fill="#FCF9EF" stroke="#1D1917" strokeWidth="2" />
        <path d="M20 22h22M20 31h18M20 40h20" stroke="#1D1917" strokeWidth="2" strokeLinecap="round" />
        <circle cx="50" cy="48" r="11" fill="#F7E8EB" stroke="#8E2D3E" strokeWidth="2" />
        <path d="M45 48l3.5 3.5 6.5-7" stroke="#8E2D3E" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <svg className="float-alt absolute bottom-8 left-[6%] w-12 opacity-70" viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="34" r="18" fill="#F3ECDA" stroke="#1D1917" strokeWidth="2" />
        <path d="M32 24v10l7 4" stroke="#8E2D3E" strokeWidth="2.2" strokeLinecap="round" />
      </svg>

      {/* Upper-Right Tiny Scattered Doodles */}
      <svg className="float-alt absolute top-8 right-[14%] w-12 opacity-80" viewBox="0 0 64 64" fill="none">
        <path d="M12 46L44 14l8 8-32 32-10 2 2-10z" fill="#F7E8EB" stroke="#8E2D3E" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <svg className="float-slow absolute top-[22%] right-[6%] w-14 opacity-75" viewBox="0 0 64 64" fill="none">
        <path d="M16 22h24v20a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10V22z" fill="#F3ECDA" stroke="#1D1917" strokeWidth="2" />
        <path d="M40 26h5a5 5 0 0 1 0 10h-5" stroke="#1D1917" strokeWidth="2" />
      </svg>
      <svg className="float-alt absolute top-[45%] right-[12%] w-14 opacity-80" viewBox="0 0 64 64" fill="none">
        <rect x="8" y="16" width="32" height="22" rx="8" fill="#F3ECDA" stroke="#1D1917" strokeWidth="2" />
        <rect x="24" y="30" width="32" height="22" rx="8" fill="#F7E8EB" stroke="#8E2D3E" strokeWidth="2" />
      </svg>
      {/* Lower-Right Balanced Editorial Illustration */}
      <img
        src={rightIllus}
        alt=""
        className="float-slow absolute bottom-[12%] right-[6%] w-36 illus-blend opacity-85"
      />
    </div>
  );
}
