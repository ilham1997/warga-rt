import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatCurrency, formatDateTime, formatPeriod } from '../../lib/format';
import type { Paginated, Payment } from '../../types';
import { PAYMENT_METHODS, STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface PaymentsResponse extends Paginated<Payment> {
  summary: { valid_total: number; cancelled_total: number };
  periods: string[];
}

export function PaymentsPage({ embedded = false }: { embedded?: boolean }) {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [period, setPeriod] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<Payment | null>(null);

  const canManage = hasPermission('contributions.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<PaymentsResponse>({
    queryKey: ['payments', page, deferredSearch, period, status, method],
    queryFn: async () => {
      const response = await api.get<PaymentsResponse>('/payments', {
        params: {
          page,
          q: deferredSearch || undefined,
          period: period || undefined,
          status: status || undefined,
          method: method || undefined,
          per_page: 15,
        },
      });

      return response.data;
    },
  });

  const periods = useMemo(() => data?.periods ?? [], [data]);

  const cancelMutation = useMutation({
    mutationFn: async (payment: Payment) => {
      const response = await api.post<{ message: string }>(`/payments/${payment.id}/cancel`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setCancelTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  return (
    <>
      {!embedded ? (
        <PageHeader
          eyebrow="Iuran warga"
          title="Riwayat Pembayaran"
          description="Pembayaran sah dan dibatalkan tetap tersimpan. Transaksi batal tidak dihitung sebagai penerimaan."
          actions={
            <Link to="/app/bills">
              <Button icon="payments">Catat pembayaran baru</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex justify-end">
          <Link to="/app/bills">
            <Button variant="secondary" icon="payments">
              Catat pembayaran baru
            </Button>
          </Link>
        </div>
      )}

      <section className="grid gap-gutter-sm sm:grid-cols-3">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total pembayaran sah (filter)</p>
          <p className="font-body text-title-lg tabular-nums text-success">{formatCurrency(data?.summary.valid_total ?? 0)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total dibatalkan (filter)</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface-variant">{formatCurrency(data?.summary.cancelled_total ?? 0)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Entri pembayaran</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{data?.total ?? 0}</p>
        </div>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md xl:flex-row xl:items-center">
          <div className="w-full xl:max-w-sm">
            <Input
              icon="search"
              placeholder="Cari referensi, KK, alamat, atau nama warga…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              aria-label="Cari pembayaran"
            />
          </div>
          <Select
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value);
              setPage(1);
            }}
            options={periods.map((item) => ({ value: item, label: formatPeriod(item) }))}
            placeholder="Semua periode"
            containerClassName="w-full xl:w-44"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            options={[
              { value: 'valid', label: 'Sah' },
              { value: 'cancelled', label: 'Dibatalkan' },
            ]}
            placeholder="Semua status"
            containerClassName="w-full xl:w-40"
          />
          <Select
            value={method}
            onChange={(event) => {
              setMethod(event.target.value);
              setPage(1);
            }}
            options={PAYMENT_METHODS.map((item) => ({ value: item.value, label: item.label }))}
            placeholder="Semua metode"
            containerClassName="w-full xl:w-40"
          />
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="account_balance_wallet"
            title="Belum ada pembayaran"
            description="Pembayaran dicatat dari halaman tagihan agar sisa tagihan dan status dihitung otomatis."
            action={<Link to="/app/bills"><Button icon="receipt_long">Buka tagihan</Button></Link>}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Kepala keluarga / warga</th>
                    <th className="hidden md:table-cell">Iuran & periode</th>
                    <th>Nominal</th>
                    <th className="hidden sm:table-cell">Metode</th>
                    <th className="hidden lg:table-cell">Pencatat</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((payment) => (
                    <tr key={payment.id}>
                      <td className="whitespace-nowrap text-on-surface-variant">{formatDateTime(payment.paid_at)}</td>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">
                            {payment.bill?.household?.head_name ?? '—'}
                          </span>
                          <span className="text-body-sm text-on-surface-variant">{payment.bill?.household?.address ?? '—'}</span>
                        </div>
                      </td>
                      <td className="hidden md:table-cell">
                        <div className="flex flex-col">
                          <span className="text-on-surface-variant">{payment.bill?.contribution_type ?? '—'}</span>
                          <span className="text-body-sm text-outline">{payment.bill?.period ? formatPeriod(payment.bill.period) : '—'}</span>
                        </div>
                      </td>
                      <td className={`tabular-nums ${payment.status === 'cancelled' ? 'text-on-surface-variant line-through' : 'font-medium text-success'}`}>
                        {formatCurrency(payment.amount)}
                      </td>
                      <td className="hidden sm:table-cell">
                        <div className="flex flex-col">
                          <span className="text-on-surface-variant">{payment.method_label}</span>
                          {payment.reference ? <span className="font-mono text-[11px] text-outline">{payment.reference}</span> : null}
                        </div>
                      </td>
                      <td className="hidden text-on-surface-variant lg:table-cell">{payment.receiver ?? '—'}</td>
                      <td>
                        <Badge tone={STATUS_TONES[payment.status] ?? 'neutral'}>{payment.status_label}</Badge>
                      </td>
                      <td className="text-right">
                        {canManage && payment.status === 'valid' ? (
                          <Button size="sm" variant="ghost" onClick={() => setCancelTarget(payment)}>
                            Batalkan
                          </Button>
                        ) : (
                          <span className="text-body-sm text-outline">Teraudit</span>
                        )}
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

      <p className="text-body-sm text-on-surface-variant">
        Pembatalan tidak menghapus transaksi. Jejak audit tetap tersimpan dan status tagihan dihitung ulang dari
        pembayaran yang sah.
      </p>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan pembayaran?"
        description={`Pembayaran ${formatCurrency(cancelTarget?.amount ?? 0)} akan berstatus dibatalkan dan tidak dihitung sebagai penerimaan sah.`}
        confirmLabel="Batalkan pembayaran"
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
