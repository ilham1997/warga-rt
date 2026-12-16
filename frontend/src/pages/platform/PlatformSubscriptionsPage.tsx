import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { License, Paginated, Subscription } from '../../types';
import { STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Input';
import { Tabs } from '../../components/ui/Tabs';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { ErrorState, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

type Mode = 'subscriptions' | 'licenses';

export function PlatformSubscriptionsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('subscriptions');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [cancelSub, setCancelSub] = useState<Subscription | null>(null);
  const [revokeLicense, setRevokeLicense] = useState<License | null>(null);

  const subscriptionsQuery = useQuery<Paginated<Subscription>>({
    queryKey: ['platform-subscriptions', page, status],
    queryFn: async () => {
      const response = await api.get<Paginated<Subscription>>('/platform/subscriptions', {
        params: { page, status: status || undefined, per_page: 20 },
      });

      return response.data;
    },
    enabled: mode === 'subscriptions',
  });

  const licensesQuery = useQuery<Paginated<License>>({
    queryKey: ['platform-licenses', page, status],
    queryFn: async () => {
      const response = await api.get<Paginated<License>>('/platform/licenses', {
        params: { page, status: status || undefined, per_page: 20 },
      });

      return response.data;
    },
    enabled: mode === 'licenses',
  });

  const cancelMutation = useMutation({
    mutationFn: async (subscription: Subscription) => {
      const response = await api.post<{ message: string }>(`/platform/subscriptions/${subscription.id}/cancel`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setCancelSub(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-subscriptions'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const revokeMutation = useMutation({
    mutationFn: async (license: License) => {
      const response = await api.post<{ message: string }>(`/platform/licenses/${license.id}/revoke`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setRevokeLicense(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-licenses'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const activeQuery = mode === 'subscriptions' ? subscriptionsQuery : licensesQuery;
  const data = activeQuery.data;

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Langganan & Lisensi"
        description="Subscription memiliki masa aktif dan masa tenggang. Lisensi jual lepas bersifat permanen kecuali ketentuan lisensi menyatakan lain."
      />

      <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          tabs={[
            { id: 'subscriptions', label: 'Subscription', icon: 'autorenew' },
            { id: 'licenses', label: 'Lisensi lifetime', icon: 'verified' },
          ]}
          value={mode}
          onChange={(value) => {
            setMode(value as Mode);
            setStatus('');
            setPage(1);
          }}
        />
        <Select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          options={
            mode === 'subscriptions'
              ? [
                  { value: 'active', label: 'Aktif' },
                  { value: 'pending', label: 'Menunggu' },
                  { value: 'expired', label: 'Berakhir' },
                  { value: 'cancelled', label: 'Dibatalkan' },
                ]
              : [
                  { value: 'active', label: 'Aktif' },
                  { value: 'revoked', label: 'Dicabut' },
                ]
          }
          placeholder="Semua status"
          containerClassName="w-full sm:w-48"
        />
      </div>

      <section className="surface-card overflow-hidden">
        {activeQuery.isLoading ? (
          <LoadingState />
        ) : activeQuery.isError ? (
          <ErrorState message={apiErrorMessage(activeQuery.error)} onRetry={() => void activeQuery.refetch()} />
        ) : !data || data.data.length === 0 ? (
          <p className="px-gutter-lg py-10 text-center text-body-sm text-on-surface-variant">
            Belum ada {mode === 'subscriptions' ? 'langganan' : 'lisensi'} pada filter ini.
          </p>
        ) : mode === 'subscriptions' ? (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Tenant</th>
                    <th>Paket</th>
                    <th>Mulai</th>
                    <th>Berakhir</th>
                    <th>Grace</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {(subscriptionsQuery.data?.data ?? []).map((subscription) => (
                    <tr key={subscription.id}>
                      <td className="font-medium text-on-surface">{subscription.tenant?.name ?? '—'}</td>
                      <td className="text-on-surface-variant">{subscription.plan?.name ?? '—'}</td>
                      <td className="text-on-surface-variant">{formatDate(subscription.starts_at)}</td>
                      <td className="text-on-surface-variant">{formatDate(subscription.ends_at)}</td>
                      <td className="text-on-surface-variant">{formatDate(subscription.grace_ends_at)}</td>
                      <td>
                        <Badge tone={STATUS_TONES[subscription.status] ?? 'neutral'}>{subscription.status_label}</Badge>
                      </td>
                      <td className="text-right">
                        {subscription.status === 'active' ? (
                          <Button size="sm" variant="ghost" onClick={() => setCancelSub(subscription)}>
                            Batalkan
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={subscriptionsQuery.data?.current_page ?? 1}
              lastPage={subscriptionsQuery.data?.last_page ?? 1}
              total={subscriptionsQuery.data?.total ?? 0}
              from={subscriptionsQuery.data?.from ?? null}
              to={subscriptionsQuery.data?.to ?? null}
              onPageChange={setPage}
            />
          </>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Lisensi</th>
                    <th>Tenant</th>
                    <th>Paket</th>
                    <th>Diterbitkan</th>
                    <th>Berakhir</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {(licensesQuery.data?.data ?? []).map((license) => (
                    <tr key={license.id}>
                      <td className="font-mono text-mono-md text-on-surface">{license.license_key}</td>
                      <td className="text-on-surface-variant">{license.tenant?.name ?? '—'}</td>
                      <td className="text-on-surface-variant">{license.plan?.name ?? '—'}</td>
                      <td className="text-on-surface-variant">{formatDate(license.issued_at)}</td>
                      <td className="text-on-surface-variant">{license.expires_at ? formatDate(license.expires_at) : 'Permanen'}</td>
                      <td>
                        <Badge tone={STATUS_TONES[license.status] ?? 'neutral'}>{license.status_label}</Badge>
                      </td>
                      <td className="text-right">
                        {license.status === 'active' ? (
                          <Button size="sm" variant="ghost" onClick={() => setRevokeLicense(license)}>
                            Cabut
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={licensesQuery.data?.current_page ?? 1}
              lastPage={licensesQuery.data?.last_page ?? 1}
              total={licensesQuery.data?.total ?? 0}
              from={licensesQuery.data?.from ?? null}
              to={licensesQuery.data?.to ?? null}
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(cancelSub)}
        title="Batalkan langganan?"
        description={`Langganan ${cancelSub?.plan?.name ?? ''} untuk ${cancelSub?.tenant?.name ?? ''} akan berstatus dibatalkan. Data tenant tetap tersimpan.`}
        confirmLabel="Batalkan langganan"
        loading={cancelMutation.isPending}
        onCancel={() => setCancelSub(null)}
        onConfirm={() => {
          if (cancelSub) {
            cancelMutation.mutate(cancelSub);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(revokeLicense)}
        title="Cabut lisensi?"
        description={`Lisensi ${revokeLicense?.license_key ?? ''} akan dicabut. Tindakan ini teraudit dan memengaruhi hak fitur tenant.`}
        confirmLabel="Cabut lisensi"
        loading={revokeMutation.isPending}
        onCancel={() => setRevokeLicense(null)}
        onConfirm={() => {
          if (revokeLicense) {
            revokeMutation.mutate(revokeLicense);
          }
        }}
      />
    </>
  );
}
