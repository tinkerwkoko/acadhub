import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AdminLayout } from './components/AdminLayout';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { AccountsPage } from './pages/AccountsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BillingPage } from './pages/BillingPage';
import { CataloguePage } from './pages/CataloguePage';
import { DashboardPage } from './pages/DashboardPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { FunnelsPage } from './pages/FunnelsPage';
import { LoginPage } from './pages/LoginPage';
import { ModerationPage } from './pages/ModerationPage';
import { OperationsPage } from './pages/OperationsPage';
import { RetentionPage } from './pages/RetentionPage';
import { RolesPage } from './pages/RolesPage';

function AdminRoutes() {
  const { status, can } = useAdminAuth();

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2]">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#7A1E2C]/25 border-t-[#7A1E2C] animate-spin" />
          <p className="text-xs font-semibold text-[#57534E]">Verifying administrative session...</p>
        </div>
      </div>
    );
  }

  if (status !== 'authorized') {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route path="/" element={<AdminLayout />}>
        <Route
          index
          element={
            can('analytics.read') ? (
              <DashboardPage />
            ) : can('operations.read') ? (
              <Navigate to="/operations" replace />
            ) : (
              <div className="admin-card p-6 text-sm text-[#57534E]">
                Signed in with scoped permissions. Select an authorized workspace from the sidebar.
              </div>
            )
          }
        />
        {can('analytics.read') ? (
          <>
            <Route path="analytics/funnels" element={<FunnelsPage />} />
            <Route path="analytics/retention" element={<RetentionPage />} />
            <Route path="analytics/features" element={<FeaturesPage />} />
          </>
        ) : null}
        {can('catalogue.read') ? <Route path="catalogue" element={<CataloguePage />} /> : null}
        {can('moderation.read') ? <Route path="moderation" element={<ModerationPage />} /> : null}
        {can('accounts.read') ? <Route path="accounts" element={<AccountsPage />} /> : null}
        {can('subscriptions.read') ? <Route path="billing" element={<BillingPage />} /> : null}
        {can('operations.read') ? <Route path="operations" element={<OperationsPage />} /> : null}
        {can('audit.read') ? <Route path="audit-logs" element={<AuditLogsPage />} /> : null}
        {can('roles.manage') ? <Route path="roles" element={<RolesPage />} /> : null}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <AdminRoutes />
      </AdminAuthProvider>
    </BrowserRouter>
  );
}
