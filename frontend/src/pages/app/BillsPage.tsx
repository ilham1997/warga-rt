import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatCurrency, formatDate, formatDateTime, formatPeriod, inputDate } from '../../lib/format';
import type { Bill, BillPayment, ContributionType, Paginated } from '../../types';
import { PAYMENT_METHODS, STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface BillsResponse extends Paginated<Bill> {
  summary: {
    billed: number;
    paid: number;
    outstanding: number;
    total: number;
    paid_count: number;
    partial_count: number;
    unpaid_count: number;
    cancelled_count: number;
  };
  periods: string[];
}

const currentPeriod = new Date().toISOString().slice(0, 7);

const statusTabs = [
  { value: '', label: 'Semua' },
  { value: 'unpaid', label: 'Belum bayar' },
  { value: 'partial', label: 'Sebagian' },
  { value: 'paid', label: 'Lunas' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

interface PaymentForm {
  amount: string;
  method: string;
  paid_date: string;
  paid_time: string;
  reference: string;
  notes: string;
}

function localDateNow(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());

  return now.toISOString().slice(0, 10);
}

function localTimeNow(): string {
  return new Date().toTimeString().slice(0, 5);
}

function BillsView({ arrearsOnly = false, embedded = false }: { arrearsOnly?: boolean; embedded?: boolean }) {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [period, setPeriod] = useState(searchParams.get('period') ?? (arrearsOnly ? '' : currentPeriod));
  const [status, setStatus] = useState(arrearsOnly ? '' : (searchParams.get('status') ?? ''));
  const [typeId, setTypeId] = useState('');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [paymentForm, setPaymentForm] = useState<PaymentForm>({
    amount: '',
    method: 'cash',
    paid_date: localDateNow(),
    paid_time: localTimeNow(),
    reference: '',
    notes: '',
  });
  const [paymentError, setPaymentError] = useState('');
  const [paymentProof, setPaymentProof] = useState<File | null>(null);
  const [cancelBillTarget, setCancelBillTarget] = useState<Bill | null>(null);
  const [cancelPaymentTarget, setCancelPaymentTarget] = useState<BillPayment | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ amount: '', adjustment: '0', due_date: '', notes: '' });
  const [editError, setEditError] = useState('');
  const [generateForm, setGenerateForm] = useState({ contribution_type_id: '', period: currentPeriod, due_date: '' });
  const [generateError, setGenerateError] = useState('');

  const canManage = hasPermission('contributions.manage');

  const typesQuery = useQuery<ContributionType[]>({
    queryKey: ['contribution-types'],
    queryFn: async () => {
      const response = await api.get<{ data: ContributionType[] }>('/contribution-types');

      return response.data.data;
    },
  });

  const activeTypes = useMemo(() => (typesQuery.data ?? []).filter((type) => type.is_active), [typesQuery.data]);

  const queryKey = ['bills', { page, period, status, typeId, search: deferredSearch, arrearsOnly }];
  const { data, isLoading, isError, error, refetch } = useQuery<BillsResponse>({
    queryKey,
    queryFn: async () => {
      const response = await api.get<BillsResponse>('/bills', {
        params: {
          page,
          period: period || undefined,
          status: status || undefined,
          contribution_type_id: typeId || undefined,
          q: deferredSearch || undefined,
          arrears: arrearsOnly ? 1 : undefined,
          per_page: 12,
        },
      });

      return response.data;
    },
  });

  const detailQuery = useQuery<Bill>({
    queryKey: ['bill', detailId],
    queryFn: async () => {
      const response = await api.get<{ bill: Bill }>(`/bills/${detailId}`);

      return response.data.bill;
    },
    enabled: Boolean(detailId),
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<{ message: string; created: number; skipped: number }>('/bills/generate', {
        contribution_type_id: generateForm.contribution_type_id,
        period: generateForm.period,
        due_date: generateForm.due_date || null,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setGenerateOpen(false);
      setGenerateError('');
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => setGenerateError(apiErrorMessage(exception)),
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      if (!paymentBill) {
        throw new Error('Tagihan tidak ditemukan');
      }

      const formData = new FormData();
      formData.append('amount', String(Number(paymentForm.amount)));
      formData.append('method', paymentForm.method);
      formData.append('paid_at', paymentForm.paid_date ? `${paymentForm.paid_date}T${paymentForm.paid_time || '00:00'}:00` : '');
      formData.append('reference', paymentForm.reference || '');
      formData.append('notes', paymentForm.notes || '');

      if (paymentProof) {
        formData.append('proof', paymentProof);
      }

      const response = await api.post<{ message: string }>(`/bills/${paymentBill.id}/payments`, formData);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setPaymentBill(null);
      setPaymentProof(null);
      setPaymentError('');
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      void queryClient.invalidateQueries({ queryKey: ['bill'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (exception) => setPaymentError(apiErrorMessage(exception)),
  });

  const cancelBillMutation = useMutation({
    mutationFn: async (bill: Bill) => {
      const response = await api.post<{ message: string }>(`/bills/${bill.id}/cancel`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setCancelBillTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      void queryClient.invalidateQueries({ queryKey: ['bill'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const cancelPaymentMutation = useMutation({
    mutationFn: async (payment: BillPayment) => {
      const response = await api.post<{ message: string }>(`/payments/${payment.id}/cancel`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setCancelPaymentTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      void queryClient.invalidateQueries({ queryKey: ['bill'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!detailQuery.data) {
        throw new Error('Tagihan tidak ditemukan');
      }

      const response = await api.put<{ message: string }>(`/bills/${detailQuery.data.id}`, {
        amount: Number(editForm.amount),
        adjustment: Number(editForm.adjustment || 0),
        due_date: editForm.due_date,
        notes: editForm.notes || null,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setEditOpen(false);
      setEditError('');
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      void queryClient.invalidateQueries({ queryKey: ['bill'] });
    },
    onError: (exception) => setEditError(apiErrorMessage(exception)),
  });

  useEffect(() => {
    if (searchParams.get('action') === 'generate' && canManage) {
      setGenerateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, canManage]);

  function openPayment(bill: Bill) {
    setPaymentBill(bill);
    setPaymentError('');
    setPaymentProof(null);
    setPaymentForm({
      amount: String(bill.remaining_amount || bill.net_amount),
      method: 'cash',
      paid_date: localDateNow(),
      paid_time: localTimeNow(),
      reference: '',
      notes: '',
    });
  }

  function openEdit(bill: Bill) {
    setEditForm({
      amount: String(bill.amount),
      adjustment: String(bill.adjustment),
      due_date: inputDate(bill.due_date),
      notes: bill.notes ?? '',
    });
    setEditError('');
    setEditOpen(true);
  }

  const summary = data?.summary;
  const periods = useMemo(() => {
    const list = [...(data?.periods ?? [])];

    if (!list.includes(currentPeriod)) {
      list.unshift(currentPeriod);
    }

    return list;
  }, [data]);

  return (
    <>
      {!embedded ? (
        <PageHeader
          eyebrow="Iuran warga"
          title={arrearsOnly ? 'Tunggakan Iuran' : 'Tagihan & Pembayaran'}
          description={
            arrearsOnly
              ? 'Daftar tagihan belum lunas dan sebagian. Catat pembayaran langsung dari daftar ini.'
              : 'Buat tagihan per KK atau per warga, catat pembayaran penuh maupun cicilan, dan pantau sisa tagihan.'
          }
          actions={
            canManage && !arrearsOnly ? (
              <Button variant="secondary" icon="add_card" onClick={() => setGenerateOpen(true)}>
                Buat tagihan periode
              </Button>
            ) : arrearsOnly ? (
              <Link to="/app/bills">
                <Button variant="secondary" icon="receipt_long">
                  Lihat semua tagihan
                </Button>
              </Link>
            ) : null
          }
        />
      ) : canManage && !arrearsOnly ? (
        <div className="flex justify-end">
          <Button variant="secondary" icon="add_card" onClick={() => setGenerateOpen(true)}>
            Buat tagihan periode
          </Button>
        </div>
      ) : null}

      <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total tagihan</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatCurrency(summary?.billed ?? 0)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Sudah dibayar</p>
          <p className="font-body text-title-lg tabular-nums text-success">{formatCurrency(summary?.paid ?? 0)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Sisa tagihan</p>
          <p className="font-body text-title-lg tabular-nums text-secondary">{formatCurrency(summary?.outstanding ?? 0)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Status</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone="success">{summary?.paid_count ?? 0} lunas</Badge>
            <Badge tone="warning">{summary?.partial_count ?? 0} sebagian</Badge>
            <Badge tone="danger">{summary?.unpaid_count ?? 0} belum</Badge>
          </div>
        </div>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-md border-b border-outline-variant p-gutter-md">
          <div className="flex flex-wrap items-center gap-1.5">
            {statusTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setStatus(tab.value);
                  setPage(1);
                }}
                className={`rounded border px-gutter-md py-1.5 text-label-sm transition-colors ${
                  status === tab.value
                    ? 'border-primary bg-surface-container-lowest text-primary'
                    : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-gutter-sm lg:flex-row lg:items-center">
            <div className="w-full lg:max-w-xs">
              <Input
                icon="search"
                placeholder="Cari nama kepala keluarga, KK, atau alamat…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                aria-label="Cari tagihan"
              />
            </div>
            <Select
              value={period}
              onChange={(event) => {
                setPeriod(event.target.value);
                setPage(1);
              }}
              options={periods.map((item) => ({ value: item, label: formatPeriod(item) }))}
              placeholder={arrearsOnly ? 'Semua periode' : 'Pilih periode'}
              containerClassName="w-full lg:w-48"
              aria-label="Filter periode"
            />
            <Select
              value={typeId}
              onChange={(event) => {
                setTypeId(event.target.value);
                setPage(1);
              }}
              options={(typesQuery.data ?? []).map((type) => ({ value: type.id, label: type.name }))}
              placeholder="Semua jenis iuran"
              containerClassName="w-full lg:w-56"
              aria-label="Filter jenis iuran"
            />
            <span className="ml-auto text-label-sm text-on-surface-variant">{data?.total ?? 0} tagihan</span>
          </div>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="receipt_long"
            title={arrearsOnly ? 'Tidak ada tunggakan' : 'Belum ada tagihan'}
            description={
              arrearsOnly
                ? 'Semua tagihan pada filter ini sudah lunas atau dibatalkan.'
                : 'Buat tagihan periode untuk seluruh KK/warga aktif melalui tombol di atas.'
            }
            action={canManage && !arrearsOnly ? <Button icon="add_card" onClick={() => setGenerateOpen(true)}>Buat tagihan</Button> : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Target</th>
                    <th className="hidden lg:table-cell">Jenis iuran</th>
                    <th className="hidden sm:table-cell">Tagihan</th>
                    <th className="hidden sm:table-cell">Dibayar</th>
                    <th className="hidden sm:table-cell">Sisa</th>
                    <th className="hidden sm:table-cell">Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((bill) => (
                    <tr
                      key={bill.id}
                      className="cursor-pointer transition-colors hover:bg-surface-container-low/60"
                      onClick={() => setDetailId(bill.id)}
                    >
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">
                            {bill.resident?.full_name ?? bill.household?.head_name ?? 'Tanpa nama'}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                            KK {bill.household?.kk_number ?? '—'} · {formatPeriod(bill.period)}
                          </span>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
                            <Badge tone={STATUS_TONES[bill.status] ?? 'neutral'}>{bill.status_label}</Badge>
                            <span className={`text-body-sm tabular-nums ${bill.remaining_amount > 0 ? 'text-secondary' : 'text-on-surface-variant'}`}>
                              Sisa {formatCurrency(bill.remaining_amount)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="hidden lg:table-cell">
                        <div className="flex flex-col">
                          <span className="text-on-surface-variant">{bill.contribution_type?.name ?? '—'}</span>
                          <span className="text-body-sm text-outline">{bill.contribution_type?.billing_unit_label ?? ''}</span>
                        </div>
                      </td>
                      <td className="hidden tabular-nums text-on-surface sm:table-cell">{formatCurrency(bill.net_amount)}</td>
                      <td className="hidden tabular-nums text-success sm:table-cell">{formatCurrency(bill.paid_total)}</td>
                      <td className={`hidden tabular-nums sm:table-cell ${bill.remaining_amount > 0 ? 'font-medium text-secondary' : 'text-on-surface-variant'}`}>
                        {formatCurrency(bill.remaining_amount)}
                      </td>
                      <td className="hidden sm:table-cell">
                        <Badge tone={STATUS_TONES[bill.status] ?? 'neutral'}>{bill.status_label}</Badge>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          {canManage && bill.status !== 'cancelled' && bill.remaining_amount > 0 ? (
                            <Button
                              size="sm"
                              icon="payments"
                              aria-label="Catat bayar"
                              onClick={(event) => {
                                event.stopPropagation();
                                openPayment(bill);
                              }}
                            >
                              <span className="hidden sm:inline">Catat bayar</span>
                            </Button>
                          ) : (
                            <IconButton icon="visibility" label="Lihat detail" onClick={() => setDetailId(bill.id)} />
                          )}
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
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Buat tagihan periode"
        description="Sistem membuat tagihan untuk seluruh target aktif sesuai satuan penagihan jenis iuran. Target yang sudah memiliki tagihan pada periode ini dilewati."
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenerateOpen(false)}>
              Batal
            </Button>
            <Button
              loading={generateMutation.isPending}
              icon="add_card"
              onClick={() => {
                if (!generateForm.contribution_type_id) {
                  setGenerateError('Pilih jenis iuran terlebih dahulu.');
                  return;
                }

                generateMutation.mutate();
              }}
            >
              Buat tagihan
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {generateError ? (
            <InlineAlert tone="danger" icon="error">
              {generateError}
            </InlineAlert>
          ) : null}
          <Select
            label="Jenis iuran"
            value={generateForm.contribution_type_id}
            onChange={(event) => setGenerateForm((current) => ({ ...current, contribution_type_id: event.target.value }))}
            placeholder="Pilih jenis iuran aktif"
            options={activeTypes.map((type) => ({
              value: type.id,
              label: `${type.name} — ${type.billing_unit_label} (${formatCurrency(type.default_amount)})`,
            }))}
            required
          />
          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Input
              label="Periode tagihan"
              type="month"
              value={generateForm.period}
              onChange={(event) => setGenerateForm((current) => ({ ...current, period: event.target.value }))}
              required
            />
            <DateInput
              label="Jatuh tempo (opsional)"
              value={generateForm.due_date}
              onChange={(value) => setGenerateForm((current) => ({ ...current, due_date: value }))}
              hint="Jika kosong, memakai tanggal jatuh tempo jenis iuran."
            />
          </div>
          <InlineAlert tone="neutral" icon="info">
            Penagihan per KK akan membuat satu tagihan per KK aktif. Penagihan per warga membuat satu tagihan untuk
            setiap warga aktif. Tidak ada penghapusan otomatis jika target pindah setelah tagihan dibuat.
          </InlineAlert>
        </div>
      </Modal>

      <Modal
        open={Boolean(paymentBill)}
        onClose={() => setPaymentBill(null)}
        title="Catat pembayaran"
        description={paymentBill ? `${paymentBill.resident?.full_name ?? paymentBill.household?.head_name ?? ''} · ${formatPeriod(paymentBill.period)}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaymentBill(null)}>
              Batal
            </Button>
            <Button loading={paymentMutation.isPending} icon="payments" onClick={() => paymentMutation.mutate()}>
              Simpan pembayaran
            </Button>
          </>
        }
      >
        {paymentBill ? (
          <div className="flex flex-col gap-gutter-md">
            {paymentError ? (
              <InlineAlert tone="danger" icon="error">
                {paymentError}
              </InlineAlert>
            ) : null}
            <div className="grid grid-cols-2 gap-2 rounded border border-outline-variant bg-surface-container-low p-3 text-body-sm">
              <div>
                <p className="text-on-surface-variant">Total tagihan</p>
                <p className="font-semibold tabular-nums text-on-surface">{formatCurrency(paymentBill.net_amount)}</p>
              </div>
              <div>
                <p className="text-on-surface-variant">Sisa saat ini</p>
                <p className="font-semibold tabular-nums text-secondary">{formatCurrency(paymentBill.remaining_amount)}</p>
              </div>
            </div>
            <MoneyInput
              label="Nominal pembayaran"
              value={paymentForm.amount}
              onChange={(value) => setPaymentForm((current) => ({ ...current, amount: value }))}
              required
              hint={`Maksimal sisa tagihan ${formatCurrency(paymentBill.remaining_amount)}.`}
            />
            <Select
              label="Metode"
              value={paymentForm.method}
              onChange={(event) => setPaymentForm((current) => ({ ...current, method: event.target.value }))}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method.value} value={method.value}>
                  {method.label}
                </option>
              ))}
            </Select>
            <div className="grid gap-gutter-md sm:grid-cols-[1fr_140px]">
              <DateInput
                label="Tanggal pembayaran"
                value={paymentForm.paid_date}
                onChange={(value) => setPaymentForm((current) => ({ ...current, paid_date: value }))}
              />
              <Input
                label="Waktu"
                type="time"
                value={paymentForm.paid_time}
                onChange={(event) => setPaymentForm((current) => ({ ...current, paid_time: event.target.value }))}
              />
            </div>
            <Input
              label="Nomor referensi / bukti (opsional)"
              value={paymentForm.reference}
              onChange={(event) => setPaymentForm((current) => ({ ...current, reference: event.target.value }))}
            />
            <label className="flex cursor-pointer flex-col gap-1.5">
              <span className="font-body text-label-sm text-on-surface-variant">Bukti pembayaran (opsional)</span>
              <span className="flex items-center gap-2 rounded border border-dashed border-outline-variant bg-surface-container-low px-3 py-2.5 text-body-sm text-on-surface-variant hover:border-primary">
                <span className="material-symbols-outlined text-[1.1rem] text-primary">upload_file</span>
                {paymentProof ? paymentProof.name : 'Pilih foto atau PDF bukti transfer'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                className="sr-only"
                onChange={(event) => setPaymentProof(event.target.files?.[0] ?? null)}
              />
            </label>
            <Textarea
              label="Catatan (opsional)"
              rows={2}
              value={paymentForm.notes}
              onChange={(event) => setPaymentForm((current) => ({ ...current, notes: event.target.value }))}
            />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Detail tagihan"
        description={detailQuery.data ? `${detailQuery.data.contribution_type?.name ?? ''} · ${formatPeriod(detailQuery.data.period)}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetailId(null)}>
              Tutup
            </Button>
            {canManage && detailQuery.data && detailQuery.data.status !== 'cancelled' ? (
              <>
                <Button
                  variant="secondary"
                  icon="edit"
                  onClick={() => {
                    if (detailQuery.data) {
                      openEdit(detailQuery.data);
                    }
                  }}
                >
                  Ubah tagihan
                </Button>
                {detailQuery.data.remaining_amount > 0 ? (
                  <Button icon="payments" onClick={() => {
                    if (detailQuery.data) {
                      openPayment(detailQuery.data);
                    }
                  }}>
                    Catat pembayaran
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      >
        {detailQuery.isLoading ? (
          <LoadingState />
        ) : detailQuery.isError || !detailQuery.data ? (
          <ErrorState message={apiErrorMessage(detailQuery.error)} />
        ) : (
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm rounded border border-outline-variant bg-surface-container-low p-gutter-md">
              <div>
                <p className="text-label-sm text-on-surface-variant">Target</p>
                <p className="text-title-md text-on-surface">
                  {detailQuery.data.resident?.full_name ?? detailQuery.data.household?.head_name ?? '—'}
                </p>
                <p className="font-mono text-mono-md text-on-surface-variant">
                  KK {detailQuery.data.household?.kk_number ?? '—'}
                </p>
              </div>
              <Badge tone={STATUS_TONES[detailQuery.data.status] ?? 'neutral'}>{detailQuery.data.status_label}</Badge>
            </div>

            <div className="grid grid-cols-2 gap-gutter-md sm:grid-cols-4">
              {[
                ['Nominal', formatCurrency(detailQuery.data.amount)],
                ['Penyesuaian', formatCurrency(detailQuery.data.adjustment)],
                ['Total tagihan', formatCurrency(detailQuery.data.net_amount)],
                ['Jatuh tempo', formatDate(detailQuery.data.due_date)],
                ['Dibayar sah', formatCurrency(detailQuery.data.paid_total)],
                ['Sisa', formatCurrency(detailQuery.data.remaining_amount)],
                ['Periode', formatPeriod(detailQuery.data.period)],
                ['Dibuat', formatDateTime(detailQuery.data.created_at)],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex flex-col gap-0.5">
                  <span className="text-label-sm text-on-surface-variant">{label}</span>
                  <span className="text-body-md text-on-surface">{value}</span>
                </div>
              ))}
            </div>

            {detailQuery.data.notes ? <InlineAlert tone="neutral" icon="notes">{detailQuery.data.notes}</InlineAlert> : null}

            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-title-md text-on-surface">Riwayat pembayaran</h3>
                <span className="text-label-sm text-on-surface-variant">{detailQuery.data.payments?.length ?? 0} entri</span>
              </div>
              <div className="overflow-hidden rounded border border-outline-variant">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Waktu</th>
                      <th>Nominal</th>
                      <th>Metode</th>
                      <th>Pencatat</th>
                      <th>Status</th>
                      <th className="text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detailQuery.data.payments ?? []).map((payment) => (
                      <tr key={payment.id}>
                        <td className="text-on-surface-variant">{formatDateTime(payment.paid_at)}</td>
                        <td className={`tabular-nums ${payment.status === 'cancelled' ? 'text-on-surface-variant line-through' : 'text-on-surface'}`}>
                          {formatCurrency(payment.amount)}
                        </td>
                        <td className="text-on-surface-variant">
                          {payment.method_label}
                          {payment.reference ? <span className="ml-1 font-mono text-[11px]">{payment.reference}</span> : null}
                          {payment.proof_url ? (
                            <button
                              type="button"
                              className="ml-2 inline-flex text-[11px] font-medium text-primary hover:underline"
                              onClick={() => {
                                void downloadFile(payment.proof_url ?? '', `bukti-${payment.id}`).catch((exception) =>
                                  toast.showToast(apiErrorMessage(exception), 'error'),
                                );
                              }}
                            >
                              Lihat bukti
                            </button>
                          ) : null}
                        </td>
                        <td className="text-on-surface-variant">{payment.receiver ?? '—'}</td>
                        <td>
                          <Badge tone={payment.status === 'cancelled' ? 'danger' : 'success'}>{payment.status_label}</Badge>
                        </td>
                        <td className="text-right">
                          {canManage && payment.status === 'valid' ? (
                            <Button size="sm" variant="ghost" onClick={() => setCancelPaymentTarget(payment)}>
                              Batalkan
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(detailQuery.data.payments ?? []).length === 0 ? (
                  <p className="px-gutter-md py-6 text-center text-body-sm text-on-surface-variant">
                    Belum ada pembayaran. Catat pembayaran pertama melalui tombol di bawah.
                  </p>
                ) : null}
              </div>
              {canManage && detailQuery.data.status !== 'cancelled' ? (
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="delete"
                    onClick={() => setCancelBillTarget(detailQuery.data ?? null)}
                  >
                    Batalkan tagihan
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Ubah tagihan"
        description="Nominal tidak boleh lebih kecil dari total pembayaran sah yang sudah tercatat."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Batal
            </Button>
            <Button loading={editMutation.isPending} icon="save" onClick={() => editMutation.mutate()}>
              Simpan
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {editError ? (
            <InlineAlert tone="danger" icon="error">
              {editError}
            </InlineAlert>
          ) : null}
          <MoneyInput
            label="Nominal tagihan"
            value={editForm.amount}
            onChange={(value) => setEditForm((current) => ({ ...current, amount: value }))}
            required
          />
          <MoneyInput
            label="Penyesuaian"
            value={editForm.adjustment}
            onChange={(value) => setEditForm((current) => ({ ...current, adjustment: value }))}
            allowNegative
            hint="Boleh negatif untuk diskon."
          />
          <DateInput
            label="Jatuh tempo"
            value={editForm.due_date}
            onChange={(value) => setEditForm((current) => ({ ...current, due_date: value }))}
            required
          />
          <Textarea
            label="Catatan"
            rows={2}
            value={editForm.notes}
            onChange={(event) => setEditForm((current) => ({ ...current, notes: event.target.value }))}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelBillTarget)}
        title="Batalkan tagihan?"
        description="Tagihan akan berstatus dibatalkan dan tidak dihitung sebagai kewajiban. Pembayaran sah harus dibatalkan terlebih dahulu."
        confirmLabel="Batalkan tagihan"
        loading={cancelBillMutation.isPending}
        onCancel={() => setCancelBillTarget(null)}
        onConfirm={() => {
          if (cancelBillTarget) {
            cancelBillMutation.mutate(cancelBillTarget);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(cancelPaymentTarget)}
        title="Batalkan pembayaran?"
        description="Pembayaran tidak dihapus permanen; status berubah menjadi dibatalkan dan tetap tercatat untuk audit. Status tagihan akan dihitung ulang."
        confirmLabel="Batalkan pembayaran"
        loading={cancelPaymentMutation.isPending}
        onCancel={() => setCancelPaymentTarget(null)}
        onConfirm={() => {
          if (cancelPaymentTarget) {
            cancelPaymentMutation.mutate(cancelPaymentTarget);
          }
        }}
      />
    </>
  );
}


export function BillsPage() {
  return <BillsView />;
}

export function ArrearsPage() {
  return <BillsView arrearsOnly />;
}

export function EmbeddedBillsPanel() {
  return <BillsView embedded />;
}


