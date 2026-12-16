import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './lib/auth';
import { canAny } from './lib/permissions';
import { AppShell } from './components/layout/AppShell';
import { PlatformShell } from './components/layout/PlatformShell';
import { Icon } from './components/ui/Icon';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { LetterVerificationPage } from './pages/LetterVerificationPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { AcceptInvitationPage } from './pages/AcceptInvitationPage';
import { DashboardPage } from './pages/app/DashboardPage';
import { HouseholdsPage } from './pages/app/HouseholdsPage';
import { ResidentsPage } from './pages/app/ResidentsPage';
import { ContributionTypesPage } from './pages/app/ContributionTypesPage';
import { FinancePage } from './pages/app/FinancePage';
import { BillsPage, ArrearsPage } from './pages/app/BillsPage';
import { PaymentsPage } from './pages/app/PaymentsPage';
import { ReportsPage } from './pages/app/ReportsPage';
import { DesilPage } from './pages/app/DesilPage';
import { PkhPage } from './pages/app/PkhPage';
import { UsersPage } from './pages/app/UsersPage';
import { SettingsPage } from './pages/app/SettingsPage';
import { AccountPage } from './pages/app/AccountPage';
import { SubscriptionPage } from './pages/app/SubscriptionPage';
import { AuditPage } from './pages/app/AuditPage';
import { PrivacyCenterPage } from './pages/app/PrivacyCenterPage';
import { ImportsPage } from './pages/app/ImportsPage';
import { LettersPage } from './pages/app/LettersPage';
import { LetterTemplatesPage } from './pages/app/LetterTemplatesPage';
import { MapPage } from './pages/app/MapPage';
import { PortalPage } from './pages/app/PortalPage';
import { PortalLetterApplicationPage } from './pages/app/PortalLetterApplicationPage';
import { CitizenServicesPage } from './pages/app/CitizenServicesPage';
import { ResidentMutationsPage } from './pages/app/ResidentMutationsPage';
import { AppDownloadPage } from './pages/app/AppDownloadPage';
import { PlatformDashboardPage } from './pages/platform/PlatformDashboardPage';
import { PlatformTenantsPage } from './pages/platform/PlatformTenantsPage';
import { PlatformPlansPage } from './pages/platform/PlatformPlansPage';
import { PlatformOrdersPage } from './pages/platform/PlatformOrdersPage';
import { PlatformSubscriptionsPage } from './pages/platform/PlatformSubscriptionsPage';
import { PlatformSettingsPage } from './pages/platform/PlatformSettingsPage';
import { PlatformUsersPage } from './pages/platform/PlatformUsersPage';
import { PlatformAppReleasesPage } from './pages/platform/PlatformAppReleasesPage';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-gutter-md bg-surface text-on-surface-variant">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded bg-primary text-on-primary">
        <Icon name="home_work" className="text-[1.5rem]" filled />
      </span>
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      <p className="text-body-sm">Menyiapkan ruang kerja…</p>
    </div>
  );
}

function RequireAuth({ context, children }: { context: 'tenant' | 'platform'; children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageLoader />;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (session.context !== context) {
    return <Navigate to={session.context === 'platform' ? '/platform' : '/app'} replace />;
  }

  return <>{children}</>;
}

function AccessDenied() {
  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-error-container text-on-error-container">
        <Icon name="lock" className="text-[1.7rem]" />
      </span>
      <h1 className="font-headline text-headline-lg-mobile text-on-surface">Akses tidak tersedia</h1>
      <p className="max-w-md text-body-sm text-on-surface-variant">
        Peran akun Anda tidak memiliki izin untuk membuka modul ini. Hubungi pemilik atau admin RT jika akses memang
        dibutuhkan.
      </p>
      <a href="/app" className="mt-2 text-label-lg text-primary hover:underline">
        Kembali ke dashboard
      </a>
    </div>
  );
}

function RequirePermission({ permission, children }: { permission: string | string[]; children: ReactNode }) {
  const { session } = useAuth();

  if (!canAny(session?.permissions ?? [], permission)) {
    return <AccessDenied />;
  }

  return <>{children}</>;
}

function RequireResident({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const isResident =
    session?.membership?.role === 'resident' || (session?.membership?.roles ?? []).includes('resident');

  if (!isResident) {
    return <AccessDenied />;
  }

  return <>{children}</>;
}

function TenantHome() {
  const { session } = useAuth();

  if (session?.membership?.role === 'resident') {
    const features = session.entitlement?.features ?? {};
    const planCode = session.entitlement?.plan?.code ?? '';
    const portalAvailable =
      features.resident_portal === 'true' ||
      ['pro', 'lifetime-basic', 'lifetime-pro'].includes(planCode);

    if (portalAvailable) {
      return <Navigate to="/app/portal" replace />;
    }

    return (
      <div className="surface-card flex flex-col items-center gap-gutter-sm p-gutter-xl text-center">
        <h1 className="font-headline text-headline-lg-mobile text-on-surface">Portal warga belum tersedia</h1>
        <p className="max-w-md text-body-sm text-on-surface-variant">
          Paket RT saat ini tidak mencakup Portal Warga. Anda tetap dapat mengakses pengaturan akun dan pusat privasi.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <a href="/app/account" className="rounded bg-primary px-gutter-md py-2 text-label-lg text-on-primary">Pengaturan akun</a>
          <a href="/app/privacy" className="rounded border border-outline-variant px-gutter-md py-2 text-label-lg text-primary">Privasi & insiden</a>
        </div>
      </div>
    );
  }

  return <DashboardPage />;
}

function NotFoundPage() {
  const { session } = useAuth();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-gutter-md bg-surface px-gutter-lg text-center">
      <span className="font-headline text-display-lg-mobile text-primary">404</span>
      <h1 className="text-title-lg text-on-surface">Halaman tidak ditemukan</h1>
      <p className="max-w-md text-body-sm text-on-surface-variant">
        Tautan yang Anda buka mungkin sudah berpindah atau tidak tersedia.
      </p>
      <a
        href={session?.context === 'platform' ? '/platform' : session ? '/app' : '/'}
        className="rounded bg-primary px-gutter-md py-2 text-label-lg text-on-primary hover:bg-primary-container"
      >
        Kembali
      </a>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify/letters/:token" element={<LetterVerificationPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/accept-invitation" element={<AcceptInvitationPage />} />

      <Route
        path="/app"
        element={
          <RequireAuth context="tenant">
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<TenantHome />} />
        <Route
          path="households"
          element={
            <RequirePermission permission="households.view">
              <HouseholdsPage />
            </RequirePermission>
          }
        />
        <Route
          path="residents"
          element={
            <RequirePermission permission="residents.view">
              <ResidentsPage />
            </RequirePermission>
          }
        />
        <Route path="imports"
          element={
            <RequirePermission permission="residents.manage">
              <ImportsPage />
            </RequirePermission>
          }
        />
        <Route path="apps" element={<AppDownloadPage />} />
        <Route
          path="resident-movements"
          element={
            <RequirePermission permission="residents.view">
              <ResidentMutationsPage mode="movements" />
            </RequirePermission>
          }
        />
        <Route
          path="resident-deaths"
          element={
            <RequirePermission permission="residents.view">
              <ResidentMutationsPage mode="deaths" />
            </RequirePermission>
          }
        />
        <Route
          path="maps"
          element={
            <RequirePermission permission="households.view">
              <MapPage />
            </RequirePermission>
          }
        />
        <Route
          path="finance"
          element={
            <RequirePermission permission="contributions.view">
              <FinancePage />
            </RequirePermission>
          }
        />
        <Route
          path="contribution-types"
          element={
            <RequirePermission permission="contributions.view">
              <ContributionTypesPage />
            </RequirePermission>
          }
        />
        <Route
          path="bills"
          element={
            <RequirePermission permission="contributions.view">
              <BillsPage />
            </RequirePermission>
          }
        />
        <Route
          path="payments"
          element={
            <RequirePermission permission="contributions.view">
              <PaymentsPage />
            </RequirePermission>
          }
        />
        <Route
          path="arrears"
          element={
            <RequirePermission permission="contributions.view">
              <ArrearsPage />
            </RequirePermission>
          }
        />
        <Route
          path="reports"
          element={
            <RequirePermission permission={['reports.population', 'reports.finance', 'reports.social']}>
              <ReportsPage />
            </RequirePermission>
          }
        />
        <Route
          path="letters"
          element={
            <RequirePermission permission="letters.view">
              <LettersPage />
            </RequirePermission>
          }
        />
        <Route
          path="letter-templates"
          element={
            <RequirePermission permission="letter_templates.view">
              <LetterTemplatesPage />
            </RequirePermission>
          }
        />
        <Route
          path="desil"
          element={
            <RequirePermission permission="social.view">
              <DesilPage />
            </RequirePermission>
          }
        />
        <Route
          path="pkh"
          element={
            <RequirePermission permission="social.view">
              <PkhPage />
            </RequirePermission>
          }
        />
        <Route
          path="users"
          element={
            <RequirePermission permission="users.view">
              <UsersPage />
            </RequirePermission>
          }
        />
        <Route
          path="settings"
          element={
            <RequirePermission permission="settings.view">
              <SettingsPage />
            </RequirePermission>
          }
        />
        <Route
          path="subscription"
          element={
            <RequirePermission permission="subscription.view">
              <SubscriptionPage />
            </RequirePermission>
          }
        />
        <Route
          path="audit"
          element={
            <RequirePermission permission="audit.view">
              <AuditPage />
            </RequirePermission>
          }
        />
        <Route path="account" element={<AccountPage />} />
        <Route path="privacy" element={<PrivacyCenterPage />} />
        <Route
          path="portal"
          element={
            <RequirePermission permission="portal.view">
              <RequireResident>
                <PortalPage />
              </RequireResident>
            </RequirePermission>
          }
        />
        <Route
          path="portal/letter"
          element={
            <RequirePermission permission="portal.view">
              <RequireResident>
                <PortalLetterApplicationPage />
              </RequireResident>
            </RequirePermission>
          }
        />
        <Route
          path="citizen-services"
          element={
            <RequirePermission permission={['letter_applications.view', 'citizen_submissions.view']}>
              <CitizenServicesPage />
            </RequirePermission>
          }
        />
      </Route>

      <Route
        path="/platform"
        element={
          <RequireAuth context="platform">
            <PlatformShell />
          </RequireAuth>
        }
      >
        <Route index element={<PlatformDashboardPage />} />
        <Route path="tenants" element={<PlatformTenantsPage />} />
        <Route path="plans" element={<PlatformPlansPage />} />
        <Route path="orders" element={<PlatformOrdersPage />} />
        <Route path="subscriptions" element={<PlatformSubscriptionsPage />} />
        <Route path="settings" element={<PlatformSettingsPage />} />
        <Route path="users" element={<PlatformUsersPage />} />
        <Route path="app-releases" element={<PlatformAppReleasesPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route
          path="audit"
          element={
            <AuditPage
              endpoint="/platform/audit-logs"
              showTenant
              eyebrow="Platform"
              title="Audit Platform"
              description="Aktivitas operasional platform, termasuk perubahan status tenant, paket, order, dan akses support."
            />
          }
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
