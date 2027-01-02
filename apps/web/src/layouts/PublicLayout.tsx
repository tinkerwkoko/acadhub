import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ArrowRight, Menu } from 'lucide-react';
import { BrandLink } from '../components/BrandLogo';
import { MobileDrawer } from '../components/MobileDrawer';
import { useSession } from '../context/SessionContext';

const PUBLIC_NAV = [
  { to: '/about', label: 'About' },
  { to: '/courses', label: 'Courses' },
  { to: '/pods-matching', label: 'Pods & Matching' },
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
    <div className="site min-h-screen flex flex-col bg-body text-ink overflow-x-clip">
      <header className="sticky top-0 z-40 w-full bg-body border-b border-divider shadow-[0_2px_14px_-4px_rgba(29,25,23,0.05)]">
        <div className="page py-3 lg:py-4 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="lg:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-full bg-oat hover:bg-divider text-ink transition-colors cursor-pointer shrink-0"
            >
              <Menu size={19} aria-hidden="true" />
            </button>
            <BrandLink />
          </div>

          <nav
            className="hidden lg:flex items-center gap-6 xl:gap-7 text-sm font-medium"
            aria-label="Public site pages"
          >
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  isActive
                    ? 'py-2 font-bold text-wine whitespace-nowrap'
                    : 'py-2 text-slateWarm hover:text-ink transition-colors whitespace-nowrap'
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
                className="btn btn-sm btn-primary whitespace-nowrap"
              >
                <span>Dashboard</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/auth/login"
                  className="hidden sm:inline-flex min-h-11 items-center px-4 py-2 text-sm font-semibold text-slateWarm hover:text-ink transition-colors whitespace-nowrap"
                >
                  Log in
                </Link>
                <Link
                  to="/auth/signup"
                  className="btn btn-sm btn-primary whitespace-nowrap"
                >
                  <span className="hidden min-[390px]:inline">Get started free</span>
                  <span className="min-[390px]:hidden">Get started</span>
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
        header={<BrandLink size="sm" onClick={closeDrawer} />}
        footer={
          isAuthenticated ? (
            <Link
              to="/app"
              onClick={closeDrawer}
              className="btn btn-primary w-full"
            >
              <span>Go to Dashboard</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          ) : (
            <div className="space-y-3">
              <Link
                to="/auth/signup"
                onClick={closeDrawer}
                className="btn btn-primary w-full"
              >
                Get started free
              </Link>
              <Link
                to="/auth/login"
                onClick={closeDrawer}
                className="btn btn-quiet w-full"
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
                `w-full min-h-11 px-4 py-3 rounded-xl text-base flex items-center transition-colors ${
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

      <main key={pathname} className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-oatDeep pt-12 lg:pt-16 pb-8">
        <div className="page">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-10 lg:pb-14">
            <p className="t-title max-w-[16ch]">Exam week is coming. Be ready.</p>
            <Link to={isAuthenticated ? '/app' : '/auth/signup'} className="btn btn-primary self-start sm:self-auto shrink-0">
              {isAuthenticated ? 'Go to Dashboard' : 'Get started free'}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
          <div className="flex flex-col lg:flex-row justify-between gap-8 border-t border-ink/10 pt-8">
            <div>
              <BrandLink size="sm" />
              <p className="mt-3 text-sm text-slateWarm">Built for university students.</p>
              <p className="mt-1 text-sm text-slateWarm">&copy; {new Date().getFullYear()} AcadHub</p>
              <p className="mt-1 text-sm text-slateWarm">
                Made by{' '}
                <a href="https://kosiso.site" className="underline underline-offset-4 hover:text-ink transition-colors">
                  Kosiso Amamchukwu
                </a>
              </p>
            </div>
            <nav aria-label="Footer" className="grid grid-cols-2 sm:flex gap-x-8 sm:gap-x-14 gap-y-6">
              {FOOTER_SECTIONS.map((section) => (
                <div key={section.heading} className="first:row-span-2">
                  <h2 className="text-sm font-bold">{section.heading}</h2>
                  <ul className="mt-1 text-sm text-slateWarm">
                    {section.links.map((item) => (
                      <li key={item.to}>
                        <Link to={item.to} className="inline-flex items-center min-h-8 hover:text-ink transition-colors">
                          {item.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
