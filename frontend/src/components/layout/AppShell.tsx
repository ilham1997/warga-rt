import { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { api, apiErrorMessage, assetUrl } from '../../lib/api';
import { canAny } from '../../lib/permissions';
import { ROLE_LABELS } from '../../lib/constants';
import { formatDate } from '../../lib/format';
import { usePublicSettings } from '../../lib/settings';
import { Avatar } from '../ui/StatCard';
import { Icon } from '../ui/Icon';
import { Button, IconButton } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/Toast';

interface NavItem {
  label: string;
  to: string;
  icon: string;
  permission?: string | string[];
  feature?: string;
  module?: string;
  residentOnly?: boolean;
  end?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const navigation: NavGroup[] = [
  {
    label: 'Portal',
    items: [
      { label: 'Portal Warga', to: '/app/portal', icon: 'groups', permission: 'portal.view', feature: 'resident_portal', module: 'portal', residentOnly: true, end: true },
      { label: 'Buat Surat Pengantar', to: '/app/portal/letter', icon: 'description', permission: 'portal.view', feature: 'resident_portal', module: 'portal', residentOnly: true },
    ],
  },
  {
    label: 'Ringkasan',
    items: [{ label: 'Dashboard', to: '/app', icon: 'dashboard', end: true, permission: 'dashboard.view' }],
  },
  {
    label: 'Data Kependudukan',
    items: [
      { label: 'Kartu Keluarga', to: '/app/households', icon: 'family_restroom', permission: 'households.view', module: 'households' },
      { label: 'Data Warga', to: '/app/residents', icon: 'groups', permission: 'residents.view', module: 'residents' },
      { label: 'Data Pindah/Datang', to: '/app/resident-movements', icon: 'swap_horiz', permission: 'residents.view', module: 'residents' },
      { label: 'Data Kematian', to: '/app/resident-deaths', icon: 'heart_broken', permission: 'residents.view', module: 'residents' },
    ],
  },
  {
    label: 'Iuran Warga',
    items: [
      { label: 'Jenis Iuran', to: '/app/contribution-types', icon: 'category', permission: 'contributions.view', module: 'contributions' },
      { label: 'Tagihan', to: '/app/bills', icon: 'receipt_long', permission: 'contributions.view', module: 'contributions' },
      { label: 'Pembayaran', to: '/app/payments', icon: 'account_balance_wallet', permission: 'contributions.view', module: 'contributions' },
      { label: 'Tunggakan', to: '/app/arrears', icon: 'warning', permission: 'contributions.view', module: 'contributions' },
      {
        label: 'Laporan Iuran',
        to: '/app/reports?tab=finance',
        icon: 'summarize',
        permission: 'reports.finance',
        feature: 'advanced_reports',
      },
    ],
  },
  {
    label: 'Data Sosial',
    items: [
      { label: 'Data Desil', to: '/app/desil', icon: 'volunteer_activism', permission: 'social.view', module: 'social' },
      { label: 'Data PKH', to: '/app/pkh', icon: 'health_and_safety', permission: 'social.view', module: 'social' },
    ],
  },
  {
    label: 'Laporan',
    items: [
      {
        label: 'Rekap KK',
        to: '/app/reports?tab=households',
        icon: 'family_restroom',
        permission: 'reports.population',
        feature: 'advanced_reports',
      },
      { label: 'Rekap Warga', to: '/app/reports?tab=residents', icon: 'groups', permission: 'reports.population' },
      {
        label: 'Rekap Iuran',
        to: '/app/reports?tab=finance',
        icon: 'payments',
        permission: 'reports.finance',
        feature: 'advanced_reports',
      },
      {
        label: 'Rekap Sosial',
        to: '/app/reports?tab=social',
        icon: 'volunteer_activism',
        permission: 'reports.social',
        feature: 'advanced_reports',
      },
    ],
  },
  {
    label: 'Pengaturan',
    items: [
      { label: 'Pengguna dan Hak Akses', to: '/app/users', icon: 'manage_accounts', permission: 'users.view' },
      { label: 'Pengaturan RT', to: '/app/settings', icon: 'settings', permission: 'settings.view' },
      { label: 'Paket dan Langganan', to: '/app/subscription', icon: 'workspace_premium', permission: 'subscription.view' },
      { label: 'Audit Aktivitas', to: '/app/audit', icon: 'history', permission: 'audit.view' },
    ],
  },
  {
    label: 'Fitur Tambahan',
    items: [
      { label: 'Surat Pengantar', to: '/app/letters', icon: 'description', permission: 'letters.view' },
      { label: 'Master Template', to: '/app/letter-templates', icon: 'article', permission: 'letter_templates.view' },
      { label: 'Pusat Warga', to: '/app/citizen-services', icon: 'forum', permission: ['letter_applications.view', 'citizen_submissions.view'] },
      { label: 'Peta Warga', to: '/app/maps', icon: 'map', permission: 'households.view', module: 'households' },
      { label: 'Impor Data', to: '/app/imports', icon: 'upload_file', permission: 'residents.manage', module: 'imports' },
      { label: 'Aplikasi', to: '/app/apps', icon: 'android' },
      { label: 'Privasi & Insiden', to: '/app/privacy', icon: 'policy' },
    ],
  },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { data: settings } = usePublicSettings();
  const tenant = session?.tenant;
  const planName = session?.entitlement?.plan?.name;
  const logoUrl = assetUrl(settings?.logo_url);

  const visibleGroups = useMemo(() => {
    const features = session?.entitlement?.features ?? {};
    const modules = (features.modules ?? '')
      .split(',')
      .map((module) => module.trim())
      .filter(Boolean);
    const roles = session?.membership?.roles ?? [];
    const isResidentAccount = session?.membership?.role === 'resident' || roles.includes('resident');
    const isOwnerAccount =
      session?.membership?.role === 'owner' ||
      roles.includes('owner') ||
      (session?.permissions ?? []).includes('sensitive.view');
    const expiredOwnerMode = session?.entitlement?.source === null && isOwnerAccount;

    return navigation
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (!canAny(session?.permissions ?? [], item.permission)) {
            return false;
          }

          if (item.residentOnly && !isResidentAccount) {
            return false;
          }

          const featureEnabled =
            !item.feature ||
            features[item.feature] === 'true' ||
            (item.feature === 'advanced_reports' && expiredOwnerMode);

          if (!featureEnabled) {
            return false;
          }

          if (item.module && modules.length > 0 && !modules.includes(item.module)) {
            return false;
          }

          return true;
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [session]);

  const handleLogout = async () => {
    await logout();
    toast.showToast('Anda telah keluar.', 'info');
    navigate('/login');
  };

  return (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-surface-container-lowest">
      <div>
        <div className="flex items-center gap-gutter-sm border-b border-outline-variant px-gutter-lg py-gutter-md">
          <span className={`inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded ${logoUrl ? '' : 'bg-primary text-on-primary'}`}>
            {logoUrl ? (
              <img src={logoUrl} alt={settings?.app_name ?? 'Logo aplikasi'} className="h-full w-full object-contain" />
            ) : (
              <Icon name="home_work" className="text-[1.25rem]" filled />
            )}
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="font-title text-title-md leading-tight text-on-surface">{settings?.app_name ?? 'WargaRT'}</span>
            <span className="truncate text-label-sm font-normal text-on-surface-variant">
              {tenant ? `RT ${tenant.rt_number} / RW ${tenant.rw_number} · ${tenant.village}` : 'Ruang kerja RT'}
            </span>
          </div>
        </div>

        <nav aria-label="Menu Admin RT" className="flex flex-col gap-gutter-md p-gutter-md">
          {visibleGroups.map((group) => (
            <div key={group.label} className="flex flex-col gap-gutter-xs">
              <span className="px-gutter-md text-[11px] font-semibold uppercase tracking-[0.12em] text-outline">{group.label}</span>
              {group.items.map((item) => {
                const [itemPath, itemQuery = ''] = item.to.split('?');

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) => {
                      const isActiveWithQuery = itemQuery
                        ? location.pathname === itemPath &&
                          new URLSearchParams(location.search).toString() === new URLSearchParams(itemQuery).toString()
                        : isActive;

                      return `flex items-center gap-gutter-sm rounded px-gutter-md py-2.5 text-body-md transition-colors duration-state-change ${
                        isActiveWithQuery
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                      }`;
                    }}
                  >
                    <Icon name={item.icon} className="text-[1.25rem]" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      <div className="sticky bottom-0 border-t border-outline-variant bg-surface-container-low p-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Avatar name={session?.user.name ?? '?'} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-label-lg text-on-surface">{session?.user.name}</span>
            <span className="truncate text-label-sm font-normal text-secondary">
              {session?.membership ? ROLE_LABELS[session.membership.role] : '—'}
            </span>
          </div>
          <IconButton icon="logout" label="Keluar" onClick={handleLogout} />
        </div>
        {planName ? (
          <div className="mt-gutter-sm flex items-center justify-between gap-2 rounded border border-outline-variant bg-surface-container-lowest px-2 py-1.5">
            <span className="text-label-sm text-on-surface-variant">Paket {planName}</span>
            <Badge tone={tenant?.status === 'trial' ? 'warning' : 'success'}>{tenant?.status === 'trial' ? 'Trial' : 'Aktif'}</Badge>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AppShell() {
  const { session, logout, refresh } = useAuth();
  const { data: settings } = usePublicSettings();
  const navigate = useNavigate();
  const toast = useToast();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const tenant = session?.tenant;
  const status = tenant?.status;
  const showBanner = status && !['active', 'trial'].includes(status);
  const showPrivacyBanner = Boolean(session?.privacy && !session.privacy.consent_current);

  const acceptPrivacy = async () => {
    setConsentSaving(true);
    try {
      await api.post('/auth/privacy-consent');
      await refresh();
      toast.showToast('Persetujuan kebijakan privasi telah dicatat.');
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    } finally {
      setConsentSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.showToast('Anda telah keluar.', 'info');
    navigate('/login');
  };

  const pageLabel = navigation
    .flatMap((group) => group.items)
    .find((item) => {
      const [itemPath, itemQuery = ''] = item.to.split('?');

      if (itemQuery) {
        const itemTab = new URLSearchParams(itemQuery).get('tab');
        return location.pathname === itemPath && new URLSearchParams(location.search).get('tab') === itemTab;
      }

      return item.end ? location.pathname === itemPath : location.pathname.startsWith(itemPath);
    })?.label;

  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 border-r border-outline-variant lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            className="absolute inset-0 bg-inverse-surface/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full w-[280px] border-r border-outline-variant shadow-modal">
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-gutter-md border-b border-outline-variant bg-surface-container-lowest/95 px-gutter-md backdrop-blur sm:px-gutter-lg">
          <div className="flex min-w-0 items-center gap-gutter-sm">
            <IconButton icon="menu" label="Buka menu" className="lg:hidden" onClick={() => setMobileOpen(true)} />
            <div className="flex min-w-0 flex-col">
              <span className="text-label-sm text-on-surface-variant lg:hidden">
                {tenant ? `RT ${tenant.rt_number} / RW ${tenant.rw_number}` : (settings?.app_name ?? 'WargaRT')}
              </span>
              <span className="truncate font-title text-title-md text-on-surface">{pageLabel ?? 'Ruang kerja RT'}</span>
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm">
            {session?.entitlement?.plan ? (
              <span className="hidden items-center gap-1.5 rounded border border-outline-variant bg-surface-container-low px-2.5 py-1 text-label-sm text-on-surface-variant sm:inline-flex">
                <Icon name="workspace_premium" className="text-[1rem] text-primary" />
                {session.entitlement.plan.name}
              </span>
            ) : null}
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((open) => !open)}
                className="flex items-center gap-gutter-sm rounded px-1.5 py-1 hover:bg-surface-container-low"
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <Avatar name={session?.user.name ?? '?'} size="sm" />
                <span className="hidden max-w-[150px] truncate text-label-lg text-on-surface sm:block">{session?.user.name}</span>
                <Icon name="expand_more" className="text-[1.1rem] text-on-surface-variant" />
              </button>
              {userMenuOpen ? (
                <>
                  <button
                    type="button"
                    aria-label="Tutup menu akun"
                    className="fixed inset-0 z-10 cursor-default"
                    onClick={() => setUserMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-[calc(100%+8px)] z-20 w-60 overflow-hidden rounded border border-outline-variant bg-surface-container-lowest py-1 shadow-panel">
                    <div className="border-b border-outline-variant px-3 py-2">
                      <p className="truncate text-label-lg text-on-surface">{session?.user.name}</p>
                      <p className="truncate text-body-sm text-on-surface-variant">{session?.user.email}</p>
                    </div>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-body-md text-on-surface-variant hover:bg-surface-container-low"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/app/account');
                      }}
                    >
                      <Icon name="person" className="text-[1.1rem]" />
                      Pengaturan akun
                    </button>
                    {session?.permissions.includes('subscription.view') ? (
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-body-md text-on-surface-variant hover:bg-surface-container-low"
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate('/app/subscription');
                        }}
                      >
                        <Icon name="workspace_premium" className="text-[1.1rem]" />
                        Paket & langganan
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-body-md text-error hover:bg-error-container/40"
                      onClick={() => {
                        setUserMenuOpen(false);
                        void handleLogout();
                      }}
                    >
                      <Icon name="logout" className="text-[1.1rem]" />
                      Keluar
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </header>

        {showPrivacyBanner ? (
          <div className="border-b border-secondary/20 bg-secondary-container px-gutter-md py-2.5 text-body-sm text-on-secondary-container sm:px-gutter-lg">
            <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <Icon name="policy" className="text-[1.1rem]" />
                Kebijakan privasi versi <strong>{session?.privacy?.policy_version}</strong> telah diperbarui. Setujui untuk melanjutkan.
              </span>
              <Button size="sm" variant="secondary" loading={consentSaving} onClick={() => void acceptPrivacy()}>
                Setujui kebijakan privasi
              </Button>
            </div>
          </div>
        ) : null}

        {showBanner ? (
          <div className="border-b border-warning/20 bg-warning-container px-gutter-md py-2.5 text-body-sm text-on-warning-container sm:px-gutter-lg">
            <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <Icon name="warning" className="text-[1.1rem]" />
                Status langganan RT saat ini <strong>{tenant?.status_label}</strong>. Operasi perubahan data dibatasi.
              </span>
              <Button size="sm" variant="secondary" onClick={() => navigate('/app/subscription')}>
                Lihat paket
              </Button>
            </div>
          </div>
        ) : null}

        {status === 'trial' && tenant?.trial_ends_at ? (
          <div className="border-b border-primary/15 bg-on-primary-container/50 px-gutter-md py-2 text-body-sm text-primary sm:px-gutter-lg">
            <div className="mx-auto flex max-w-[1200px] items-center gap-2">
              <Icon name="schedule" className="text-[1rem]" />
              Masa uji coba aktif sampai {formatDate(tenant.trial_ends_at)}. Pilih paket untuk melanjutkan setelahnya.
            </div>
          </div>
        ) : null}

        <main className="flex-1 px-gutter-md py-gutter-lg sm:px-gutter-xl sm:py-gutter-xl">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-gutter-xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
