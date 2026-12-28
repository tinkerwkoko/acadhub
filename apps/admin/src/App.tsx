import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AdminLayout } from './components/AdminLayout';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { AccountsPage } from './views/AccountsPage';
import { AuditLogsPage } from './views/AuditLogsPage';
import { BillingPage } from './views/BillingPage';
import { CalendarPage } from './views/CalendarPage';
import { CataloguePage } from './views/CataloguePage';
import { DashboardPage } from './views/DashboardPage';
import { FeaturesPage } from './views/FeaturesPage';
import { FilesRegistryPage } from './views/FilesRegistryPage';
import { FinancePage } from './views/FinancePage';
import { FunnelsPage } from './views/FunnelsPage';
import { GovernancePage } from './views/GovernancePage';
import { GrowthPage } from './views/GrowthPage';
import { InfrastructurePage } from './views/InfrastructurePage';
import { LearningAdminPage } from './views/LearningAdminPage';
import { LoginPage } from './views/LoginPage';
import { MatchingAdminPage } from './views/MatchingAdminPage';
import { ModerationPage } from './views/ModerationPage';
import { OperationsPage } from './views/OperationsPage';
import { PodsAdminPage } from './views/PodsAdminPage';
import { RetentionPage } from './views/RetentionPage';
import { RolesPage } from './views/RolesPage';
import { Student360Page } from './views/Student360Page';
import { SupportPage } from './views/SupportPage';
import { UsersDirectoryPage } from './views/UsersDirectoryPage';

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
        {can('catalogue.read') ? (
          <>
            <Route path="catalogue" element={<CataloguePage />} />
            <Route path="calendar" element={<CalendarPage />} />
          </>
        ) : null}
        {can('pods.read') ? <Route path="pods" element={<PodsAdminPage />} /> : null}
        {can('analytics.read') ? (
          <>
            <Route path="learning" element={<LearningAdminPage />} />
            <Route path="growth" element={<GrowthPage />} />
          </>
        ) : null}
        {can('matching.read') ? <Route path="matching" element={<MatchingAdminPage />} /> : null}
        {can('moderation.read') ? <Route path="moderation" element={<ModerationPage />} /> : null}
        {can('accounts.read') ? (
          <>
            <Route path="users" element={<UsersDirectoryPage />} />
            <Route path="users/:userId" element={<Student360Page />} />
            <Route path="accounts" element={<AccountsPage />} />
          </>
        ) : null}
        {can('finance.read') ? <Route path="finance" element={<FinancePage />} /> : null}
        {can('subscriptions.read') ? <Route path="billing" element={<BillingPage />} /> : null}
        {can('infrastructure.read') ? <Route path="infrastructure" element={<InfrastructurePage />} /> : null}
        {can('support.read') ? <Route path="support" element={<SupportPage />} /> : null}
        {can('files.read') ? <Route path="files" element={<FilesRegistryPage />} /> : null}
        {can('operations.read') ? <Route path="operations" element={<OperationsPage />} /> : null}
        {(can('system.config') || can('privacy.manage') || can('analytics.read')) ? (
          <Route path="governance" element={<GovernancePage />} />
        ) : null}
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
