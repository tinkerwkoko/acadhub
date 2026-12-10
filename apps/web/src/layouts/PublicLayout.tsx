import { Link, NavLink, Outlet } from 'react-router';
import { BrandLogo } from '../components/BrandLogo';
import { useSession } from '../context/SessionContext';

const PUBLIC_NAV = [
  { to: '/about', label: 'About' },
  { to: '/courses', label: 'Courses' },
  { to: '/pods-matching', label: 'Study Pods & Matching' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faq', label: 'FAQ' }
];

export function PublicLayout() {
  const { isAuthenticated } = useSession();

  return (
    <div className="min-h-screen flex flex-col bg-body text-ink">
      <header className="sticky top-0 z-40 w-full bg-body/95 border-b border-divider/60 shadow-[0_2px_14px_-4px_rgba(29,25,23,0.06)]">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 py-5 flex items-center justify-between gap-6">
          <Link to="/" aria-label="acadhub home">
            <BrandLogo />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="Public site pages">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  isActive
                    ? 'text-wine font-bold transition-colors'
                    : 'text-slateWarm hover:text-ink transition-colors'
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/app"
                className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold transition-colors shadow-sm"
              >
                Go to Dashboard →
              </Link>
            ) : (
              <>
                <Link
                  to="/auth/login"
                  className="hidden sm:inline-flex px-4 py-2.5 text-sm font-semibold text-slateWarm hover:text-ink transition-colors"
                >
                  Log in
                </Link>
                <Link
                  to="/auth/signup"
                  className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold transition-colors shadow-sm"
                >
                  Get started free
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Mobile Public Nav */}
        <div className="md:hidden px-5 pb-3 flex items-center gap-2 overflow-x-auto text-xs font-semibold">
          {PUBLIC_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-full shrink-0 ${
                  isActive ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="w-full bg-oat py-12 mt-auto">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-slateWarm">
          <div className="flex items-center gap-3">
            <span className="font-bold text-base tracking-[-0.03em] text-ink">acadhub</span>
            <span>A calm study platform built for university students.</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Link to="/about" className="hover:text-ink">About</Link>
            <Link to="/courses" className="hover:text-ink">Courses</Link>
            <Link to="/pods-matching" className="hover:text-ink">Pods &amp; Matching</Link>
            <Link to="/pricing" className="hover:text-ink">Pricing</Link>
            <Link to="/faq" className="hover:text-ink">FAQ &amp; Contact</Link>
            <Link to="/privacy" className="hover:text-ink">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-ink">Terms &amp; Conditions</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
