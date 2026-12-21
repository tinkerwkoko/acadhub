import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ArrowRight, Menu } from 'lucide-react';
import { BrandLink } from '../components/BrandLogo';
import { MobileDrawer } from '../components/MobileDrawer';
import { useSession } from '../context/SessionContext';

const PUBLIC_NAV = [
  { to: '/about', label: 'About' },
  { to: '/courses', label: 'Courses' },
  { to: '/pods-matching', label: 'Study Pods & Matching' },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faq', label: 'FAQ' }
];

const FOOTER_SECTIONS = [
  {
    heading: 'Product',
    links: [
      { to: '/courses', label: 'Courses' },
      { to: '/pods-matching', label: 'Pods & Matching' },
      { to: '/how-it-works', label: 'How It Works' },
      { to: '/pricing', label: 'Pricing' }
    ]
  },
  {
    heading: 'Resources',
    links: [
      { to: '/about', label: 'About AcadHub' },
      { to: '/faq', label: 'FAQ & Contact' }
    ]
  },
  {
    heading: 'Legal',
    links: [
      { to: '/privacy', label: 'Privacy Policy' },
      { to: '/terms', label: 'Terms & Conditions' }
    ]
  }
] as const;

export function PublicLayout() {
  const { isAuthenticated } = useSession();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-body text-ink overflow-x-clip">
      <header className="sticky top-0 z-40 w-full bg-body/95 border-b border-divider/60 shadow-[0_2px_14px_-4px_rgba(29,25,23,0.05)]">
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-8 lg:px-12 xl:px-16 py-3.5 sm:py-5 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full bg-oat/70 hover:bg-oat text-ink transition-colors cursor-pointer shrink-0"
            >
              <Menu size={19} aria-hidden="true" />
            </button>
            <BrandLink />
          </div>

          <nav
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium"
            aria-label="Public site pages"
          >
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  isActive
                    ? 'text-wine font-bold transition-colors whitespace-nowrap'
                    : 'text-slateWarm hover:text-ink transition-colors whitespace-nowrap'
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAuthenticated ? (
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 sm:px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs sm:text-sm font-semibold transition-colors shadow-sm whitespace-nowrap"
              >
                <span>Dashboard</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/auth/login"
                  className="hidden sm:inline-flex min-h-[40px] items-center px-4 py-2 text-sm font-semibold text-slateWarm hover:text-ink transition-colors whitespace-nowrap"
                >
                  Log in
                </Link>
                <Link
                  to="/auth/signup"
                  className="inline-flex items-center min-h-[40px] px-3 sm:px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs sm:text-sm font-semibold transition-colors shadow-sm whitespace-nowrap"
                >
                  <span className="hidden min-[360px]:inline">Get started free</span>
                  <span className="min-[360px]:hidden">Get started</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Public Mobile Side Drawer */}
      <MobileDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        title="Menu"
        header={<BrandLink size="sm" />}
        footer={
          isAuthenticated ? (
            <Link
              to="/app"
              onClick={closeDrawer}
              className="w-full min-h-[44px] px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Go to Dashboard</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ) : (
            <div className="space-y-2.5">
              <Link
                to="/auth/signup"
                onClick={closeDrawer}
                className="w-full min-h-[44px] px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold inline-flex items-center justify-center transition-colors"
              >
                Get started free
              </Link>
              <Link
                to="/auth/login"
                onClick={closeDrawer}
                className="w-full min-h-[44px] px-5 py-2.5 rounded-full bg-white border border-divider/70 hover:bg-oat text-ink text-sm font-semibold inline-flex items-center justify-center transition-colors"
              >
                Log in
              </Link>
            </div>
          )
        }
      >
        <nav className="space-y-1" aria-label="Mobile Public Navigation">
          {PUBLIC_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={closeDrawer}
              className={({ isActive }) =>
                `w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm flex items-center transition-colors ${
                  isActive
                    ? 'font-semibold bg-wineSoft text-wineSoftInk'
                    : 'font-medium text-slateWarm hover:text-ink hover:bg-oat/70'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </MobileDrawer>

      <main className="flex-1">
        <Outlet />
      </main>

      {/* Responsive Structured Landing Footer */}
      <footer className="w-full bg-oat border-t border-divider/50 py-12 sm:py-14 mt-auto">
        <div className="w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 xl:px-16 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-3 max-w-sm">
              <BrandLink
                size="sm"
                tagline="A calm study platform built for university students."
              />
            </div>

            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8">
              {FOOTER_SECTIONS.map((section) => (
                <div key={section.heading} className="space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                    {section.heading}
                  </h2>
                  <ul className="space-y-2 text-xs text-slateWarm">
                    {section.links.map((item) => (
                      <li key={item.to}>
                        <Link
                          to={item.to}
                          className="inline-block py-1 hover:text-ink transition-colors"
                        >
                          {item.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-6 border-t border-divider/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-stoneWarm">
            <p>&copy; {new Date().getFullYear()} AcadHub. Built for focused university study.</p>
            <div className="flex flex-wrap items-center gap-5">
              <Link to="/privacy" className="hover:text-ink transition-colors">
                Privacy
              </Link>
              <Link to="/terms" className="hover:text-ink transition-colors">
                Terms
              </Link>
              <Link to="/faq" className="hover:text-ink transition-colors">
                Support
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
