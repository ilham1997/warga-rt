import { useDeferredValue, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, inputDate } from '../../lib/format';
import type { Paginated, PkhRecord, Resident } from '../../types';
import { PARTICIPATION_STATUSES, STATUS_TONES, VERIFICATION_STATUSES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { SocialImportModal } from '../../components/SocialImportModal';

interface PkhResponse extends Paginated<PkhRecord> {
  summary: { total: number; registered: number; previously_registered: number; needs_verification: number };
  disclaimer: string;
}

interface HouseholdOption {
  id: string;
  kk_number: string;
  head_name: string | null;
  address: string;
}

const today = new Date().toISOString().slice(0, 10);

export function PkhPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState('');
  const [verification, setVerification] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<PkhRecord | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    household_id: '',
    resident_id: '',
    participation_status: 'unknown',
    reference_number: '',
    start_date: '',
    end_date: '',
    source: '',
    verified_at: today,
    verification_status: 'unverified',
    notes: '',
  });

  const canManage = hasPermission('social.manage');
  const canViewSensitive = hasPermission('sensitive.view');

  const { data, isLoading, isError, error, refetch } = useQuery<PkhResponse>({
    queryKey: ['pkh-records', page, deferredSearch, status, verification],
    queryFn: async () => {
      const response = await api.get<PkhResponse>('/pkh-records', {
        params: {
          page,
          q: deferredSearch || undefined,
          participation_status: status || undefined,
          verification_status: verification || undefined,
          per_page: 15,
        },
      });

      return response.data;
    },
  });

  const householdsQuery = useQuery<HouseholdOption[]>({
    queryKey: ['household-options'],
    queryFn: async () => {
      const response = await api.get<{ data: HouseholdOption[] }>('/households/options');

      return response.data.data;
    },
    staleTime: 60_000,
  });

  const residentsQuery = useQuery<Resident[]>({
    queryKey: ['residents', 'options', form.household_id],
    queryFn: async () => {
      const response = await api.get<Paginated<Resident>>('/residents', {
        params: { household_id: form.household_id, per_page: 100 },
      });

      return response.data.data;
    },
    enabled: Boolean(form.household_id),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        household_id: form.household_id,
        resident_id: form.resident_id || null,
        participation_status: form.participation_status,
        reference_number: form.reference_number || null,
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        source: form.source,
        verified_at: form.verified_at,
        verification_status: form.verification_status,
        notes: form.notes || null,
      };

      if (editing) {
        const response = await api.put<{ message: string }>(`/pkh-records/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ message: string }>('/pkh-records', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['pkh-records'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setForm({
      household_id: '',
      resident_id: '',
      participation_status: 'unknown',
      reference_number: '',
      start_date: '',
      end_date: '',
      source: '',
      verified_at: today,
      verification_status: 'unverified',
      notes: '',
    });
    setFormOpen(true);
  };

  const openEdit = (record: PkhRecord) => {
    setEditing(record);
    setFormError('');
    setForm({
      household_id: record.household?.id ?? '',
      resident_id: record.resident?.id ?? '',
      participation_status: record.participation_status,
      reference_number: record.reference_number ?? '',
      start_date: inputDate(record.start_date),
      end_date: inputDate(record.end_date),
      source: record.source,
      verified_at: inputDate(record.verified_at) || today,
      verification_status: record.verification_status,
      notes: record.notes ?? '',
    });
    setFormOpen(true);
  };

  return (
    <>
      <PageHeader
        eyebrow="Data sosial · akses terbatas"
        title="Data PKH"
        description="Catat status kepesertaan PKH yang diketahui atau diverifikasi melalui sumber berwenang, beserta tanggal verifikasinya."
        actions={canManage ? (
          <>
            <Button variant="secondary" icon="upload_file" onClick={() => setImportOpen(true)}>
              Impor CSV
            </Button>
            <Button icon="add" onClick={openCreate}>Catat PKH</Button>
          </>
        ) : null}
      />

      <InlineAlert tone="warning" icon="policy">
        <strong>{data?.disclaimer ?? 'Aplikasi hanya mencatat informasi kepesertaan, bukan penentu kelayakan.'}</strong>{' '}
        Data PKH tidak boleh dipakai untuk menetapkan penerimaan bantuan. Sumber dan tanggal verifikasi wajib dicatat.
      </InlineAlert>

      <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total catatan</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{data?.summary.total ?? 0}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Terdaftar</p>
          <p className="font-body text-title-lg tabular-nums text-success">{data?.summary.registered ?? 0}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Pernah terdaftar</p>
          <p className="font-body text-title-lg tabular-nums text-secondary">{data?.summary.previously_registered ?? 0}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Perlu verifikasi</p>
          <p className="font-body text-title-lg tabular-nums text-warning">{data?.summary.needs_verification ?? 0}</p>
        </div>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md xl:flex-row xl:items-center">
          <div className="w-full xl:max-w-sm">
            <Input
              icon="search"
              placeholder="Cari sumber, nama warga, atau alamat…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              aria-label="Cari data PKH"
            />
          </div>
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            options={PARTICIPATION_STATUSES.map((item) => ({ value: item.value, label: item.label }))}
            placeholder="Semua status kepesertaan"
            containerClassName="w-full xl:w-56"
          />
          <Select
            value={verification}
            onChange={(event) => {
              setVerification(event.target.value);
              setPage(1);
            }}
            options={VERIFICATION_STATUSES.map((item) => ({ value: item.value, label: item.label }))}
            placeholder="Semua status verifikasi"
            containerClassName="w-full xl:w-56"
          />
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="health_and_safety"
            title="Belum ada catatan PKH"
            description="Catat informasi kepesertaan dari pendamping PKH, kelurahan, atau sumber berwenang lainnya."
            action={canManage ? <Button icon="add" onClick={openCreate}>Catat PKH</Button> : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Keluarga / warga</th>
                    <th>Status kepesertaan</th>
                    <th className="hidden md:table-cell">Sumber</th>
                    <th>Verifikasi</th>
                    <th className="hidden sm:table-cell">Referensi</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((record) => (
                    <tr key={record.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{record.household?.head_name ?? '—'}</span>
                          <span className="text-body-sm text-on-surface-variant">
                            {record.resident?.full_name ?? record.household?.address ?? '—'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={STATUS_TONES[record.participation_status] ?? 'neutral'}>
                          {record.participation_status_label}
                        </Badge>
                      </td>
                      <td className="hidden md:table-cell">
                        <div className="flex flex-col">
                          <span className="text-on-surface-variant">{record.source}</span>
                          <span className="text-body-sm text-outline">{formatDate(record.verified_at)}</span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={STATUS_TONES[record.verification_status] ?? 'neutral'}>
                          {record.verification_status_label}
                        </Badge>
                      </td>
                      <td className="hidden font-mono text-mono-md text-on-surface-variant sm:table-cell">
                        {record.reference_number ?? (record.has_reference_number ? '••••' : '—')}
                      </td>
                      <td className="text-right">
                        {canManage ? <IconButton icon="edit" label="Revisi catatan" onClick={() => openEdit(record)} /> : null}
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
        title={editing ? 'Revisi catatan PKH' : 'Catat data PKH'}
        description="Catatan ini adalah data pendataan internal, bukan penetapan kelayakan bantuan. Pembaruan disimpan sebagai riwayat baru."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button loading={saveMutation.isPending} icon="save" onClick={() => saveMutation.mutate()}>
              Simpan revisi
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}
          <Select
            label="Keluarga / KK"
            value={form.household_id}
            onChange={(event) => setForm((current) => ({ ...current, household_id: event.target.value, resident_id: '' }))}
            placeholder="Pilih KK"
            options={(householdsQuery.data ?? []).map((option) => ({
              value: option.id,
              label: `${option.head_name ?? 'Tanpa kepala'} — ${option.kk_number} (${option.address})`,
            }))}
            required
          />
          <Select
            label="Warga tertentu (opsional)"
            value={form.resident_id}
            onChange={(event) => setForm((current) => ({ ...current, resident_id: event.target.value }))}
            placeholder="Berlaku untuk keluarga"
            options={(residentsQuery.data ?? []).map((resident) => ({ value: resident.id, label: resident.full_name }))}
            disabled={!form.household_id}
          />
          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Select
              label="Status kepesertaan"
              value={form.participation_status}
              onChange={(event) => setForm((current) => ({ ...current, participation_status: event.target.value }))}
              required
            >
              {PARTICIPATION_STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
            <DateInput
              label="Tanggal verifikasi"
              value={form.verified_at}
              onChange={(value) => setForm((current) => ({ ...current, verified_at: value }))}
              required
            />
            {canViewSensitive ? (
              <Input
                label="Nomor / identitas referensi (opsional)"
                value={form.reference_number}
                onChange={(event) => setForm((current) => ({ ...current, reference_number: event.target.value }))}
                hint="Akses terbatas; tidak ditampilkan untuk peran tanpa izin sensitif."
              />
            ) : null}
            <DateInput
              label="Tanggal mulai diketahui (opsional)"
              value={form.start_date}
              onChange={(value) => setForm((current) => ({ ...current, start_date: value }))}
            />
            <DateInput
              label="Tanggal akhir diketahui (opsional)"
              value={form.end_date}
              onChange={(value) => setForm((current) => ({ ...current, end_date: value }))}
            />
          </div>
          <Input
            label="Sumber informasi"
            placeholder="Contoh: Pendamping PKH kecamatan, surat kelurahan"
            value={form.source}
            onChange={(event) => setForm((current) => ({ ...current, source: event.target.value }))}
            required
          />
          <Select
            label="Status verifikasi"
            value={form.verification_status}
            onChange={(event) => setForm((current) => ({ ...current, verification_status: event.target.value }))}
            required
          >
            {VERIFICATION_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
          <Textarea
            label="Catatan terbatas"
            rows={2}
            value={form.notes}
            onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
          />
        </div>
      </Modal>

      <SocialImportModal
        kind="pkh"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          void queryClient.invalidateQueries({ queryKey: ['pkh-records'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          void queryClient.invalidateQueries({ queryKey: ['reports'] });
        }}
      />
    </>
  );
}
