import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  Timer,
  Users
} from 'lucide-react';
import { BrandLink } from '../components/BrandLogo';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MobileDrawer } from '../components/MobileDrawer';
import { useSession } from '../context/SessionContext';
import { describeSignOutOutcome } from '../lib/authLifecycle';

// Exact locked order: Dashboard -> Courses -> Library -> Pods & Partners -> Messages -> Study Timer -> Analytics
const APP_NAV = [
  { to: '/app', label: 'Dashboard', end: true, icon: LayoutDashboard },
  { to: '/app/courses', label: 'Courses', end: false, icon: BookOpen },
  { to: '/app/library', label: 'Library', end: false, icon: Library },
  { to: '/app/pods-partners', label: 'Pods & Partners', end: false, icon: Users },
  { to: '/app/messages', label: 'Messages', end: false, icon: MessageSquare },
  { to: '/app/timer', label: 'Study Timer', end: false, icon: Timer },
  { to: '/app/analytics', label: 'Analytics', end: false, icon: BarChart3 }
];

export function AppLayout() {
  const { profile, signOut, showToast } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // Automatically close mobile drawer whenever navigation completes
  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleConfirmSignOut = async () => {
    if (signingOut) return;
    setSignOutError(null);
    setSigningOut(true);
    try {
      const result = await signOut({ silent: true });
      const outcomeMessage = describeSignOutOutcome(result, 'standard');
      if (result.status === 'failed') {
        setSignOutError(outcomeMessage);
        showToast(outcomeMessage);
        return;
      }
      setConfirmSignOutOpen(false);
      setMenuOpen(false);
      setDrawerOpen(false);
      showToast(outcomeMessage);
      navigate('/', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-body text-ink overflow-x-clip">
      <header className="sticky top-0 z-40 w-full bg-body/95 border-b border-divider/60 shadow-[0_2px_14px_-4px_rgba(29,25,23,0.05)]">
        <div className="w-full max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 lg:gap-7 min-w-0">
            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full bg-oat/70 hover:bg-oat text-ink transition-colors cursor-pointer shrink-0"
            >
              <Menu size={19} aria-hidden="true" />
            </button>

            <BrandLink size="sm" />

            {/* Desktop Navigation */}
            <nav
              className="hidden lg:flex items-center gap-1 text-sm"
              aria-label="Student App Navigation"
            >
              {APP_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-3 py-2 rounded-full transition-colors whitespace-nowrap ${
                      isActive
                        ? 'font-semibold bg-wineSoft text-wineSoftInk'
                        : 'font-medium text-slateWarm hover:text-ink hover:bg-oat/50'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <Link
              to="/app/analytics"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-divider/60 text-xs font-semibold text-ink hover:bg-oatSoft transition-colors"
            >
              <span className="text-stoneWarm font-normal">Tier:</span>
              <span className="text-wine font-bold">{profile.tier}</span>
            </Link>

            {/* Profile Dropdown Menu */}
            <div className="relative pl-2 border-l border-divider/50" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                className="flex items-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <div className="text-right hidden sm:block max-w-[160px]">
                  <p className="text-xs font-bold text-ink leading-tight truncate">
                    {profile.fullName}
                  </p>
                  <p className="text-[11px] text-stoneWarm truncate">{profile.programmeLabel}</p>
                </div>
                <div className="w-9 h-9 rounded-full bg-wine text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {profile.initials}
                </div>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`hidden sm:block text-stoneWarm transition-transform ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-3 w-64 max-w-[calc(100vw-2rem)] card-float p-2.5 z-50 border border-divider/60 step-enter"
                >
                  <div className="px-3 py-2.5 border-b border-divider/50">
                    <p className="text-sm font-bold text-ink truncate">{profile.fullName}</p>
                    <p className="text-xs text-slateWarm truncate">
                      {profile.email || profile.programmeLabel}
                    </p>
                    <span className="mt-2 inline-block px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
                      {profile.tier} Tier · {profile.programmeLabel}
                    </span>
                  </div>

                  <div className="py-1.5 space-y-1">
                    <Link
                      to="/app/settings"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-ink hover:bg-body flex items-center gap-2.5 transition-colors"
                    >
                      <Settings size={15} className="text-wine" aria-hidden="true" />
                      <span>Account &amp; Settings</span>
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setSignOutError(null);
                        setConfirmSignOutOpen(true);
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-wine hover:bg-wineSoft/70 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <LogOut size={15} aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Side Drawer */}
      <MobileDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        title="Navigation"
        header={<BrandLink size="sm" />}
        footer={
          <div className="space-y-1.5">
            <Link
              to="/app/settings"
              onClick={closeDrawer}
              className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl text-xs font-semibold text-ink hover:bg-oat flex items-center gap-2.5 transition-colors"
            >
              <Settings size={16} className="text-wine" aria-hidden="true" />
              <span>Account &amp; Settings</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setSignOutError(null);
                setConfirmSignOutOpen(true);
              }}
              className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl text-xs font-semibold text-wine hover:bg-wineSoft/70 flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        }
      >
        <div className="mb-4 p-3.5 rounded-2xl bg-white border border-divider/50 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-wine text-white flex items-center justify-center text-xs font-bold shrink-0">
            {profile.initials}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink truncate">{profile.fullName}</p>
            <p className="text-xs text-slateWarm truncate">{profile.programmeLabel}</p>
            <p className="text-[11px] font-semibold text-wine mt-0.5">{profile.tier} Tier</p>
          </div>
        </div>

        <nav className="space-y-1" aria-label="Mobile Student Navigation">
          {APP_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={closeDrawer}
                className={({ isActive }) =>
                  `w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm flex items-center gap-3 transition-colors ${
                    isActive
                      ? 'font-semibold bg-wineSoft text-wineSoftInk'
                      : 'font-medium text-slateWarm hover:text-ink hover:bg-oat/70'
                  }`
                }
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </MobileDrawer>

      <main className="flex-1 w-full max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-10 pb-20">
        <Outlet />
      </main>

      {/* Shared Sign Out Confirmation Dialog */}
      <ConfirmDialog
        open={confirmSignOutOpen}
        title="Sign out of acadhub?"
        description="Your courses, pods, and study progress stay safely saved to your account. You can log back in anytime."
        confirmLabel="Sign out"
        submittingLabel="Signing out..."
        submitting={signingOut}
        error={signOutError}
        onCancel={() => {
          setSignOutError(null);
          setConfirmSignOutOpen(false);
        }}
        onConfirm={() => void handleConfirmSignOut()}
      />
    </div>
  );
}
