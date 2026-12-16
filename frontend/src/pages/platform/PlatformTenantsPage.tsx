import { useDeferredValue, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/format';
import type { Paginated, PlatformTenant } from '../../types';
import { STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

const statuses = [
  { value: 'trial', label: 'Trial' },
  { value: 'pending_payment', label: 'Menunggu pembayaran' },
  { value: 'active', label: 'Aktif' },
  { value: 'past_due', label: 'Melewati jatuh tempo' },
  { value: 'suspended', label: 'Ditangguhkan' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

const emptyStatusForm = { status: 'active', trial_ends_at: '', reason: '' };

export function PlatformTenantsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [statusTarget, setStatusTarget] = useState<PlatformTenant | null>(null);
  const [statusForm, setStatusForm] = useState(emptyStatusForm);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [error, setError] = useState('');

  const { data, isLoading, isError, error: queryError, refetch } = useQuery<Paginated<PlatformTenant>>({
    queryKey: ['platform-tenants', page, deferredSearch, statusFilter],
    queryFn: async () => {
      const response = await api.get<Paginated<PlatformTenant>>('/platform/tenants', {
        params: { page, q: deferredSearch || undefined, status: statusFilter || undefined, per_page: 15 },
      });

      return response.data;
    },
  });

  const detailQuery = useQuery<{
    tenant: PlatformTenant;
    entitlement: { source: string | null; plan: { name: string; code: string } | null; features: Record<string, string> };
    orders: { id: string; order_number: string; total: number; status: string; status_label: string; ordered_at: string }[];
  }>({
    queryKey: ['platform-tenant', detailId],
    queryFn: async () => {
      const response = await api.get(`/platform/tenants/${detailId}`);

      return response.data;
    },
    enabled: Boolean(detailId),
  });

  const diagnosticQuery = useQuery<{
    privacy_note: string;
    usage: Record<string, number>;
    staff: { name: string | null; email: string | null; role: string | null; status: string | null }[];
    recent_audit: { action: string; user: string | null; created_at: string }[];
  }>({
    queryKey: ['platform-tenant-diagnostics', detailId],
    queryFn: async () => (await api.get(`/platform/tenants/${detailId}/diagnostics`)).data,
    enabled: Boolean(detailId && showDiagnostics),
  });

  const workspaceQuery = useQuery<{
    privacy_note: string;
    residents_total: number;
    residents: { id: string; full_name: string; nik_masked: string; relationship: string; status: string; household?: { kk_masked: string; region: string } | null }[];
  }>({
    queryKey: ['platform-tenant-workspace', detailId],
    queryFn: async () => (await api.get(`/platform/tenants/${detailId}/support-workspace`)).data,
    enabled: Boolean(detailId && showWorkspace),
  });

  const statusMutation = useMutation({
    mutationFn: async () => {
      if (!statusTarget) {
        throw new Error('Tenant tidak ditemukan');
      }

      const response = await api.put<{ message: string }>(`/platform/tenants/${statusTarget.id}/status`, {
        status: statusForm.status,
        trial_ends_at: statusForm.trial_ends_at || null,
        reason: statusForm.reason || null,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setStatusTarget(null);
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['platform-tenants'] });
      void queryClient.invalidateQueries({ queryKey: ['platform-dashboard'] });
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Tenant / RT"
        description="Kelola status ruang kerja RT. Penangguhan tidak menghapus data tenant; operasi tulis dibatasi sesuai kebijakan."
      />

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-sm">
            <Input
              icon="search"
              placeholder="Cari nama RT, slug, desa, atau kota…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            options={statuses}
            placeholder="Semua status"
            containerClassName="w-full sm:w-52"
          />
          <span className="ml-auto text-label-sm text-on-surface-variant">{data?.total ?? 0} tenant</span>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(queryError)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <p className="px-gutter-lg py-10 text-center text-body-sm text-on-surface-variant">Tidak ada tenant pada filter ini.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Tenant</th>
                    <th>Pemilik</th>
                    <th className="hidden md:table-cell">Data</th>
                    <th>Status</th>
                    <th className="hidden sm:table-cell">Dibuat</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((tenant) => (
                    <tr key={tenant.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{tenant.name}</span>
                          <span className="text-body-sm text-on-surface-variant">
                            {tenant.village}, {tenant.city} · {tenant.slug}
                          </span>
                        </div>
                      </td>
                      <td className="text-on-surface-variant">{tenant.owner?.name ?? '—'}</td>
                      <td className="hidden text-body-sm text-on-surface-variant md:table-cell">
                        {tenant.households_count ?? 0} KK · {tenant.residents_count ?? 0} warga · {tenant.users_count ?? 0} pengguna
                      </td>
                      <td>
                        <Badge tone={STATUS_TONES[tenant.status] ?? 'neutral'}>{tenant.status_label}</Badge>
                      </td>
                      <td className="hidden text-on-surface-variant sm:table-cell">{formatDate(tenant.created_at)}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <IconButton icon="visibility" label="Lihat detail" onClick={() => { setShowDiagnostics(false); setDetailId(tenant.id); }} />
                          <IconButton icon="monitor_heart" label="Diagnostik support" onClick={() => { setShowDiagnostics(true); setDetailId(tenant.id); }} />
                          <IconButton
                            icon="toggle_on"
                            label="Ubah status"
                            onClick={() => {
                              setStatusTarget(tenant);
                              setStatusForm({ status: tenant.status, trial_ends_at: '', reason: '' });
                              setError('');
                            }}
                          />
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
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title="Ubah status tenant"
        description={statusTarget?.name}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusTarget(null)}>
              Batal
            </Button>
            <Button loading={statusMutation.isPending} icon="save" onClick={() => statusMutation.mutate()}>
              Simpan status
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {error ? (
            <InlineAlert tone="danger" icon="error">
              {error}
            </InlineAlert>
          ) : null}
          <Select
            label="Status"
            value={statusForm.status}
            onChange={(event) => setStatusForm((current) => ({ ...current, status: event.target.value }))}
          >
            {statuses.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </Select>
          {statusForm.status === 'trial' ? (
            <DateInput
              label="Trial berakhir"
              value={statusForm.trial_ends_at}
              onChange={(value) => setStatusForm((current) => ({ ...current, trial_ends_at: value }))}
            />
          ) : null}
          <Textarea
            label="Alasan perubahan (teraudit)"
            rows={2}
            value={statusForm.reason}
            onChange={(event) => setStatusForm((current) => ({ ...current, reason: event.target.value }))}
          />
          <InlineAlert tone="warning" icon="info">
            Menangguhkan tenant membatasi operasi tulis. Data warga tidak dihapus. Pastikan kebijakan ekspor dan akses
            pemilik sesuai kontrak.
          </InlineAlert>
        </div>
      </Modal>

      <Modal
        open={Boolean(detailId)}
        onClose={() => {
          setDetailId(null);
          setShowDiagnostics(false);
        }}
        title={showDiagnostics ? 'Diagnostik support' : 'Detail tenant'}
        description={detailQuery.data?.tenant.name}
        size="lg"
        footer={
          <Button
            variant="secondary"
            onClick={() => {
              setDetailId(null);
              setShowDiagnostics(false);
            }}
          >
            Tutup
          </Button>
        }
      >
        {detailQuery.isLoading ? (
          <LoadingState />
        ) : detailQuery.isError || !detailQuery.data ? (
          <ErrorState message={apiErrorMessage(detailQuery.error)} />
        ) : showDiagnostics ? (
          <div className="flex flex-col gap-gutter-md">
                {diagnosticQuery.isLoading ? (
                  <LoadingState />
                ) : diagnosticQuery.isError || !diagnosticQuery.data ? (
                  <ErrorState message={apiErrorMessage(diagnosticQuery.error)} />
                ) : (
                  <>
                    <InlineAlert tone="neutral" icon="shield">
                      {diagnosticQuery.data.privacy_note}
                    </InlineAlert>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {Object.entries(diagnosticQuery.data.usage).map(([key, value]) => (
                        <div key={key} className="rounded border border-outline-variant px-3 py-2 text-body-sm">
                          <span className="text-on-surface-variant">{key.replaceAll('_', ' ')}: </span>
                          <span className="font-medium text-on-surface">{value}</span>
                        </div>
                      ))}
                    </div>
                    <div>
                      <h3 className="mb-2 text-title-md text-on-surface">Staf RT</h3>
                      {diagnosticQuery.data.staff.map((staff) => (
                        <p key={`${staff.email}-${staff.role}`} className="text-body-sm text-on-surface-variant">
                          {staff.name} ({staff.role}, {staff.status}) · {staff.email}
                        </p>
                      ))}
                    </div>
                    <div>
                      <h3 className="mb-2 text-title-md text-on-surface">Audit terbaru</h3>
                      {diagnosticQuery.data.recent_audit.map((log, index) => (
                        <p key={`${log.action}-${index}`} className="text-body-sm text-on-surface-variant">
                          {log.action} · {log.user ?? 'Sistem'} · {formatDate(log.created_at)}
                        </p>
                      ))}
                    </div>
                    <div className="flex flex-col gap-2">
                      <Button size="sm" variant="secondary" icon="visibility" onClick={() => setShowWorkspace((value) => !value)}>
                        {showWorkspace ? 'Tutup ringkasan workspace' : 'Muat ringkasan workspace read-only'}
                      </Button>
                      {showWorkspace && workspaceQuery.data ? (
                        <div className="rounded border border-outline-variant p-3">
                          <p className="mb-2 text-body-sm text-on-surface-variant">{workspaceQuery.data.privacy_note}</p>
                          <p className="mb-2 text-label-sm text-on-surface-variant">{workspaceQuery.data.residents_total} warga total (menampilkan maks. 100)</p>
                          <div className="flex max-h-64 flex-col divide-y divide-outline-variant overflow-auto">
                            {workspaceQuery.data.residents.map((resident) => (
                              <div key={resident.id} className="flex flex-col py-1.5 text-body-sm">
                                <span className="text-on-surface">{resident.full_name} · {resident.nik_masked} · {resident.relationship}</span>
                                <span className="text-on-surface-variant">{resident.household?.region ?? '-'} · KK {resident.household?.kk_masked ?? '-'}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </>
                )}
              </div>
            ) : (
            <div className="flex flex-col gap-gutter-lg">
            <div className="grid gap-gutter-md sm:grid-cols-2">
              {[
                ['Alamat', `${detailQuery.data.tenant.village}, ${detailQuery.data.tenant.district}, ${detailQuery.data.tenant.city}`],
                ['Pemilik', detailQuery.data.tenant.owner?.name ?? '—'],
                ['Email pemilik', detailQuery.data.tenant.owner?.email ?? '—'],
                ['Status', detailQuery.data.tenant.status_label],
                ['Paket aktif', detailQuery.data.entitlement.plan?.name ?? '—'],
                ['Sumber hak', detailQuery.data.entitlement.source ?? '—'],
                ['KK', String(detailQuery.data.tenant.households_count ?? 0)],
                ['Warga', String(detailQuery.data.tenant.residents_count ?? 0)],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <span className="text-label-sm text-on-surface-variant">{label}</span>
                  <span className="text-body-md text-on-surface">{value}</span>
                </div>
              ))}
            </div>

            <div>
              <h3 className="mb-2 text-title-md text-on-surface">Hak fitur</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(detailQuery.data.entitlement.features).map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between rounded border border-outline-variant px-3 py-2 text-body-sm">
                    <span className="text-on-surface-variant">{key.replaceAll('_', ' ')}</span>
                    <span className="font-medium text-on-surface">{value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-title-md text-on-surface">Order terbaru</h3>
              <div className="overflow-hidden rounded border border-outline-variant">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Total</th>
                      <th>Tanggal</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailQuery.data.orders.map((order) => (
                      <tr key={order.id}>
                        <td className="font-mono text-mono-md">{order.order_number}</td>
                        <td className="tabular-nums">{formatCurrency(order.total)}</td>
                        <td className="text-on-surface-variant">{formatDate(order.ordered_at)}</td>
                        <td>
                          <Badge tone={STATUS_TONES[order.status] ?? 'neutral'}>{order.status_label}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      }
      </Modal>
    </>
  );
}
