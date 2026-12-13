import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { ChevronDown, LogOut, Settings } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useSession } from '../context/SessionContext';
import { describeSignOutOutcome } from '../lib/authLifecycle';

// Exact locked order: Dashboard -> Courses -> Library -> Pods & Partners -> Messages -> Study Timer -> Analytics
const APP_NAV = [
  { to: '/app', label: 'Dashboard', end: true },
  { to: '/app/courses', label: 'Courses', end: false },
  { to: '/app/library', label: 'Library', end: false },
  { to: '/app/pods-partners', label: 'Pods & Partners', end: false },
  { to: '/app/messages', label: 'Messages', end: false },
  { to: '/app/timer', label: 'Study Timer', end: false },
  { to: '/app/analytics', label: 'Analytics', end: false }
];

export function AppLayout() {
  const { profile, signOut, showToast } = useSession();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setConfirmSignOutOpen(false);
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
      showToast(outcomeMessage);
      navigate('/', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-body text-ink">
      <header className="sticky top-0 z-40 w-full bg-body/95 border-b border-divider/60 shadow-[0_2px_14px_-4px_rgba(29,25,23,0.06)]">
        <div className="w-full max-w-[1260px] mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-7">
            <Link to="/app" aria-label="acadhub dashboard">
              <BrandLogo size="sm" />
            </Link>

            <nav className="hidden lg:flex items-center gap-1 text-sm" aria-label="Student App Navigation">
              {APP_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-3 py-2 rounded-full transition-colors ${
                      isActive
                        ? 'font-semibold bg-wineSoft text-wineSoftInk'
                        : 'font-medium text-slateWarm hover:text-ink'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/app/analytics"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-divider/70 text-xs font-semibold text-ink hover:bg-oatSoft"
            >
              <span className="text-stoneWarm font-normal">Tier:</span>
              <span className="text-wine font-bold">{profile.tier}</span>
            </Link>

            {/* Profile Dropdown Menu */}
            <div className="relative pl-2 border-l border-divider/60" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2.5 hover:opacity-90 transition-opacity cursor-pointer"
              >
                <div className="text-right hidden sm:block">
                  <p className="text-xs font-bold text-ink leading-tight">{profile.fullName}</p>
                  <p className="text-[11px] text-stoneWarm">{profile.programmeLabel}</p>
                </div>
                <div className="w-9 h-9 rounded-full bg-wine text-white flex items-center justify-center text-xs font-bold">
                  {profile.initials}
                </div>
                <ChevronDown
                  size={14}
                  className={`text-stoneWarm transition-transform ${menuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-3 w-64 card-float p-2.5 z-50 border border-divider/70 step-enter"
                >
                  <div className="px-3 py-2.5 border-b border-divider/60">
                    <p className="text-sm font-bold text-ink truncate">{profile.fullName}</p>
                    <p className="text-xs text-slateWarm truncate">{profile.email || profile.programmeLabel}</p>
                    <span className="mt-2 inline-block px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
                      {profile.tier} Tier · {profile.programmeLabel}
                    </span>
                  </div>

                  <div className="py-1.5 space-y-1">
                    <Link
                      to="/app/settings"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-ink hover:bg-body flex items-center gap-2.5 transition-colors"
                    >
                      <Settings size={15} className="text-wine" />
                      Account &amp; Settings
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setSignOutError(null);
                        setConfirmSignOutOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-wine hover:bg-wineSoft/70 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <LogOut size={15} />
                      Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Mobile App Navigation */}
        <div className="lg:hidden px-5 pb-3 flex items-center gap-2 overflow-x-auto text-xs font-semibold">
          {APP_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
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

      <main className="flex-1 w-full max-w-[1260px] mx-auto px-5 sm:px-8 py-10 pb-20">
        <Outlet />
      </main>

      {/* Sign Out Confirmation Dialogue */}
      {confirmSignOutOpen ? (
        <div className="fixed inset-0 z-50 bg-ink/45 flex items-center justify-center p-4">
          <div className="card-float max-w-sm w-full p-6 sm:p-7 space-y-4 step-enter">
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">Sign out of acadhub?</h2>
              <p className="text-xs text-slateWarm mt-1.5 leading-relaxed">
                Your courses, pods, and study progress stay safely saved to your account. You can log back in anytime.
              </p>
              {signOutError ? (
                <p className="text-xs font-semibold text-wine mt-3 leading-relaxed">{signOutError}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => {
                  setSignOutError(null);
                  setConfirmSignOutOpen(false);
                }}
                className="px-4 py-2 rounded-full bg-oat hover:bg-divider disabled:opacity-50 text-ink text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleConfirmSignOut()}
                className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {signingOut ? 'Signing out...' : 'Sign out'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
