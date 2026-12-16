import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { calculateAge, formatAgeShort, formatDate, inputDate } from '../../lib/format';
import type { Paginated, Quota, Resident } from '../../types';
import {
  DOMICILE_STATUSES,
  EDUCATIONS,
  GENDERS,
  HOUSING_STATUSES,
  LIFE_STATUSES,
  MARITAL_STATUSES,
  RELATIONSHIPS,
  RELATIONSHIP_LABELS,
  RELIGIONS,
  RESIDENT_STATUSES,
  STATUS_TONES,
} from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox, Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface ResidentsResponse extends Paginated<Resident> {
  stats: { total: number; active: number; male: number; female: number; needs_verification: number };
  quotas: Record<string, Quota>;
}

interface HouseholdOption {
  id: string;
  kk_number: string;
  head_name: string | null;
  address: string;
}

const emptyForm = {
  household_id: '',
  nik: '',
  full_name: '',
  gender: 'L',
  birth_place: '',
  birth_date: '',
  relationship: 'kepala_keluarga',
  is_head_of_family: false,
  marital_status: 'belum_kawin',
  religion: 'Islam',
  citizenship: 'WNI',
  education: '',
  occupation: '',
  father_name: '',
  mother_name: '',
  life_status: 'alive',
  domicile_status: 'tetap',
  housing_status: 'milik',
  phone: '',
  moved_in_at: '',
  status: 'active',
  notes: '',
};

type ResidentForm = typeof emptyForm;

export function ResidentsPage() {
  const { session, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const householdFilter = searchParams.get('household_id') ?? '';
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState(searchParams.get('status') ?? '');
  const [gender, setGender] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Resident | null>(null);
  const [form, setForm] = useState<ResidentForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Resident | null>(null);
  const [statusTarget, setStatusTarget] = useState<Resident | null>(null);
  const [statusForm, setStatusForm] = useState({ status: 'moved', effective_date: '', reason: '' });
  const [accountTarget, setAccountTarget] = useState<Resident | null>(null);
  const [accountForm, setAccountForm] = useState({ email: '' });
  const [accountResult, setAccountResult] = useState<{ email: string; invitation_url: string; expires_at: string | null } | null>(null);
  const [accountError, setAccountError] = useState('');

  const canManage = hasPermission('residents.manage');
  const canChangeStatus = hasPermission('status_histories.manage');
  const canViewSensitive = hasPermission('sensitive.view');
  const canCreatePortalAccount =
    hasPermission('users.manage') &&
    (['pro', 'lifetime-basic', 'lifetime-pro'].includes(session?.entitlement?.plan?.code ?? '') ||
      session?.entitlement?.features?.resident_portal === 'true');
  const listKey = ['residents', page, deferredSearch, status, gender, householdFilter];
  const { data, isLoading, isError, error, refetch } = useQuery<ResidentsResponse>({
    queryKey: listKey,
    queryFn: async () => {
      const response = await api.get<ResidentsResponse>('/residents', {
        params: {
          page,
          q: deferredSearch || undefined,
          status: status || undefined,
          gender: gender || undefined,
          household_id: householdFilter || undefined,
          per_page: 12,
        },
      });

      return response.data;
    },
  });

  const householdOptionsQuery = useQuery<HouseholdOption[]>({
    queryKey: ['household-options'],
    queryFn: async () => {
      const response = await api.get<{ data: HouseholdOption[] }>('/households/options');

      return response.data.data;
    },
    staleTime: 60_000,
  });

  const detailQuery = useQuery<Resident>({
    queryKey: ['resident', detailId],
    queryFn: async () => {
      const response = await api.get<{ resident: Resident }>(`/residents/${detailId}`);

      return response.data.resident;
    },
    enabled: Boolean(detailId),
  });

  const detailAge = detailQuery.data ? calculateAge(detailQuery.data.birth_date) : null;

  const openCreate = (householdId = '') => {
    setEditing(null);
    setFormError('');
    setForm({
      ...emptyForm,
      household_id: householdId || householdFilter,
      relationship: 'kepala_keluarga',
      is_head_of_family: !householdId && !householdFilter,
    });
    setFormOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (searchParams.get('action') === 'create' && canManage) {
      openCreate(searchParams.get('household_id') ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, canManage]);

  const quotaLabel = useMemo(() => {
    const quota = data?.quotas?.residents;

    return quota && quota.limit !== null ? `${quota.used} dari ${quota.limit} warga terpakai` : null;
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async (payload: ResidentForm) => {
      if (editing) {
        const response = await api.put<{ resident: Resident; message: string; warnings?: string[] }>(`/residents/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ resident: Resident; message: string; warnings?: string[] }>('/residents', payload);

      return response.data;
    },
    onSuccess: (result) => {
      if (result.warnings && result.warnings.length > 0) {
        toast.showToast(`${result.message} ${result.warnings.join(' ')}`, 'warning');
      } else {
        toast.showToast(result.message);
      }
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
      void queryClient.invalidateQueries({ queryKey: ['households'] });
      void queryClient.invalidateQueries({ queryKey: ['household'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (resident: Resident) => {
      const response = await api.delete<{ message: string }>(`/residents/${resident.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const statusMutation = useMutation({
    mutationFn: async (payload: { id: string; status: string; effective_date: string; reason: string }) => {
      const response = await api.post<{ resident: Resident; message: string }>(`/residents/${payload.id}/status`, payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setStatusTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
      void queryClient.invalidateQueries({ queryKey: ['resident', result.resident.id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const accountMutation = useMutation({
    mutationFn: async (resident: Resident) => {
      const response = await api.post<{
        message: string;
        invitation_url: string;
        expires_at: string | null;
        membership: { email: string };
      }>(`/residents/${resident.id}/account`, {
        email: accountForm.email,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setAccountResult({
        email: result.membership.email,
        invitation_url: result.invitation_url,
        expires_at: result.expires_at ?? null,
      });
      setAccountForm({ email: '' });
      setAccountError('');
      void queryClient.invalidateQueries({ queryKey: ['tenant-users'] });
    },
    onError: (exception) => setAccountError(apiErrorMessage(exception)),
  });

  function openAccount(resident: Resident) {
    setAccountTarget(resident);
    setAccountForm({ email: '' });
    setAccountResult(null);
    setAccountError('');
  }

  function openEdit(resident: Resident) {
    setEditing(resident);
    setFormError('');
    setForm({
      household_id: resident.household_id,
      nik: canViewSensitive ? (resident.nik_full ?? '') : '',
      full_name: resident.full_name,
      gender: resident.gender,
      birth_place: resident.birth_place ?? '',
      birth_date: inputDate(resident.birth_date),
      relationship: resident.relationship,
      is_head_of_family: resident.is_head_of_family,
      marital_status: resident.marital_status ?? '',
      religion: resident.religion ?? '',
      citizenship: resident.citizenship ?? 'WNI',
      education: resident.education ?? '',
      occupation: resident.occupation ?? '',
      father_name: resident.father_name ?? '',
      mother_name: resident.mother_name ?? '',
      life_status: resident.life_status,
      domicile_status: resident.domicile_status,
      housing_status: resident.housing_status ?? '',
      phone: resident.phone ?? '',
      moved_in_at: inputDate(resident.moved_in_at),
      status: resident.status,
      notes: resident.notes ?? '',
    });
    setFormOpen(true);
  }

  function openStatus(resident: Resident) {
    setStatusTarget(resident);
    setStatusForm({
      status: resident.status === 'deceased' ? 'deceased' : 'moved',
      effective_date: new Date().toISOString().slice(0, 10),
      reason: '',
    });
  }

  const setField =
    (field: keyof ResidentForm) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      setForm((current) => ({ ...current, [field]: event.target.value }));
    };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    saveMutation.mutate(form);
  };

  const activeHousehold = householdOptionsQuery.data?.find((option) => option.id === householdFilter);

  return (
    <>
      <PageHeader
        eyebrow="Data kependudukan"
        title="Data Warga"
        description="NIK disimpan terenkripsi dan hanya dapat dilihat pemilik RT. NIK 16 digit dan tidak dijadikan primary key."
        actions={
          canManage ? (
            <>
              <Link to="/app/imports">
                <Button variant="secondary" icon="upload_file">
                  Impor CSV
                </Button>
              </Link>
              <Button icon="person_add" onClick={() => openCreate()}>
                Tambah warga
              </Button>
            </>
          ) : null
        }
      />

      <section className="grid gap-gutter-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Total warga', data?.stats.total ?? 0, 'groups', 'text-primary'],
          ['Warga aktif', data?.stats.active ?? 0, 'check_circle', 'text-success'],
          ['Laki-laki / perempuan', `${data?.stats.male ?? 0} / ${data?.stats.female ?? 0}`, 'wc', 'text-secondary'],
          ['Perlu verifikasi', data?.stats.needs_verification ?? 0, 'rule', 'text-warning'],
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

      {householdFilter ? (
        <InlineAlert tone="primary" icon="family_restroom">
          <span className="flex flex-wrap items-center gap-2">
            Menampilkan warga untuk KK {activeHousehold?.kk_number ?? householdFilter}
            {activeHousehold?.head_name ? ` · ${activeHousehold.head_name}` : ''}.
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete('household_id');
                setSearchParams(next, { replace: true });
              }}
            >
              Hapus filter
            </button>
          </span>
        </InlineAlert>
      ) : null}

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-1 flex-col gap-gutter-sm lg:flex-row">
            <div className="w-full lg:max-w-sm">
              <Input
                icon="search"
                placeholder="Cari nama, NIK, atau telepon…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                aria-label="Cari warga"
              />
            </div>
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              options={RESIDENT_STATUSES.map((item) => ({ value: item.value, label: item.label }))}
              placeholder="Semua status"
              containerClassName="w-full lg:w-44"
              aria-label="Filter status warga"
            />
            <Select
              value={gender}
              onChange={(event) => {
                setGender(event.target.value);
                setPage(1);
              }}
              options={GENDERS.map((item) => ({ value: item.value, label: item.label }))}
              placeholder="Semua jenis kelamin"
              containerClassName="w-full lg:w-48"
              aria-label="Filter jenis kelamin"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-label-sm text-on-surface-variant">
            {quotaLabel ? <span className="rounded bg-surface-container-low px-2 py-1">{quotaLabel}</span> : null}
            <span>{data?.total ?? 0} warga</span>
          </div>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="groups"
            title="Belum ada data warga"
            description="Tambahkan warga satu per satu atau impor dari CSV. Pastikan NIK belum terdaftar di RT ini."
            action={
              canManage ? (
                <Button icon="person_add" onClick={() => openCreate()}>
                  Tambah warga pertama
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
                    <th>Nama</th>
                    <th className="hidden sm:table-cell">NIK</th>
                    <th className="hidden md:table-cell">No. HP</th>
                    <th className="hidden md:table-cell">KK / Alamat</th>
                    <th className="hidden sm:table-cell">Hubungan</th>
                    <th>Status</th>
                    <th className="hidden text-right sm:table-cell">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((resident) => (
                    <tr
                      key={resident.id}
                      className="cursor-pointer transition-colors hover:bg-surface-container-low/60"
                      onClick={() => setDetailId(resident.id)}
                    >
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{resident.full_name}</span>
                          <span className="text-body-sm text-on-surface-variant">
                            {resident.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                            {resident.birth_date
                              ? ` · ${formatAgeShort(resident.birth_date)} · ${formatDate(resident.birth_date)}`
                              : ''}
                          </span>
                        </div>
                      </td>
                      <td className="hidden sm:table-cell">
                        <span className="font-mono text-mono-md tabular-nums text-on-surface-variant">{resident.nik}</span>
                      </td>
                      <td className="hidden md:table-cell">
                        <span className="font-mono text-mono-md tabular-nums text-on-surface-variant">{resident.phone || '—'}</span>
                      </td>
                      <td className="hidden max-w-[260px] md:table-cell">
                        <div className="flex flex-col">
                          <span className="truncate text-on-surface-variant">{resident.household?.head_name ?? '—'}</span>
                          <span className="text-body-sm text-outline">{resident.household?.address ?? '—'}</span>
                        </div>
                      </td>
                      <td className="hidden sm:table-cell text-on-surface-variant">{RELATIONSHIP_LABELS[resident.relationship] ?? resident.relationship}</td>
                      <td>
                        <Badge tone={STATUS_TONES[resident.status] ?? 'neutral'}>{resident.status_label}</Badge>
                      </td>
                      <td className="hidden sm:table-cell">
                        <div className="flex items-center justify-end gap-1">
                          <IconButton icon="visibility" label="Lihat detail" onClick={() => setDetailId(resident.id)} />
                          {canManage ? <IconButton icon="edit" label="Ubah warga" onClick={(event) => {
                            event.stopPropagation();
                            openEdit(resident);
                          }} /> : null}
                          {canChangeStatus ? (
                            <IconButton
                              icon="swap_horiz"
                              label="Ubah status"
                              onClick={(event) => {
                                event.stopPropagation();
                                openStatus(resident);
                              }}
                            />
                          ) : null}
                          {canManage ? (
                            <IconButton
                              icon="block"
                              label="Nonaktifkan warga"
                              onClick={(event) => {
                                event.stopPropagation();
                                setDeactivateTarget(resident);
                              }}
                            />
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
        title={editing ? 'Ubah data warga' : 'Tambah warga'}
        description="Data dokumen mengikuti KK. Nomor telepon, status rumah, dan catatan adalah data tambahan internal RT."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="resident-form" loading={saveMutation.isPending} icon="save">
              Simpan warga
            </Button>
          </>
        }
      >
        <form id="resident-form" onSubmit={submit} className="flex flex-col gap-gutter-lg">
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}

          <section className="flex flex-col gap-gutter-md">
            <h3 className="text-label-lg text-primary">Identitas & dokumen</h3>
            <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
              <Input
                label="NIK"
                value={form.nik}
                onChange={(event) => setForm((current) => ({ ...current, nik: event.target.value.replace(/\D/g, '').slice(0, 16) }))}
                inputMode="numeric"
                maxLength={16}
                placeholder={editing && !canViewSensitive ? 'Tersembunyi sesuai izin akun' : '16 digit angka'}
                hint={
                  editing && !canViewSensitive
                    ? 'NIK lama dipertahankan. Hanya pemilik RT yang dapat melihat atau mengubahnya.'
                    : undefined
                }
                required={canViewSensitive || !editing}
                disabled={Boolean(editing) && !canViewSensitive}
              />
              <Input
                label="Nama lengkap"
                value={form.full_name}
                onChange={setField('full_name')}
                required
                containerClassName="lg:col-span-2"
              />
              <Select label="Jenis kelamin" value={form.gender} onChange={setField('gender')} required>
                {GENDERS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <Input label="Tempat lahir" value={form.birth_place} onChange={setField('birth_place')} />
              <DateInput
                label="Tanggal lahir"
                value={form.birth_date}
                onChange={(value) => setForm((current) => ({ ...current, birth_date: value }))}
              />
              <Input
                label="Nomor HP"
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={setField('phone')}
                placeholder="08xxxxxxxxxx"
              />
            </div>
          </section>

          <section className="flex flex-col gap-gutter-md">
            <h3 className="text-label-lg text-primary">Keluarga</h3>
            <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
              <Select
                label="Kartu Keluarga"
                value={form.household_id}
                onChange={setField('household_id')}
                placeholder="Pilih KK"
                options={(householdOptionsQuery.data ?? []).map((option) => ({
                  value: option.id,
                  label: `${option.head_name ?? 'Tanpa kepala'} — ${option.kk_number} (${option.address})`,
                }))}
                required
                containerClassName="sm:col-span-2"
              />
              <Select
                label="Hubungan dalam keluarga"
                value={form.relationship}
                onChange={setField('relationship')}
                required
              >
                {RELATIONSHIPS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <Select label="Status perkawinan" value={form.marital_status} onChange={setField('marital_status')}>
                <option value="">Tidak dicatat</option>
                {MARITAL_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <div className="flex items-center sm:col-span-2 lg:col-span-3">
                <Checkbox
                  label="Tandai sebagai kepala keluarga"
                  hint="Satu KK hanya boleh memiliki satu kepala keluarga. Hubungan akan disesuaikan menjadi kepala keluarga."
                  checked={form.is_head_of_family}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      is_head_of_family: event.target.checked,
                      relationship: event.target.checked ? 'kepala_keluarga' : current.relationship,
                    }))
                  }
                />
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-gutter-md">
            <h3 className="text-label-lg text-primary">Agama & administrasi</h3>
            <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
              <Select label="Agama" value={form.religion} onChange={setField('religion')}>
                <option value="">Tidak dicatat</option>
                {RELIGIONS.map((religion) => (
                  <option key={religion} value={religion}>
                    {religion}
                  </option>
                ))}
              </Select>
              <Input label="Kewarganegaraan" value={form.citizenship} onChange={setField('citizenship')} />
              <Select label="Pendidikan terakhir" value={form.education} onChange={setField('education')}>
                <option value="">Tidak dicatat</option>
                {EDUCATIONS.map((education) => (
                  <option key={education} value={education}>
                    {education}
                  </option>
                ))}
              </Select>
              <Input label="Pekerjaan" value={form.occupation} onChange={setField('occupation')} />
              <Input label="Nama ayah" value={form.father_name} onChange={setField('father_name')} />
              <Input label="Nama ibu" value={form.mother_name} onChange={setField('mother_name')} />
            </div>
          </section>

          <section className="flex flex-col gap-gutter-md">
            <h3 className="text-label-lg text-primary">Status kependudukan & data tambahan RT</h3>
            <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
              <Select label="Status hidup" value={form.life_status} onChange={setField('life_status')} required>
                {LIFE_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <Select label="Domisili" value={form.domicile_status} onChange={setField('domicile_status')} required>
                {DOMICILE_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <Select label="Status rumah" value={form.housing_status} onChange={setField('housing_status')}>
                <option value="">Tidak dicatat</option>
                {HOUSING_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <DateInput
                label="Mulai tinggal di RT"
                value={form.moved_in_at}
                onChange={(value) => setForm((current) => ({ ...current, moved_in_at: value }))}
              />
              <Select label="Status data warga" value={form.status} onChange={setField('status')} required>
                {RESIDENT_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </div>
            <Textarea label="Catatan internal RT" value={form.notes} onChange={setField('notes')} rows={2} />
          </section>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title="Detail warga"
        description={detailQuery.data?.household?.address}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDetailId(null)}>
              Tutup
            </Button>
            {canChangeStatus && detailQuery.data ? (
              <Button variant="secondary" icon="swap_horiz" onClick={() => openStatus(detailQuery.data)}>
                Ubah status
              </Button>
            ) : null}
            {canCreatePortalAccount && detailQuery.data ? (
              <Button variant="secondary" icon="account_circle" onClick={() => openAccount(detailQuery.data)}>
                Buat akun portal
              </Button>
            ) : null}
            {canManage && detailQuery.data ? (
              <Button icon="edit" onClick={() => openEdit(detailQuery.data)}>
                Ubah data
              </Button>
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
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-outline-variant bg-surface-container-low p-gutter-md">
              <div className="flex flex-col">
                <span className="font-title text-title-lg text-on-surface">{detailQuery.data.full_name}</span>
                <span className="font-mono text-mono-md tabular-nums text-on-surface-variant">
                  NIK {detailQuery.data.nik_full ?? detailQuery.data.nik}
                </span>
              </div>
              <Badge tone={STATUS_TONES[detailQuery.data.status] ?? 'neutral'}>{detailQuery.data.status_label}</Badge>
            </div>

            {!canViewSensitive ? (
              <InlineAlert tone="warning" icon="visibility_off">
                NIK ditampilkan tersamarkan sesuai izin akun Anda. Data lengkap hanya untuk peran yang membutuhkan.
              </InlineAlert>
            ) : null}

            <div className="grid gap-gutter-md sm:grid-cols-2 lg:grid-cols-3">
              {[
                ['Jenis kelamin', detailQuery.data.gender === 'L' ? 'Laki-laki' : 'Perempuan'],
                ['Tempat, tanggal lahir', `${detailQuery.data.birth_place ?? '—'}, ${formatDate(detailQuery.data.birth_date)}`],
                ['Umur', detailAge?.label ?? 'Belum dicatat'],
                ['Kategori usia', detailAge?.category ?? '—'],
                ['Hubungan keluarga', RELATIONSHIP_LABELS[detailQuery.data.relationship] ?? detailQuery.data.relationship],
                [
                  'Status perkawinan',
                  MARITAL_STATUSES.find((item) => item.value === detailQuery.data?.marital_status)?.label ?? '—',
                ],
                ['Agama', detailQuery.data.religion ?? '—'],
                ['Kewarganegaraan', detailQuery.data.citizenship ?? '—'],
                ['Pendidikan', detailQuery.data.education ?? '—'],
                ['Pekerjaan', detailQuery.data.occupation ?? '—'],
                ['Nama ayah / ibu', `${detailQuery.data.father_name ?? '—'} / ${detailQuery.data.mother_name ?? '—'}`],
                ['Status hidup', detailQuery.data.life_status === 'alive' ? 'Hidup' : 'Meninggal'],
                ['Domisili', DOMICILE_STATUSES.find((item) => item.value === detailQuery.data?.domicile_status)?.label ?? '—'],
                ['Status rumah', HOUSING_STATUSES.find((item) => item.value === detailQuery.data?.housing_status)?.label ?? '—'],
                ['Nomor HP', detailQuery.data.phone ?? '—'],
                ['Mulai tinggal', formatDate(detailQuery.data.moved_in_at)],
                ['Kepala keluarga', detailQuery.data.is_head_of_family ? 'Ya' : 'Bukan'],
              ].map(([label, value]) => (
                <div key={String(label)} className="flex flex-col gap-0.5">
                  <span className="text-label-sm text-on-surface-variant">{label}</span>
                  <span className="text-body-md text-on-surface">{value}</span>
                </div>
              ))}
            </div>

            {detailQuery.data.household ? (
              <div className="rounded border border-outline-variant bg-surface-container-lowest p-gutter-md">
                <div className="mb-1 flex items-center gap-2 text-label-sm text-on-surface-variant">
                  <Icon name="family_restroom" className="text-[1.1rem]" /> Kartu Keluarga
                </div>
                <p className="text-body-md text-on-surface">
                  {detailQuery.data.household.head_name ?? 'Kepala keluarga belum ditentukan'} ·{' '}
                  <span className="font-mono text-mono-md">{detailQuery.data.household.kk_number}</span>
                </p>
                <p className="text-body-sm text-on-surface-variant">{detailQuery.data.household.address}</p>
                <Link
                  to={`/app/households?q=${encodeURIComponent(detailQuery.data.household.kk_number)}`}
                  className="mt-2 inline-flex text-label-sm text-primary hover:underline"
                >
                  Buka data KK →
                </Link>
              </div>
            ) : null}

            {detailQuery.data.notes ? <InlineAlert tone="neutral" icon="notes">{detailQuery.data.notes}</InlineAlert> : null}

            <div className="flex flex-col gap-gutter-sm">
              <h3 className="text-title-md text-on-surface">Riwayat status</h3>
              <div className="flex flex-col gap-0 border-l border-outline-variant pl-gutter-md">
                {(detailQuery.data.status_histories ?? []).length === 0 ? (
                  <p className="text-body-sm text-on-surface-variant">Belum ada riwayat status tambahan.</p>
                ) : (
                  (detailQuery.data.status_histories ?? []).map((history) => (
                    <div key={history.id} className="relative pb-gutter-md">
                      <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full border-2 border-surface-container-lowest bg-primary" />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-label-lg text-on-surface">{history.status_label}</span>
                        <span className="text-body-sm text-on-surface-variant">{formatDate(history.effective_date)}</span>
                      </div>
                      {history.reason ? <p className="text-body-sm text-on-surface-variant">{history.reason}</p> : null}
                      {history.recorded_by ? (
                        <p className="text-body-sm text-outline">Dicatat oleh {history.recorded_by}</p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title="Ubah status kependudukan"
        description={statusTarget ? `${statusTarget.full_name} — riwayat lama tetap tersimpan.` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusTarget(null)}>
              Batal
            </Button>
            <Button
              loading={statusMutation.isPending}
              icon="save"
              onClick={() => {
                if (!statusTarget) {
                  return;
                }

                statusMutation.mutate({
                  id: statusTarget.id,
                  status: statusForm.status,
                  effective_date: statusForm.effective_date,
                  reason: statusForm.reason,
                });
              }}
            >
              Simpan status
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          <Select
            label="Status baru"
            value={statusForm.status}
            onChange={(event) => setStatusForm((current) => ({ ...current, status: event.target.value }))}
          >
            {RESIDENT_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          <DateInput
            label="Tanggal berlaku"
            value={statusForm.effective_date}
            onChange={(value) => setStatusForm((current) => ({ ...current, effective_date: value }))}
            required
          />
          <Textarea
            label="Alasan / keterangan"
            value={statusForm.reason}
            onChange={(event) => setStatusForm((current) => ({ ...current, reason: event.target.value }))}
            rows={2}
            placeholder="Contoh: pindah domisili ke RT lain, surat keterangan meninggal, dsb."
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(accountTarget)}
        onClose={() => {
          setAccountTarget(null);
          setAccountResult(null);
        }}
        title="Buat akun portal warga"
        description={accountTarget ? `${accountTarget.full_name} · akses kritik/saran, aduan, panic button, dan pengajuan surat.` : undefined}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setAccountTarget(null);
                setAccountResult(null);
              }}
            >
              Tutup
            </Button>
            {!accountResult ? (
              <Button
                icon="person_add"
                loading={accountMutation.isPending}
                onClick={() => {
                  if (accountTarget) {
                    accountMutation.mutate(accountTarget);
                  }
                }}
              >
                Buat akun
              </Button>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {accountError ? <InlineAlert tone="danger" icon="error">{accountError}</InlineAlert> : null}
          {accountResult ? (
            <div className="flex flex-col gap-gutter-sm">
              <InlineAlert tone="success" icon="check_circle">
                Undangan berhasil dibuat untuk <strong>{accountResult.email}</strong>. Tautan juga telah dikirim melalui
                email dan berlaku sampai {accountResult.expires_at ? new Date(accountResult.expires_at).toLocaleString('id-ID') : '7 hari'}.
              </InlineAlert>
              <Input
                label="Tautan undangan"
                value={accountResult.invitation_url}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
                hint="Bagikan tautan ini secara aman kepada warga. Warga membuat kata sandi sendiri saat menerima undangan."
              />
              <Button
                variant="secondary"
                icon="content_copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(accountResult.invitation_url);
                  toast.showToast('Tautan undangan disalin.');
                }}
              >
                Salin tautan undangan
              </Button>
            </div>
          ) : (
            <>
              <InlineAlert tone="neutral" icon="info">
                Undangan portal hanya tersedia untuk paket Pro, Lifetime Basic, dan Lifetime Pro. Warga dapat membuat kata
                sandi, lalu mengirim pesan dan mengajukan surat setelah menerima undangan.
              </InlineAlert>
              <Input
                label="Email warga"
                type="email"
                value={accountForm.email}
                onChange={(event) => setAccountForm((current) => ({ ...current, email: event.target.value }))}
                required
                placeholder="warga@email.com"
              />
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Nonaktifkan warga?"
        description={`${deactivateTarget?.full_name ?? 'Warga'} akan ditandai pindah/tidak aktif. Riwayat status dan data pembayaran tetap tersimpan.`}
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
