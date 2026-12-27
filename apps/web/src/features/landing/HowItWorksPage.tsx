import { Link } from 'react-router';
import { FirstNight } from './components/FirstNight';

/** One evening from sign-up to a full pod, told as a line down the page. */
export function HowItWorksPage() {
  return (
    <>
      <section className="bg-oat">
        <div className="page grid items-end gap-x-12 gap-y-6 py-10 lg:grid-cols-12 lg:py-14">
          <h1 className="t-page text-oxblood rise-in lg:col-span-7">
            Sign up tonight. <br />
            Start reading tonight.
          </h1>
          <div className="rise-in lg:col-span-5" style={{ animationDelay: '80ms' }}>
            <p className="t-lead max-w-[40ch]">This is how your first night could go. Try each part as you scroll.</p>
            <Link to="/auth/signup" className="btn btn-primary mt-5">
              Get started free
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-body" aria-label="Your first night">
        <div className="page py-10 lg:py-16">
          <FirstNight />
        </div>
      </section>
    </>
  );
}
