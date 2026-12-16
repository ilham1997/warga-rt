import { useDeferredValue, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/format';
import type { Order, Paginated } from '../../types';
import { STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

export function PlatformOrdersPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<Order | null>(null);
  const [payTarget, setPayTarget] = useState<Order | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<Order>>({
    queryKey: ['platform-orders', page, deferredSearch, status],
    queryFn: async () => {
      const response = await api.get<Paginated<Order>>('/platform/orders', {
        params: { page, q: deferredSearch || undefined, status: status || undefined, per_page: 20 },
      });

      return response.data;
    },
  });

  const payMutation = useMutation({
    mutationFn: async (order: Order) => {
      const response = await api.post<{ message: string }>(`/platform/orders/${order.id}/mark-paid`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setPayTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-subscriptions'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const cancelMutation = useMutation({
    mutationFn: async (order: Order) => {
      const response = await api.post<{ message: string }>(`/platform/orders/${order.id}/cancel`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setCancelTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-orders'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Order & Pembayaran"
        description="Verifikasi pembayaran order paket. Aktivasi idempotent: order yang sama tidak dapat mengaktifkan entitlement dua kali."
        actions={
          <Button variant="secondary" icon="refresh" onClick={() => void refetch()}>
            Perbarui
          </Button>
        }
      />

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-sm">
            <Input
              icon="search"
              placeholder="Cari nomor order atau nama tenant…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            options={[
              { value: 'pending', label: 'Menunggu pembayaran' },
              { value: 'paid', label: 'Dibayar' },
              { value: 'cancelled', label: 'Dibatalkan' },
              { value: 'expired', label: 'Kedaluwarsa' },
            ]}
            placeholder="Semua status"
            containerClassName="w-full sm:w-56"
          />
          <span className="ml-auto text-label-sm text-on-surface-variant">{data?.total ?? 0} order</span>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon="shopping_cart" title="Belum ada order" description="Order dibuat saat pendaftaran tenant baru memilih paket berbayar." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Tenant</th>
                    <th>Paket</th>
                    <th>Total</th>
                    <th className="hidden sm:table-cell">Tanggal</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <button type="button" onClick={() => setDetail(order)} className="font-mono text-mono-md text-primary hover:underline">
                          {order.order_number}
                        </button>
                      </td>
                      <td className="text-on-surface-variant">{order.tenant?.name ?? '—'}</td>
                      <td>
                        <div className="flex flex-col">
                          <span className="text-on-surface">{order.items?.[0]?.plan?.name ?? '—'}</span>
                          <span className="text-body-sm text-on-surface-variant">
                            {order.items?.[0]?.purchase_type ?? ''} {order.items?.[0]?.billing_interval ? `· ${order.items[0].billing_interval}` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="tabular-nums text-on-surface">{formatCurrency(order.total)}</td>
                      <td className="hidden text-on-surface-variant sm:table-cell">{formatDate(order.ordered_at)}</td>
                      <td>
                        <Badge tone={STATUS_TONES[order.status] ?? 'neutral'}>{order.status_label}</Badge>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <IconButton icon="visibility" label="Detail order" onClick={() => setDetail(order)} />
                          {order.status === 'pending' ? (
                            <>
                              <Button size="sm" onClick={() => setPayTarget(order)}>
                                Tandai dibayar
                              </Button>
                              <IconButton icon="cancel" label="Batalkan order" onClick={() => setCancelTarget(order)} />
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.current_page}
              lastPage={data.last_page}
              total={data.total}
              from={data.from}
              to={data.to}
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Detail order"
        description={detail?.order_number}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetail(null)}>
              Tutup
            </Button>
            {detail?.status === 'pending' ? (
              <Button
                onClick={() => {
                  setPayTarget(detail);
                  setDetail(null);
                }}
              >
                Tandai dibayar
              </Button>
            ) : null}
          </>
        }
      >
        {detail ? (
          <div className="flex flex-col gap-gutter-lg">
            <div className="grid grid-cols-2 gap-gutter-md text-body-sm">
              <div className="flex flex-col">
                <span className="text-on-surface-variant">Tenant</span>
                <span className="font-medium text-on-surface">{detail.tenant?.name ?? '—'}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-on-surface-variant">Status</span>
                <Badge tone={STATUS_TONES[detail.status] ?? 'neutral'}>{detail.status_label}</Badge>
              </div>
              <div className="flex flex-col">
                <span className="text-on-surface-variant">Dibuat</span>
                <span className="text-on-surface">{formatDateTime(detail.ordered_at)}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-on-surface-variant">Total</span>
                <span className="font-semibold tabular-nums text-on-surface">{formatCurrency(detail.total)}</span>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-title-md text-on-surface">Rincian</h3>
              <div className="overflow-hidden rounded border border-outline-variant">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Paket</th>
                      <th>Model</th>
                      <th>Harga</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail.items ?? []).map((item) => (
                      <tr key={item.id}>
                        <td className="text-on-surface">{item.plan?.name ?? '—'}</td>
                        <td className="text-on-surface-variant">
                          {item.purchase_type} {item.billing_interval ? `· ${item.billing_interval}` : ''}
                        </td>
                        <td className="tabular-nums text-on-surface">{formatCurrency(item.unit_price)}</td>
                        <td className="tabular-nums text-on-surface">{formatCurrency(item.total_price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {(detail.payments ?? []).length > 0 ? (
              <div>
                <h3 className="mb-2 text-title-md text-on-surface">Pembayaran</h3>
                <div className="flex flex-col divide-y divide-outline-variant rounded border border-outline-variant">
                  {detail.payments?.map((payment) => (
                    <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-body-sm">
                      <div className="flex flex-col">
                        <span className="text-on-surface">
                          {payment.provider} · {payment.provider_reference ?? '—'}
                        </span>
                        <span className="text-on-surface-variant">{formatDateTime(payment.paid_at)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums text-on-surface">{formatCurrency(payment.amount)}</span>
                        <Badge tone={payment.status === 'paid' ? 'success' : payment.status === 'failed' ? 'danger' : 'warning'}>
                          {payment.status}
                        </Badge>
                        {payment.proof_url ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon="download"
                            onClick={() => void downloadFile(`/platform/orders/${detail.id}/proof`, `bukti-order-${detail.order_number}`)}
                          >
                            Bukti
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(payTarget)}
        title="Tandai order dibayar?"
        description={`Order ${payTarget?.order_number ?? ''} akan diaktifkan dan masa aktif/entitlement tenant diperbarui. Aksi ini idempotent.`}
        confirmLabel="Tandai dibayar"
        tone="primary"
        loading={payMutation.isPending}
        onCancel={() => setPayTarget(null)}
        onConfirm={() => {
          if (payTarget) {
            payMutation.mutate(payTarget);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan order?"
        description={`Order ${cancelTarget?.order_number ?? ''} akan dibatalkan dan tidak dapat diaktifkan.`}
        confirmLabel="Batalkan order"
        loading={cancelMutation.isPending}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget) {
            cancelMutation.mutate(cancelTarget);
          }
        }}
      />
    </>
  );
}
