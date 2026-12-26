import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import {
  Activity,
  BarChart3,
  BookMarked,
  BookOpenCheck,
  CalendarDays,
  CreditCard,
  FileSearch,
  Filter,
  FolderArchive,
  Globe,
  HeartHandshake,
  Landmark,
  LayoutDashboard,
  Layers,
  LifeBuoy,
  LogOut,
  Menu,
  ServerCrash,
  Shield,
  ShieldAlert,
  Sliders,
  UserCog,
  Users,
  UsersRound,
  X
} from 'lucide-react';
import type { AdminPermission } from '@acadhub/shared';
import { useAdminAuth } from '../context/AdminAuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: AdminPermission;
  end?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Command Centre', icon: LayoutDashboard, permission: 'analytics.read', end: true },
  { to: '/users', label: 'Users & 360', icon: Users, permission: 'accounts.read' },
  { to: '/accounts', label: 'Account Lifecycle', icon: UserCog, permission: 'accounts.read' },
  { to: '/catalogue', label: 'Catalogue Quality', icon: BookMarked, permission: 'catalogue.read' },
  { to: '/calendar', label: 'Academic Calendar', icon: CalendarDays, permission: 'catalogue.read' },
  { to: '/pods', label: 'Course Pods', icon: UsersRound, permission: 'pods.read' },
  { to: '/learning', label: 'Learning & Quizzes', icon: BookOpenCheck, permission: 'analytics.read' },
  { to: '/matching', label: 'Partner Matching', icon: HeartHandshake, permission: 'matching.read' },
  { to: '/moderation', label: 'Moderation & Reviews', icon: ShieldAlert, permission: 'moderation.read' },
  { to: '/finance', label: 'Payments & Finance', icon: Landmark, permission: 'finance.read' },
  { to: '/billing', label: 'Plans & Rewards', icon: CreditCard, permission: 'subscriptions.read' },
  { to: '/growth', label: 'Growth & Visitors', icon: Globe, permission: 'analytics.read' },
  { to: '/analytics/funnels', label: 'Funnels & Drop-Off', icon: Filter, permission: 'analytics.read' },
  { to: '/analytics/retention', label: 'Retention & Insights', icon: BarChart3, permission: 'analytics.read' },
  { to: '/analytics/features', label: 'Feature Analytics', icon: Layers, permission: 'analytics.read' },
  { to: '/infrastructure', label: 'Infrastructure & Alerts', icon: ServerCrash, permission: 'infrastructure.read' },
  { to: '/operations', label: 'Operations Telemetry', icon: Activity, permission: 'operations.read' },
  { to: '/support', label: 'Support & Comms', icon: LifeBuoy, permission: 'support.read' },
  { to: '/files', label: 'Content & Files', icon: FolderArchive, permission: 'files.read' },
  { to: '/governance', label: 'Settings & Metrics', icon: Sliders, permission: 'analytics.read' },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileSearch, permission: 'audit.read' },
  { to: '/roles', label: 'Roles & Access', icon: Users, permission: 'roles.manage' }
];

export function AdminLayout() {
  const {
    access,
    email,
    can,
    signOut,
    windowDays,
    setWindowDays,
    includeFixtures,
    setIncludeFixtures
  } = useAdminAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => !item.permission || can(item.permission));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#1C1917] text-[#FAF7F2]">
      <div className="px-5 py-5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#7A1E2C] flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="font-serif text-base font-bold tracking-tight truncate">AcadHub Admin</p>
            <p className="text-[10px] font-mono uppercase tracking-wider text-amber-300/90">
              {access?.environment === 'production' ? 'PRODUCTION' : 'STAGING PORTAL'}
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Admin navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#7A1E2C] text-white'
                    : 'text-stone-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-2.5">
        <div className="text-xs">
          <p className="font-semibold text-white truncate">{access?.fullName}</p>
          <p className="text-[11px] text-stone-400 truncate">{email}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {access?.roles.map((r) => (
              <span
                key={r}
                className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono text-amber-200"
              >
                {r}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FAF7F2]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[80vw] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/50"
          />
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E4DDD2] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle admin menu"
              className="lg:hidden p-2 rounded-lg bg-[#EFE9DF] text-[#1C1917] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <span className="text-xs font-semibold text-[#57534E]">
              Operations &amp; Product Intelligence
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex bg-[#EFE9DF] p-0.5 rounded-full text-xs font-semibold"
              role="group"
              aria-label="Analytics time window"
            >
              {[7, 14, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWindowDays(d)}
                  aria-pressed={windowDays === d}
                  className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                    windowDays === d ? 'bg-[#7A1E2C] text-white' : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>

            {access?.environment !== 'production' ? (
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F5F1EA] border border-[#E4DDD2] text-xs font-medium text-[#1C1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFixtures}
                  onChange={(e) => setIncludeFixtures(e.target.checked)}
                  className="accent-[#7A1E2C]"
                />
                <span>Include staging fixtures</span>
              </label>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
