import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useSession } from './context/SessionContext';
import { shouldPreserveNextOnUnauthenticated } from './lib/navigationGuards';
import { AppLayout } from './layouts/AppLayout';
import { AuthLayout } from './layouts/AuthLayout';
import { PublicLayout } from './layouts/PublicLayout';

// Public pages
import { AboutPage } from './features/landing/AboutPage';
import { FaqContactPage } from './features/landing/FaqContactPage';
import { HomePage } from './features/landing/HomePage';
import { HowItWorksPage } from './features/landing/HowItWorksPage';
import { PricingPage } from './features/landing/PricingPage';
import { PrivacyPolicyPage } from './features/landing/PrivacyPolicyPage';
import { PublicCoursesPage } from './features/landing/PublicCoursesPage';
import { PublicPodsPage } from './features/landing/PublicPodsPage';
import { TermsPage } from './features/landing/TermsPage';

// Auth & Onboarding pages
import { LoginPage } from './features/auth/LoginPage';
import { OAuthCallbackPage } from './features/auth/OAuthCallbackPage';
import { ResetPasswordPage } from './features/auth/ResetPasswordPage';
import { SignupPage } from './features/auth/SignupPage';
import { VerifyOtpPage } from './features/auth/VerifyOtpPage';
import { OnboardingPage } from './features/onboarding/OnboardingPage';

// Authenticated Student App pages
import { AnalyticsPage } from './features/analytics/AnalyticsPage';
import { CourseDetailPage } from './features/courses/CourseDetailPage';
import { CoursesPage } from './features/courses/CoursesPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { LibraryPage } from './features/library/LibraryPage';
import { MessagesPage } from './features/messages/MessagesPage';
import { PodsPartnersPage } from './features/pods/PodsPartnersPage';
import { PodWorkspacePage } from './features/pods/PodWorkspacePage';
import { SettingsPage } from './features/settings/SettingsPage';
import { StudyTimerPage } from './features/timer/StudyTimerPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

/**
 * Terminates an abandoned temporary recovery session if the user navigates
 * away from /auth/reset-password before completing the password update.
 * Uses a previous-pathname ref so initial mount and React StrictMode effect
 * replay never terminate an active recovery session or touch ordinary sessions.
 */
function RecoveryRouteGuard() {
  const { pathname } = useLocation();
  const { handleRecoveryRouteChange } = useSession();
  const prevPathRef = useRef<string>(pathname);

  useEffect(() => {
    const prevPath = prevPathRef.current;
    if (prevPath !== pathname) {
      prevPathRef.current = pathname;
      void handleRecoveryRouteChange(prevPath, pathname);
    }
  }, [pathname, handleRecoveryRouteChange]);

  return null;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, authLoading, suppressNextRedirect } = useSession();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-body flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
          <p className="text-xs font-medium text-slateWarm">Restoring your session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    if (
      !shouldPreserveNextOnUnauthenticated({
        pathname: location.pathname,
        intentionalSignOut: suppressNextRedirect
      })
    ) {
      return <Navigate to="/" replace />;
    }
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/auth/login?next=${next}`} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <RecoveryRouteGuard />
      <Routes>
        {/* Public Marketing & Info Site */}
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="courses" element={<PublicCoursesPage />} />
          <Route path="pods-matching" element={<PublicPodsPage />} />
          <Route path="how-it-works" element={<HowItWorksPage />} />
          <Route path="pricing" element={<PricingPage />} />
          <Route path="faq" element={<FaqContactPage />} />
          <Route path="privacy" element={<PrivacyPolicyPage />} />
          <Route path="terms" element={<TermsPage />} />
        </Route>

        {/* Auth Flows */}
        <Route path="auth" element={<AuthLayout variant="auth" maxWidthClass="max-w-[560px]" />}>
          <Route index element={<Navigate to="/auth/login" replace />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="signup" element={<SignupPage />} />
          <Route path="verify" element={<VerifyOtpPage />} />
          <Route path="callback" element={<OAuthCallbackPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
        </Route>

        {/* Guided Onboarding Flow (authenticated students only) */}
        <Route
          path="onboarding"
          element={
            <ProtectedRoute>
              <AuthLayout variant="onboarding" maxWidthClass="max-w-[660px]" />
            </ProtectedRoute>
          }
        >
          <Route index element={<OnboardingPage />} />
        </Route>

        {/* Protected Student Workspace */}
        <Route
          path="app"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="courses/:courseSlug" element={<CourseDetailPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="pods-partners" element={<PodsPartnersPage />} />
          <Route path="pods/:podId" element={<PodWorkspacePage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="timer" element={<StudyTimerPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
