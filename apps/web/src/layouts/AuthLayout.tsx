import { Link, Outlet } from 'react-router';
import { BrandLink } from '../components/BrandLogo';

/** Sign up, log in and set-up look like the website, not the app. */
export function AuthLayout() {
  return (
    <div className="site auth flex min-h-screen flex-col bg-body text-ink">
      <header className="page flex items-center justify-between gap-4 py-3 lg:py-4">
        <BrandLink />
        <Link to="/faq" className="inline-flex min-h-11 items-center font-semibold text-slateWarm transition-colors hover:text-ink">
          Need help?
        </Link>
      </header>
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  );
}
