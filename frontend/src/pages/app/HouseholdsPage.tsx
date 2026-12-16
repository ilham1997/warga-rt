import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, inputDate } from '../../lib/format';
import type { Household, Paginated, Quota, Resident } from '../../types';
import { HOUSEHOLD_STATUSES, STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { CoordinateFields } from '../../components/ui/CoordinateFields';
import { RegionFields } from '../../components/ui/RegionFields';
import { Modal, ConfirmDialog } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface HouseholdsResponse extends Paginated<Household> {
  stats: { total: number; active: number; needs_verification: number; residents: number };
  quotas: Record<string, Quota>;
}

const emptyForm = {
  kk_number: '',
  address: '',
  latitude: '',
  longitude: '',
  rt_number: '',
  rw_number: '',
  province_code: '',
  regency_code: '',
  district_code: '',
  village_code: '',
  postal_code: '',
  kk_issued_at: '',
  status: 'active',
  notes: '',
};

type HouseholdForm = typeof emptyForm;

export function HouseholdsPage() {
  const { session, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Household | null>(null);
  const [form, setForm] = useState<HouseholdForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Household | null>(null);

  const canManage = hasPermission('households.manage');
  const canViewSensitive = hasPermission('sensitive.view');
  const canManageCoordinates = hasPermission('coordinates.manage');
  const tenant = session?.tenant;

  const queryKey = ['households', page, deferredSearch, status];
  const { data, isLoading, isError, error, refetch } = useQuery<HouseholdsResponse>({
    queryKey,
    queryFn: async () => {
      const response = await api.get<HouseholdsResponse>('/households', {
        params: { page, q: deferredSearch || undefined, status: status || undefined, per_page: 12 },
      });

      return response.data;
    },
  });

  const detailQuery = useQuery<Household>({
    queryKey: ['household', detailId],
    queryFn: async () => {
      const response = await api.get<{ household: Household }>(`/households/${detailId}`);

      return response.data.household;
    },
    enabled: Boolean(detailId),
  });

  useEffect(() => {
    if (searchParams.get('action') === 'create' && canManage) {
      openCreate();
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, canManage]);

  const quotaLabel = useMemo(() => {
    const quota = data?.quotas?.households;

    if (!quota || quota.limit === null) {
      return null;
    }

    return `${quota.used} dari ${quota.limit} KK terpakai`;
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async (payload: HouseholdForm) => {
      if (editing) {
        const response = await api.put<{ household: Household; message: string }>(`/households/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ household: Household; message: string }>('/households', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['households'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (detailId) {
        void queryClient.invalidateQueries({ queryKey: ['household', detailId] });
      }
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (household: Household) => {
      const response = await api.delete<{ message: string }>(`/households/${household.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['households'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  function openCreate() {
    setEditing(null);
    setFormError('');
    setForm({
      ...emptyForm,
      rt_number: tenant?.rt_number ?? '',
      rw_number: tenant?.rw_number ?? '',
      province_code: tenant?.province_code ?? '',
      regency_code: tenant?.regency_code ?? '',
      district_code: tenant?.district_code ?? '',
      village_code: tenant?.village_code ?? '',
    });
    setFormOpen(true);
  }

  function openEdit(household: Household) {
    setEditing(household);
    setFormError('');
    setForm({
      kk_number: canViewSensitive ? (household.kk_number_full ?? '') : '',
      address: household.address,
      latitude: household.latitude !== null ? String(household.latitude) : '',
      longitude: household.longitude !== null ? String(household.longitude) : '',
      rt_number: household.rt_number,
      rw_number: household.rw_number,
      province_code: household.province_code ?? '',
      regency_code: household.regency_code ?? '',
      district_code: household.district_code ?? '',
      village_code: household.village_code ?? '',
      postal_code: household.postal_code ?? '',
      kk_issued_at: inputDate(household.kk_issued_at),
      status: household.status,
      notes: household.notes ?? '',
    });
    setFormOpen(true);
  }

  function updateStatus(nextStatus: string) {
    setStatus(nextStatus);
    setPage(1);
    const next = new URLSearchParams(searchParams);

    if (nextStatus) {
      next.set('status', nextStatus);
    } else {
      next.delete('status');
    }

    setSearchParams(next, { replace: true });
  }

  const setField = (field: keyof HouseholdForm) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    saveMutation.mutate({
      ...form,
      postal_code: form.postal_code,
      kk_issued_at: form.kk_issued_at || '',
      notes: form.notes,
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Data kependudukan"
        title="Kartu Keluarga"
        description="Satu KK adalah satu entitas keluarga. Tambahkan anggota keluarga sebagai data warga terpisah, lalu tandai kepala keluarga."
        actions={
          canManage ? (
            <>
              <Link to="/app/imports">
                <Button variant="secondary" icon="upload_file">
                  Impor
                </Button>
              </Link>
              <Button icon="add" onClick={openCreate}>
                Tambah KK
              </Button>
            </>
          ) : null
        }
      />

      <section className="grid gap-gutter-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Total KK', data?.stats.total ?? 0, 'family_restroom', 'text-primary'],
          ['KK aktif', data?.stats.active ?? 0, 'check_circle', 'text-success'],
          ['Perlu verifikasi', data?.stats.needs_verification ?? 0, 'rule', 'text-warning'],
          ['Warga aktif', data?.stats.residents ?? 0, 'groups', 'text-secondary'],
        ].map(([label, value, icon, color]) => (
          <div key={String(label)} className="surface-card flex items-center justify-between gap-3 px-gutter-md py-3">
            <div className="flex flex-col">
              <span className="text-label-sm text-on-surface-variant">{label}</span>
              <span className="font-body text-title-lg tabular-nums text-on-surface">{value}</span>
            </div>
            <Icon name={String(icon)} className={`text-[1.35rem] ${color}`} />
          </div>
        ))}
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-gutter-sm sm:flex-row sm:items-center">
            <div className="w-full sm:max-w-sm">
              <Input
                icon="search"
                placeholder="Cari nomor KK, alamat, atau nama warga…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                aria-label="Cari KK"
              />
            </div>
            <Select
              value={status}
              onChange={(event) => updateStatus(event.target.value)}
              options={HOUSEHOLD_STATUSES.map((item) => ({ value: item.value, label: item.label }))}
              placeholder="Semua status"
              containerClassName="w-full sm:w-52"
              aria-label="Filter status KK"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-label-sm text-on-surface-variant">
            {quotaLabel ? <span className="rounded bg-surface-container-low px-2 py-1">{quotaLabel}</span> : null}
            <span>{data?.total ?? 0} KK</span>
          </div>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="family_restroom"
            title="Belum ada data KK"
            description="Mulai dengan menambahkan Kartu Keluarga pertama, atau impor data yang sudah ada melalui CSV."
            action={
              canManage ? (
                <Button icon="add" onClick={openCreate}>
                  Tambah KK pertama
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Nomor KK</th>
                    <th>Kepala keluarga</th>
                    <th className="hidden md:table-cell">Alamat</th>
                    <th className="hidden md:table-cell text-center">Anggota</th>
                    <th className="hidden sm:table-cell">Status</th>
                    <th className="hidden text-right sm:table-cell">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((household) => (
                    <tr
                      key={household.id}
                      className="cursor-pointer transition-colors hover:bg-surface-container-low/60"
                      onClick={() => setDetailId(household.id)}
                    >
                      <td>
                        <span className="font-mono text-mono-md tabular-nums text-on-surface">{household.kk_number}</span>
                      </td>
                      <td>
                        <span className="font-medium text-on-surface">{household.head_name ?? 'Belum ditentukan'}</span>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
                          <Badge tone={STATUS_TONES[household.status] ?? 'neutral'}>{household.status_label}</Badge>
                          <span className="text-body-sm text-on-surface-variant">{household.members_count ?? 0} anggota</span>
                        </div>
                      </td>
                      <td className="hidden max-w-[240px] md:table-cell">
                        <div className="flex flex-col">
                          <span className="truncate text-on-surface-variant">{household.address}</span>
                          <span className="text-body-sm text-outline">
                            RT {household.rt_number} / RW {household.rw_number}
                          </span>
                        </div>
                      </td>
                      <td className="hidden text-center tabular-nums text-on-surface-variant md:table-cell">{household.members_count ?? 0} orang</td>
                      <td className="hidden sm:table-cell">
                        <Badge tone={STATUS_TONES[household.status] ?? 'neutral'}>{household.status_label}</Badge>
                      </td>
                      <td className="hidden sm:table-cell">
                        <div className="flex items-center justify-end gap-1">
                          <IconButton icon="visibility" label="Lihat detail" onClick={() => setDetailId(household.id)} />
                          {canManage ? (
                            <>
                              <IconButton
                                icon="edit"
                                label="Ubah KK"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openEdit(household);
                                }}
                              />
                              <IconButton
                                icon="block"
                                label="Nonaktifkan KK"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setDeactivateTarget(household);
                                }}
                              />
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
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Ubah Kartu Keluarga' : 'Tambah Kartu Keluarga'}
        description="Nomor KK disimpan terenkripsi dan hanya dapat dilihat pemilik RT. Nomor harus unik di dalam RT ini."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="household-form" loading={saveMutation.isPending} icon="save">
              Simpan KK
            </Button>
          </>
        }
      >
        <form id="household-form" onSubmit={submit} className="flex flex-col gap-gutter-md">
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}

          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Input
              label="Nomor KK"
              value={form.kk_number}
              onChange={(event) => setForm((current) => ({ ...current, kk_number: event.target.value.replace(/\D/g, '').slice(0, 16) }))}
              inputMode="numeric"
              maxLength={16}
              placeholder={editing && !canViewSensitive ? 'Tersembunyi sesuai izin akun' : '16 digit angka'}
              hint={
                editing && !canViewSensitive
                  ? 'Nomor KK lama dipertahankan. Hanya pemilik RT yang dapat melihat atau mengubahnya.'
                  : 'Nomor KK bukan angka aritmetika. Nol di depan tetap disimpan.'
              }
              required={canViewSensitive || !editing}
              disabled={Boolean(editing) && !canViewSensitive}
              containerClassName="sm:col-span-2 sm:max-w-sm"
            />
            <Select label="Status data" value={form.status} onChange={setField('status')} required>
              {HOUSEHOLD_STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
            <DateInput
              label="Tanggal penerbitan KK"
              value={form.kk_issued_at}
              onChange={(value) => setForm((current) => ({ ...current, kk_issued_at: value }))}
            />
          </div>

          <Textarea label="Alamat sesuai KK" value={form.address} onChange={setField('address')} required rows={2} />

          <CoordinateFields
            latitude={form.latitude}
            longitude={form.longitude}
            disabled={!canManageCoordinates}
            onChange={(latitude, longitude) => setForm((current) => ({ ...current, latitude, longitude }))}
          />

          <div className="grid gap-gutter-md sm:grid-cols-3">
            <Input label="RT" value={form.rt_number} onChange={setField('rt_number')} required />
            <Input label="RW" value={form.rw_number} onChange={setField('rw_number')} required />
            <Input label="Kode pos" value={form.postal_code} onChange={setField('postal_code')} />
          </div>

          <RegionFields
            value={{
              province_code: form.province_code,
              regency_code: form.regency_code,
              district_code: form.district_code,
              village_code: form.village_code,
            }}
            onChange={(region) => setForm((current) => ({ ...current, ...region }))}
            heading="Wilayah administrasi KK"
            description="Pilih wilayah sesuai kode Kemendagri. Kode dan nama wilayah disimpan pada data KK ini."
          />

          <Textarea label="Catatan internal RT (opsional)" value={form.notes} onChange={setField('notes')} rows={2} />
        </form>
      </Modal>

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Detail Kartu Keluarga"
        description={detailQuery.data?.address}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetailId(null)}>
              Tutup
            </Button>
            {canManage && detailQuery.data ? (
              <>
                <Link to={`/app/residents?household_id=${detailQuery.data.id}&action=create`}>
                  <Button variant="secondary" icon="person_add">
                    Tambah anggota
                  </Button>
                </Link>
                <Button icon="edit" onClick={() => openEdit(detailQuery.data)}>
                  Ubah KK
                </Button>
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
            <div className="grid gap-gutter-md sm:grid-cols-2">
              {[
                ['Nomor KK', detailQuery.data.kk_number_full ?? detailQuery.data.kk_number, true],
                ['Kepala keluarga', detailQuery.data.head_name ?? 'Belum ditentukan'],
                ['Alamat', detailQuery.data.address],
                ['RT / RW', `RT ${detailQuery.data.rt_number} / RW ${detailQuery.data.rw_number}`],
                ['Desa / kecamatan', `${detailQuery.data.village}, ${detailQuery.data.district}`],
                ['Kabupaten / provinsi', `${detailQuery.data.city}, ${detailQuery.data.province}`],
                ['Kode pos', detailQuery.data.postal_code ?? '—'],
                ['Tanggal KK', formatDate(detailQuery.data.kk_issued_at)],
              ].map(([label, value, mono]) => (
                <div key={String(label)} className="flex flex-col gap-0.5">
                  <span className="text-label-sm text-on-surface-variant">{label}</span>
                  <span className={`text-body-md text-on-surface ${mono ? 'font-mono tabular-nums' : ''}`}>{value}</span>
                </div>
              ))}
              <div className="flex flex-col gap-1">
                <span className="text-label-sm text-on-surface-variant">Status</span>
                <Badge tone={STATUS_TONES[detailQuery.data.status] ?? 'neutral'}>{detailQuery.data.status_label}</Badge>
              </div>
            </div>

            {detailQuery.data.notes ? (
              <InlineAlert tone="neutral" icon="notes">
                {detailQuery.data.notes}
              </InlineAlert>
            ) : null}

            <div className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-title-md text-on-surface">Anggota keluarga</h3>
                <span className="text-label-sm text-on-surface-variant">
                  {detailQuery.data.residents?.length ?? 0} orang
                </span>
              </div>
              <div className="overflow-hidden rounded border border-outline-variant">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Nama</th>
                      <th>NIK</th>
                      <th className="hidden md:table-cell">No. HP</th>
                      <th>Hubungan</th>
                      <th className="hidden sm:table-cell">L/P</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detailQuery.data.residents ?? []).map((resident: Resident) => (
                      <tr key={resident.id}>
                        <td>
                          <div className="flex flex-col">
                            <span className="font-medium text-on-surface">{resident.full_name}</span>
                            {resident.is_head_of_family ? (
                              <span className="text-body-sm text-secondary">Kepala keluarga</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="font-mono text-mono-md text-on-surface-variant">{resident.nik}</td>
                        <td className="hidden font-mono text-mono-md tabular-nums text-on-surface-variant md:table-cell">
                          {resident.phone || '—'}
                        </td>
                        <td className="text-on-surface-variant">{resident.relationship.replaceAll('_', ' ')}</td>
                        <td className="hidden text-on-surface-variant sm:table-cell">{resident.gender}</td>
                        <td>
                          <Badge tone={STATUS_TONES[resident.status] ?? 'neutral'}>{resident.status_label}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(detailQuery.data.residents ?? []).length === 0 ? (
                  <p className="px-gutter-md py-6 text-center text-body-sm text-on-surface-variant">
                    Belum ada anggota keluarga. Tambahkan warga untuk melengkapi KK.
                  </p>
                ) : null}
              </div>
              <Link to={`/app/residents?household_id=${detailQuery.data.id}`} className="text-label-sm text-primary hover:underline">
                Lihat data warga KK ini →
              </Link>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Nonaktifkan KK?"
        description={`KK ${deactivateTarget?.kk_number ?? ''} akan ditandai tidak aktif. Data anggota dan riwayat tetap tersimpan, tidak dihapus permanen.`}
        confirmLabel="Nonaktifkan"
        loading={deactivateMutation.isPending}
        onCancel={() => setDeactivateTarget(null)}
        onConfirm={() => {
          if (deactivateTarget) {
            deactivateMutation.mutate(deactivateTarget);
          }
        }}
      />
    </>
  );
}
