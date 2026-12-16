import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/format';
import type { Order, Plan, SubscriptionDetail } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ProgressBar } from '../../components/ui/StatCard';
import { Icon } from '../../components/ui/Icon';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { STATUS_TONES } from '../../lib/constants';

const featureLabels: Record<string, string> = {
  max_households: 'Batas KK',
  max_residents: 'Batas warga',
  max_users: 'Batas pengguna',
  modules: 'Modul',
  data_export: 'Ekspor data',
  advanced_reports: 'Laporan lanjutan',
  custom_branding: 'Branding khusus',
  support_level: 'Dukungan',
  storage_limit_mb: 'Batas penyimpanan (MB)',
};

function featureValue(key: string, value: string): string {
  if (value === 'true') {
    return 'Termasuk';
  }

  if (value === 'false') {
    return 'Tidak termasuk';
  }

  if (key === 'storage_limit_mb') {
    return `${value} MB`;
  }

  return value;
}

interface QrPaymentState {
  orderId: string;
  orderNumber: string;
  qrDataUrl: string;
  total: number;
}

export function SubscriptionPage() {
  const { session, hasPermission, refresh } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const canManage = hasPermission('subscription.manage');
  const [qrPayment, setQrPayment] = useState<QrPaymentState | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<SubscriptionDetail>({
    queryKey: ['tenant-subscription'],
    queryFn: async () => {
      const response = await api.get<SubscriptionDetail>('/tenant/subscription');

      return response.data;
    },
  });

  const plansQuery = useQuery<Plan[]>({
    queryKey: ['public-plans'],
    queryFn: async () => {
      const response = await api.get<{ data: Plan[] }>('/plans');

      return response.data.data;
    },
    enabled: canManage,
    staleTime: 60_000,
  });

  const purchaseMutation = useMutation({
    mutationFn: async (planPriceId: string) => {
      const response = await api.post<{ message: string; order: { order_number: string } }>(
        '/tenant/subscription/orders',
        { plan_price_id: planPriceId },
      );

      return response.data;
    },
    onSuccess: async (result) => {
      toast.showToast(result.message, 'info');
      await refresh();
      void queryClient.invalidateQueries({ queryKey: ['tenant-subscription'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const cancelOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const response = await api.post<{ message: string }>(`/tenant/subscription/orders/${orderId}/cancel`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      void queryClient.invalidateQueries({ queryKey: ['tenant-subscription'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const qrStatusQuery = useQuery<{ order: Order }>({
    queryKey: ['tenant-subscription-order-status', qrPayment?.orderId],
    queryFn: async () => {
      const response = await api.get<{ order: Order }>(`/tenant/subscription/orders/${qrPayment?.orderId}/status`);

      return response.data;
    },
    enabled: Boolean(qrPayment),
    refetchInterval: (query) => (query.state.data?.order.status === 'pending' ? 4000 : false),
  });

  const isQrPaid = qrStatusQuery.data?.order.status === 'paid';

  const closeQrPayment = () => {
    const wasPaid = isQrPaid;
    setQrPayment(null);

    if (wasPaid) {
      toast.showToast('Pembayaran berhasil. Paket aktif.', 'success');
      void refresh();
      void queryClient.invalidateQueries({ queryKey: ['tenant-subscription'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    }
  };

  const checkoutMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const response = await api.post<{
        order?: Order;
        checkout_url?: string | null;
        qr_data_url?: string | null;
        message: string;
      }>(`/tenant/subscription/orders/${orderId}/checkout`);

      return response.data;
    },
    onSuccess: (result, orderId) => {
      toast.showToast(result.message, 'info');
      if (result.checkout_url) {
        window.open(result.checkout_url, '_blank', 'noopener,noreferrer');
      }
      if (result.qr_data_url) {
        setQrPayment({
          orderId: result.order?.id ?? orderId,
          orderNumber: result.order?.order_number ?? '-',
          qrDataUrl: result.qr_data_url,
          total: result.order?.total ?? 0,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['tenant-subscription'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const proofMutation = useMutation({
    mutationFn: async ({ orderId, file }: { orderId: string; file: File }) => {
      const formData = new FormData();
      formData.append('proof', file);
      const response = await api.post<{ message: string }>(`/tenant/subscription/orders/${orderId}/proof`, formData);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      void queryClient.invalidateQueries({ queryKey: ['tenant-subscription'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  if (isLoading) {
    return <LoadingState label="Memuat informasi paket…" />;
  }

  if (isError || !data) {
    return <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  const active = data.active;
  const tenant = session?.tenant;
  const quotaLabels: Record<string, string> = {
    households: 'KK',
    residents: 'Warga',
    users: 'Pengguna',
    storage: 'Penyimpanan (MB)',
  };

  const availablePrices =
    plansQuery.data
      ?.filter((plan) => plan.is_active)
      .flatMap((plan) =>
        (plan.prices ?? [])
          .filter((price) => price.is_active && price.purchase_type !== 'trial')
          .map((price) => ({ plan, price })),
      ) ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Paket & langganan"
        title="Paket Aktif & Hak Fitur"
        description="Hak fitur berasal dari subscription aktif atau lisensi permanen. Data tenant tidak dihapus saat masa aktif berakhir."
        actions={
          <Badge tone={tenant?.status === 'active' ? 'success' : tenant?.status === 'trial' ? 'warning' : 'danger'}>
            {tenant?.status_label ?? '—'}
          </Badge>
        }
      />

      {tenant && !['active', 'trial'].includes(tenant.status) ? (
        <InlineAlert tone="danger" icon="warning">
          Status langganan RT saat ini <strong>{tenant.status_label}</strong>. Operasi perubahan data dibatasi sampai
          langganan diperbarui. Data tetap tersimpan dan ekspor sesuai kebijakan tetap dapat diminta.
        </InlineAlert>
      ) : null}

      <div className="grid gap-gutter-lg lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-gutter-md">
          <article className="surface-card overflow-hidden">
            <div className="flex flex-col gap-gutter-sm border-b border-outline-variant bg-primary p-gutter-lg text-on-primary">
              <span className="text-label-sm uppercase tracking-[0.14em] text-on-primary-container">
                {active.is_lifetime ? 'Jual lepas / lisensi permanen' : active.source === 'subscription' ? 'Langganan aktif' : 'Tidak ada sumber aktif'}
              </span>
              <div className="flex flex-wrap items-end justify-between gap-gutter-md">
                <div>
                  <h2 className="font-headline text-headline-lg-mobile text-on-primary">{active.plan?.name ?? 'Belum ada paket'}</h2>
                  <p className="text-body-sm text-on-primary-container">{active.plan?.description}</p>
                </div>
                {active.is_lifetime ? (
                  <Badge tone="secondary">Lifetime</Badge>
                ) : active.ends_at ? (
                  <span className="text-label-sm text-on-primary-container">Aktif sampai {formatDate(active.ends_at)}</span>
                ) : null}
              </div>
            </div>

            <div className="grid gap-gutter-md p-gutter-lg sm:grid-cols-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-label-sm text-on-surface-variant">Mulai</span>
                <span className="text-body-md text-on-surface">{formatDate(active.starts_at)}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-label-sm text-on-surface-variant">Berakhir</span>
                <span className="text-body-md text-on-surface">{active.is_lifetime ? 'Permanen sesuai lisensi' : formatDate(active.ends_at)}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-label-sm text-on-surface-variant">Sumber hak</span>
                <span className="text-body-md capitalize text-on-surface">{active.source ?? '—'}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-label-sm text-on-surface-variant">Status tenant</span>
                <span className="text-body-md text-on-surface">{tenant?.status_label ?? '—'}</span>
              </div>
            </div>

            <div className="border-t border-outline-variant p-gutter-lg">
              <h3 className="mb-3 text-title-md text-on-surface">Hak fitur & batas</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(active.features).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm"
                  >
                    <span className="text-on-surface-variant">{featureLabels[key] ?? key.replaceAll('_', ' ')}</span>
                    <span className="font-medium text-on-surface">{featureValue(key, value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </article>

          <article className="surface-card overflow-hidden">
            <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
              <h2 className="text-title-md text-on-surface">Riwayat order</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Paket</th>
                    <th>Total</th>
                    <th>Tanggal</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((order) => (
                    <tr key={order.id}>
                      <td className="font-mono text-mono-md text-on-surface">{order.order_number}</td>
                      <td className="text-on-surface-variant">
                        {order.items?.[0]?.plan?.name ?? '—'}
                        {order.items?.[0]?.billing_interval ? (
                          <span className="text-body-sm text-outline"> · {order.items[0].billing_interval}</span>
                        ) : null}
                      </td>
                      <td className="tabular-nums text-on-surface">{formatCurrency(order.total)}</td>
                      <td className="text-on-surface-variant">{formatDate(order.ordered_at)}</td>
                      <td>
                        <Badge tone={STATUS_TONES[order.status] ?? 'neutral'}>{order.status_label}</Badge>
                      </td>
                      <td className="text-right">
                        {canManage && order.status === 'pending' ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {data.payment_gateway?.enabled ? (
                              <Button
                                size="sm"
                                icon="open_in_new"
                                loading={checkoutMutation.isPending && checkoutMutation.variables === order.id}
                                onClick={() => checkoutMutation.mutate(order.id)}
                              >
                                Bayar Online
                              </Button>
                            ) : null}
                            <label className="inline-flex cursor-pointer items-center rounded border border-outline-variant bg-surface-container-lowest px-gutter-md py-1.5 text-label-sm text-primary transition-colors hover:bg-surface-container-low">
                              {proofMutation.isPending && proofMutation.variables?.orderId === order.id ? 'Mengunggah...' : 'Unggah Bukti'}
                              <input
                                type="file"
                                className="sr-only"
                                accept="image/png,image/jpeg,image/webp,application/pdf"
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  if (file) {
                                    proofMutation.mutate({ orderId: order.id, file });
                                  }
                                  event.target.value = '';
                                }}
                              />
                            </label>
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={cancelOrderMutation.isPending && cancelOrderMutation.variables === order.id}
                              onClick={() => cancelOrderMutation.mutate(order.id)}
                            >
                              Batalkan
                            </Button>
                          </div>
                        ) : (
                          <span className="text-body-sm text-outline">-</span>
                        )}
                        {order.payments?.some((payment) => payment.status === 'pending' && payment.provider === 'manual') ? (
                          <p className="mt-1 text-label-sm font-normal text-warning">Bukti menunggu verifikasi</p>
                        ) : null}
                        {order.payments?.some((payment) => payment.status === 'pending' && payment.provider === 'wijayapay' && payment.qr_data_url) ? (
                          <button
                            type="button"
                            className="mt-1 block text-label-sm text-primary hover:underline"
                            onClick={() => {
                              const payment = order.payments?.find(
                                (item) => item.status === 'pending' && item.provider === 'wijayapay' && item.qr_data_url,
                              );
                              if (payment?.qr_data_url) {
                                setQrPayment({
                                  orderId: order.id,
                                  orderNumber: order.order_number,
                                  qrDataUrl: payment.qr_data_url,
                                  total: order.total,
                                });
                              }
                            }}
                          >
                            Tampilkan QRIS
                          </button>
                        ) : null}
                        {order.payments?.some((payment) => payment.status === 'pending' && payment.provider !== 'manual' && payment.checkout_url) ? (
                          <a
                            href={order.payments.find((payment) => payment.status === 'pending' && payment.checkout_url)?.checkout_url ?? '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 block text-label-sm text-primary hover:underline"
                          >
                            Lanjutkan pembayaran
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.orders.length === 0 ? (
                <p className="px-gutter-lg py-8 text-center text-body-sm text-on-surface-variant">Belum ada order.</p>
              ) : null}
            </div>
          </article>
        </div>

        <div className="flex flex-col gap-gutter-md">
          <article className="surface-card p-gutter-lg">
            <h2 className="mb-3 text-title-md text-on-surface">Pemakaian kuota</h2>
            <div className="flex flex-col gap-gutter-md">
              {Object.entries(data.quotas).map(([key, quota]) => (
                <div key={key}>
                  <div className="mb-1 flex items-center justify-between text-body-sm">
                    <span className="text-on-surface-variant">{quotaLabels[key] ?? key}</span>
                    <span className="font-medium tabular-nums text-on-surface">
                      {quota.used}
                      {quota.limit !== null ? ` / ${quota.limit}` : ' · tanpa batas'}
                    </span>
                  </div>
                  <ProgressBar
                    value={quota.limit ? (quota.used / quota.limit) * 100 : 4}
                    tone={quota.limit && quota.used / quota.limit > 0.85 ? 'warning' : 'primary'}
                  />
                </div>
              ))}
            </div>
          </article>

          {canManage ? (
            <article className="surface-card p-gutter-lg">
              <h2 className="mb-1 text-title-md text-on-surface">Perpanjang / aktifkan paket</h2>
              <p className="mb-3 text-body-sm text-on-surface-variant">
                Pilih paket untuk membuat order perpanjangan. Order berstatus menunggu pembayaran dan paket aktif setelah
                superadmin memverifikasi pembayaran. Anda dapat membatalkan order yang masih menunggu.
              </p>
              {plansQuery.isLoading ? (
                <p className="text-body-sm text-on-surface-variant">Memuat paket…</p>
              ) : availablePrices.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">Belum ada paket aktif yang dapat dipilih.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {availablePrices.map(({ plan, price }) => {
                    const isCurrent = active.is_lifetime
                      ? active.plan?.id === plan.id && price.purchase_type === 'lifetime'
                      : active.source === 'subscription' &&
                        active.plan?.id === plan.id &&
                        active.subscription?.plan_price_id === price.id;

                    return (
                    <div
                      key={price.id}
                      className={`flex flex-col gap-2 rounded border p-3 sm:flex-row sm:items-center sm:justify-between ${
                        isCurrent ? 'border-primary bg-primary/5' : 'border-outline-variant bg-surface-container-lowest'
                      }`}
                    >
                      <div className="flex flex-col">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-on-surface">{plan.name}</span>
                          {isCurrent ? <Badge tone="success">Sedang digunakan</Badge> : null}
                        </div>
                        <span className="text-body-sm text-on-surface-variant">
                          {formatCurrency(price.price)} ·{' '}
                          {price.purchase_type === 'lifetime'
                            ? 'lifetime'
                            : price.purchase_type === 'trial'
                              ? 'trial'
                              : price.billing_interval_label ?? price.billing_interval}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        icon="shopping_cart_checkout"
                        variant={isCurrent ? 'secondary' : 'primary'}
                        loading={purchaseMutation.isPending && purchaseMutation.variables === price.id}
                        onClick={() => purchaseMutation.mutate(price.id)}
                      >
                        {isCurrent ? 'Perpanjang' : 'Pilih'}
                      </Button>
                    </div>
                    );
                  })}
                </div>
              )}
            </article>
          ) : null}

          <article className="surface-card p-gutter-lg">
            <h2 className="mb-2 text-title-md text-on-surface">Catatan lisensi</h2>
            <p className="text-body-sm text-on-surface-variant">
              Lisensi jual lepas memberi hak pakai perangkat lunak sesuai versi/fitur yang dijanjikan. Hosting, backup,
              pembaruan besar, dan dukungan lanjutan diatur terpisah dalam kontrak.
            </p>
            <div className="mt-3 flex items-start gap-2 rounded border border-outline-variant bg-surface-container-low p-3 text-body-sm text-on-surface-variant">
              <Icon name="verified_user" className="mt-0.5 shrink-0 text-[1.1rem] text-primary" />
              {canManage
                ? 'Perubahan paket tercatat sebagai order baru. Paket aktif setelah pembayaran diverifikasi superadmin.'
                : 'Untuk perubahan paket atau perpanjangan, hubungi Ketua RT yang memiliki izin pengelolaan langganan.'}
            </div>
          </article>

          <article className="surface-card p-gutter-lg">
            <h2 className="mb-2 text-title-md text-on-surface">Riwayat langganan</h2>
            <div className="flex flex-col divide-y divide-outline-variant">
              {data.subscriptions.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant">Belum ada riwayat langganan.</p>
              ) : (
                data.subscriptions.map((subscription) => (
                  <div key={subscription.id} className="flex flex-col gap-1 py-2 text-body-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-on-surface">{subscription.plan?.name ?? '—'}</span>
                      <Badge tone={STATUS_TONES[subscription.status] ?? 'neutral'}>{subscription.status_label}</Badge>
                    </div>
                    <span className="text-on-surface-variant">
                      {formatDate(subscription.starts_at)} – {formatDate(subscription.ends_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </article>

          {data.licenses.length > 0 ? (
            <article className="surface-card p-gutter-lg">
              <h2 className="mb-2 text-title-md text-on-surface">Lisensi</h2>
              <div className="flex flex-col divide-y divide-outline-variant">
                {data.licenses.map((license) => (
                  <div key={license.id} className="flex flex-col gap-1 py-2 text-body-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-md text-on-surface">{license.license_key}</span>
                      <Badge tone={STATUS_TONES[license.status] ?? 'neutral'}>{license.status_label}</Badge>
                    </div>
                    <span className="text-on-surface-variant">
                      {license.plan?.name} · diterbitkan {formatDateTime(license.issued_at)}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          ) : null}
        </div>
      </div>

      <Modal
        open={Boolean(qrPayment)}
        onClose={closeQrPayment}
        title="Pembayaran QRIS"
        description={qrPayment ? `Order ${qrPayment.orderNumber}` : undefined}
        size="sm"
        footer={
          <Button variant="secondary" onClick={closeQrPayment}>
            Tutup
          </Button>
        }
      >
        {qrPayment ? (
          <div className="flex flex-col items-center gap-3 text-center">
            {isQrPaid ? (
              <div className="flex flex-col items-center gap-2 rounded border border-success/30 bg-success-container p-gutter-md text-on-success-container">
                <Icon name="check_circle" className="text-[2rem] text-success" filled />
                <p className="font-medium">Pembayaran berhasil. Paket akan segera aktif.</p>
                <p className="text-body-sm">Klik Tutup untuk memuat ulang status paket.</p>
              </div>
            ) : (
              <>
                <img
                  src={qrPayment.qrDataUrl}
                  alt="QRIS Pembayaran"
                  className="h-56 w-56 rounded border border-outline-variant bg-white p-2"
                />
                <p className="font-title text-title-lg tabular-nums text-on-surface">{formatCurrency(qrPayment.total)}</p>
                <p className="text-body-sm text-on-surface-variant">
                  Scan QRIS dengan aplikasi e-wallet atau m-banking. Status pembayaran diperbarui otomatis.
                </p>
                <p className="text-label-sm text-outline">
                  {qrStatusQuery.isFetching ? 'Memeriksa status pembayaran...' : 'Menunggu pembayaran...'}
                </p>
              </>
            )}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
