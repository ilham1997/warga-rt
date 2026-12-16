import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { assetUrl } from '../../lib/api';
import { usePublicSettings } from '../../lib/settings';
import { Avatar } from '../ui/StatCard';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/Button';
import { useToast } from '../ui/Toast';

const platformNav = [
  { label: 'Dashboard', to: '/platform', icon: 'dashboard', end: true },
  { label: 'Tenant / RT', to: '/platform/tenants', icon: 'apartment' },
  { label: 'Paket & Fitur', to: '/platform/plans', icon: 'category' },
  { label: 'Order & Pembayaran', to: '/platform/orders', icon: 'shopping_cart' },
  { label: 'Langganan & Lisensi', to: '/platform/subscriptions', icon: 'card_membership' },
  { label: 'Pengguna Platform', to: '/platform/users', icon: 'admin_panel_settings', superadminOnly: true },
  { label: 'Aplikasi', to: '/platform/app-releases', icon: 'android' },
  { label: 'Pengaturan Aplikasi', to: '/platform/settings', icon: 'settings' },
  { label: 'Audit Platform', to: '/platform/audit', icon: 'history' },
];

function PlatformSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: settings } = usePublicSettings();
  const logoUrl = assetUrl(settings?.logo_url);

  const handleLogout = async () => {
    await logout();
    toast.showToast('Anda telah keluar dari konsol platform.', 'info');
    navigate('/login');
  };

  return (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-inverse-surface text-inverse-on-surface">
      <div>
        <div className="flex items-center gap-gutter-sm border-b border-white/10 px-gutter-lg py-gutter-md">
          <span className={`inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded ${logoUrl ? '' : 'bg-secondary-container text-on-secondary-container'}`}>
            {logoUrl ? (
              <img src={logoUrl} alt={settings?.app_name ?? 'Logo aplikasi'} className="h-full w-full object-contain" />
            ) : (
              <Icon name="shield_person" className="text-[1.25rem]" filled />
            )}
          </span>
          <div className="flex flex-col">
            <span className="font-title text-title-md leading-tight">{settings?.app_name ?? 'WargaRT'} Platform</span>
            <span className="text-label-sm font-normal text-inverse-on-surface/60">Konsol superadmin</span>
          </div>
        </div>
        <nav className="flex flex-col gap-gutter-xs p-gutter-md" aria-label="Menu platform">
          {platformNav
            .filter((item) => !item.superadminOnly || (session?.user.platform_role ?? 'superadmin') === 'superadmin')
            .map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-gutter-sm rounded px-gutter-md py-2.5 text-body-md transition-colors ${
                  isActive ? 'bg-white/15 text-white' : 'text-inverse-on-surface/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon name={item.icon} className="text-[1.25rem]" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="border-t border-white/10 p-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <Avatar name={session?.user.name ?? '?'} size="sm" tone="secondary" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-label-lg text-white">{session?.user.name}</span>
            <span className="truncate text-label-sm font-normal text-inverse-on-surface/60">
              {session?.user.platform_role === 'support' ? 'Admin platform / support' : 'Superadmin platform'}
            </span>
          </div>
          <IconButton icon="logout" label="Keluar" className="!text-inverse-on-surface/70" onClick={handleLogout} />
        </div>
      </div>
    </div>
  );
}

export function PlatformShell() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-surface">
      <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 lg:block">
        <PlatformSidebar />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            className="absolute inset-0 bg-inverse-surface/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full w-[280px] shadow-modal">
            <PlatformSidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-gutter-md border-b border-outline-variant bg-surface-container-lowest px-gutter-md sm:px-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <IconButton icon="menu" label="Buka menu" className="lg:hidden" onClick={() => setMobileOpen(true)} />
            <div className="flex flex-col">
              <span className="text-label-sm text-on-surface-variant lg:hidden">WargaRT</span>
              <span className="font-title text-title-md text-on-surface">Konsol Platform</span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded border border-outline-variant bg-surface-container-low px-2.5 py-1 text-label-sm text-on-surface-variant">
            <Icon name="verified_user" className="text-[1rem] text-primary" />
            Akses superadmin teraudit
          </span>
        </header>

        <main className="flex-1 px-gutter-md py-gutter-lg sm:px-gutter-xl sm:py-gutter-xl">
          <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-gutter-xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
