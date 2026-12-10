import { Link, Outlet } from 'react-router';
import { BrandLogo } from '../components/BrandLogo';
import { FloatingInkField } from '../components/FloatingInkField';

interface AuthLayoutProps {
  variant?: 'auth' | 'onboarding';
  maxWidthClass?: string;
}

export function AuthLayout({ variant = 'auth', maxWidthClass = 'max-w-[560px]' }: AuthLayoutProps) {
  return (
    <div className="min-h-screen bg-body flex flex-col justify-between relative overflow-hidden">
      <div className="w-full max-w-[1360px] mx-auto px-6 py-6 flex items-center justify-between relative z-20">
        <Link to="/" aria-label="acadhub home">
          <BrandLogo />
        </Link>
        <Link to="/faq" className="text-xs font-semibold text-slateWarm hover:text-ink">
          Need help?
        </Link>
      </div>

      <div className="relative flex-1 flex items-center justify-center px-5 py-10">
        <FloatingInkField variant={variant} />
        <div className={`relative z-10 w-full ${maxWidthClass} step-enter`}>
          <Outlet />
        </div>
      </div>

      <footer className="w-full border-t border-divider/60 bg-oat/50 py-5 px-6 relative z-20">
        <div className="w-full max-w-[1360px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slateWarm">
          <span>© 2026 acadhub · Built for university students</span>
          <div className="flex items-center gap-5">
            <Link to="/about" className="hover:text-ink">About</Link>
            <Link to="/faq" className="hover:text-ink">Help &amp; FAQ</Link>
            <Link to="/privacy" className="hover:text-ink">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-ink">Terms &amp; Conditions</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
