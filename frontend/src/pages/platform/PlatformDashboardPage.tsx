import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, apiErrorMessage } from '../../lib/api';
import { formatCurrency, formatDateTime, formatNumber } from '../../lib/format';
import type { PlatformDashboard } from '../../types';
import { STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard, ProgressBar } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { ErrorState, LoadingState } from '../../components/ui/Feedback';

const statusLabels: Record<string, string> = {
  trial: 'Trial',
  pending_payment: 'Menunggu pembayaran',
  active: 'Aktif',
  past_due: 'Jatuh tempo',
  suspended: 'Ditangguhkan',
  cancelled: 'Dibatalkan',
};

export function PlatformDashboardPage() {
  const { data, isLoading, isError, error, refetch } = useQuery<PlatformDashboard>({
    queryKey: ['platform-dashboard'],
    queryFn: async () => {
      const response = await api.get<PlatformDashboard>('/platform/dashboard');

      return response.data;
    },
  });

  if (isLoading) {
    return <LoadingState label="Memuat dashboard platform…" />;
  }

  if (isError || !data) {
    return <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  const statuses = data.tenants.by_status;
  const totalTenants = data.tenants.total || 1;

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Dashboard Superadmin"
        description="Ringkasan tenant, langganan, lisensi, order, dan aktivitas operasional platform."
        actions={
          <Button variant="secondary" icon="refresh" onClick={() => void refetch()}>
            Perbarui
          </Button>
        }
      />

      <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total tenant / RT" value={formatNumber(data.tenants.total)} hint={`${statuses.active ?? 0} aktif · ${statuses.trial ?? 0} trial`} icon="apartment" />
        <StatCard label="Langganan aktif" value={formatNumber(data.subscriptions.active)} hint={`${data.subscriptions.licenses} lisensi permanen`} icon="card_membership" tone="success" />
        <StatCard label="Pendapatan tercatat" value={formatCurrency(data.orders.revenue)} hint={`${data.orders.paid} order dibayar`} icon="payments" tone="secondary" />
        <StatCard label="Order menunggu" value={formatNumber(data.orders.pending)} hint="Perlu verifikasi pembayaran" icon="pending_actions" tone={data.orders.pending > 0 ? 'warning' : 'neutral'} />
      </section>

      <section className="grid gap-gutter-md lg:grid-cols-[1fr_1.4fr]">
        <article className="surface-card p-gutter-lg">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-title-md text-on-surface">Tenant per status</h2>
            <Icon name="donut_large" className="text-[1.3rem] text-primary" />
          </div>
          <div className="flex flex-col gap-gutter-sm">
            {['trial', 'pending_payment', 'active', 'past_due', 'suspended', 'cancelled'].map((status) => {
              const value = Number(statuses[status] ?? 0);

              return (
                <div key={status}>
                  <div className="mb-1 flex items-center justify-between text-body-sm">
                    <span className="text-on-surface-variant">{statusLabels[status] ?? status}</span>
                    <span className="font-semibold tabular-nums text-on-surface">{value}</span>
                  </div>
                  <ProgressBar
                    value={(value / totalTenants) * 100}
                    tone={status === 'active' ? 'success' : status === 'trial' ? 'primary' : status === 'suspended' || status === 'cancelled' ? 'danger' : 'warning'}
                  />
                </div>
              );
            })}
          </div>
          <Link to="/platform/tenants" className="mt-4 inline-flex items-center gap-1 text-label-sm text-primary hover:underline">
            Kelola tenant <Icon name="arrow_forward" className="text-[1rem]" />
          </Link>
        </article>

        <article className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="text-title-md text-on-surface">Tenant terbaru</h2>
            <Link to="/platform/tenants" className="text-label-sm text-primary hover:underline">
              Lihat semua
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>RT / wilayah</th>
                  <th>Pemilik</th>
                  <th>Data</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_tenants.map((tenant) => (
                  <tr key={tenant.id}>
                    <td>
                      <div className="flex flex-col">
                        <span className="font-medium text-on-surface">{tenant.name}</span>
                        <span className="text-body-sm text-on-surface-variant">
                          {tenant.village}, {tenant.city}
                        </span>
                      </div>
                    </td>
                    <td className="text-on-surface-variant">{tenant.owner?.name ?? '—'}</td>
                    <td className="text-body-sm text-on-surface-variant">
                      {tenant.households_count ?? 0} KK · {tenant.residents_count ?? 0} warga
                    </td>
                    <td>
                      <Badge tone={STATUS_TONES[tenant.status] ?? 'neutral'}>{tenant.status_label}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      <section className="grid gap-gutter-md lg:grid-cols-2">
        <article className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="text-title-md text-on-surface">Order terbaru</h2>
            <Link to="/platform/orders" className="text-label-sm text-primary hover:underline">
              Kelola order
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Tenant</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.map((order) => (
                  <tr key={order.id}>
                    <td className="font-mono text-mono-md text-on-surface">{order.order_number}</td>
                    <td className="text-on-surface-variant">{order.tenant?.name ?? '—'}</td>
                    <td className="tabular-nums text-on-surface">{formatCurrency(order.total)}</td>
                    <td>
                      <Badge tone={STATUS_TONES[order.status] ?? 'neutral'}>{order.status_label}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="text-title-md text-on-surface">Aktivitas platform</h2>
            <Link to="/platform/audit" className="text-label-sm text-primary hover:underline">
              Audit lengkap
            </Link>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant">
            {data.recent_activity.map((log) => (
              <div key={log.id} className="flex items-start justify-between gap-gutter-md px-gutter-lg py-2.5">
                <div className="flex flex-col">
                  <span className="text-body-sm font-medium text-on-surface">{log.action}</span>
                  <span className="text-body-sm text-on-surface-variant">
                    {log.user?.name ?? 'Sistem'} {log.tenant ? `· ${log.tenant.name}` : ''}
                  </span>
                </div>
                <span className="whitespace-nowrap text-body-sm text-outline">{formatDateTime(log.created_at)}</span>
              </div>
            ))}
            {data.recent_activity.length === 0 ? (
              <p className="px-gutter-lg py-8 text-center text-body-sm text-on-surface-variant">Belum ada aktivitas.</p>
            ) : null}
          </div>
        </article>
      </section>
    </>
  );
}
