import { useDeferredValue, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, inputDate } from '../../lib/format';
import type { Paginated, SocialAssessment } from '../../types';
import { STATUS_TONES, VERIFICATION_STATUSES } from '../../lib/constants';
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
import type { Resident } from '../../types';

interface AssessmentsResponse extends Paginated<SocialAssessment> {
  summary: { total: number; verified: number; needs_update: number; unverified: number };
  disclaimer: string;
}

interface HouseholdOption {
  id: string;
  kk_number: string;
  head_name: string | null;
  address: string;
}

const today = new Date().toISOString().slice(0, 10);

export function DesilPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [verification, setVerification] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<SocialAssessment | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    household_id: '',
    resident_id: '',
    decile: '',
    source: '',
    assessed_at: today,
    verification_status: 'unverified',
    notes: '',
  });

  const canManage = hasPermission('social.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<AssessmentsResponse>({
    queryKey: ['social-assessments', page, deferredSearch, verification],
    queryFn: async () => {
      const response = await api.get<AssessmentsResponse>('/social-assessments', {
        params: {
          page,
          q: deferredSearch || undefined,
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

  const summary = data?.summary;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        household_id: form.household_id,
        resident_id: form.resident_id || null,
        decile: form.decile ? Number(form.decile) : null,
        source: form.source,
        assessed_at: form.assessed_at,
        verification_status: form.verification_status,
        notes: form.notes || null,
      };

      if (editing) {
        const response = await api.put<{ message: string }>(`/social-assessments/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ message: string }>('/social-assessments', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'success');
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['social-assessments'] });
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
      decile: '',
      source: '',
      assessed_at: today,
      verification_status: 'unverified',
      notes: '',
    });
    setFormOpen(true);
  };

  const openEdit = (assessment: SocialAssessment) => {
    setEditing(assessment);
    setFormError('');
    setForm({
      household_id: assessment.household?.id ?? '',
      resident_id: assessment.resident?.id ?? '',
      decile: assessment.decile !== null ? String(assessment.decile) : '',
      source: assessment.source,
      assessed_at: inputDate(assessment.assessed_at),
      verification_status: assessment.verification_status,
      notes: assessment.notes ?? '',
    });
    setFormOpen(true);
  };

  const decileStats = useMemo(() => {
    const groups = new Map<number, number>();

    (data?.data ?? []).forEach((assessment) => {
      if (assessment.decile !== null) {
        groups.set(assessment.decile, (groups.get(assessment.decile) ?? 0) + 1);
      }
    });

    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [data]);

  return (
    <>
      <PageHeader
        eyebrow="Data sosial · akses terbatas"
        title="Data Desil"
        description="Catat informasi desil keluarga atau warga beserta sumber dan tanggal verifikasi. Setiap pembaruan disimpan sebagai riwayat."
        actions={canManage ? (
          <>
            <Button variant="secondary" icon="upload_file" onClick={() => setImportOpen(true)}>
              Impor CSV
            </Button>
            <Button icon="add" onClick={openCreate}>Catat desil</Button>
          </>
        ) : null}
      />

      <InlineAlert tone="warning" icon="policy">
        <strong>{data?.disclaimer ?? 'Data desil adalah catatan pendataan internal RT, bukan penetapan resmi.'}</strong>{' '}
        Cantumkan sumber yang jelas. Jangan menyimpulkan tingkat kesejahteraan hanya dari pekerjaan, rumah, atau penilaian
        pengurus.
      </InlineAlert>

      <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total catatan</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{summary?.total ?? 0}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Terverifikasi internal</p>
          <p className="font-body text-title-lg tabular-nums text-success">{summary?.verified ?? 0}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Perlu pembaruan</p>
          <p className="font-body text-title-lg tabular-nums text-warning">{summary?.needs_update ?? 0}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Belum diverifikasi</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface-variant">{summary?.unverified ?? 0}</p>
        </div>
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md sm:flex-row sm:items-center">
          <div className="w-full sm:max-w-sm">
            <Input
              icon="search"
              placeholder="Cari sumber, nama warga, atau alamat…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              aria-label="Cari data desil"
            />
          </div>
          <Select
            value={verification}
            onChange={(event) => {
              setVerification(event.target.value);
              setPage(1);
            }}
            options={VERIFICATION_STATUSES.map((item) => ({ value: item.value, label: item.label }))}
            placeholder="Semua status verifikasi"
            containerClassName="w-full sm:w-60"
          />
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {decileStats.slice(0, 5).map(([decile, total]) => (
              <Badge key={decile} tone="primary">
                Desil {decile}: {total}
              </Badge>
            ))}
          </div>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="volunteer_activism"
            title="Belum ada catatan desil"
            description="Catat informasi desil dari musyawarah warga, data kelurahan, atau sumber lain yang dapat dipertanggungjawabkan."
            action={canManage ? <Button icon="add" onClick={openCreate}>Catat desil</Button> : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Keluarga / warga</th>
                    <th>Desil</th>
                    <th>Sumber & tanggal</th>
                    <th>Verifikasi</th>
                    <th className="hidden md:table-cell">Petugas</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((assessment) => (
                    <tr key={assessment.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{assessment.household?.head_name ?? '—'}</span>
                          <span className="text-body-sm text-on-surface-variant">
                            {assessment.resident?.full_name ?? assessment.household?.address ?? '—'}
                          </span>
                        </div>
                      </td>
                      <td>
                        {assessment.decile !== null ? <Badge tone="primary">Desil {assessment.decile}</Badge> : <span className="text-on-surface-variant">—</span>}
                      </td>
                      <td>
                        <div className="flex flex-col">
                          <span className="text-on-surface-variant">{assessment.source}</span>
                          <span className="text-body-sm text-outline">{formatDate(assessment.assessed_at)}</span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={STATUS_TONES[assessment.verification_status] ?? 'neutral'}>
                          {assessment.verification_status_label}
                        </Badge>
                      </td>
                      <td className="hidden text-on-surface-variant md:table-cell">{assessment.recorded_by ?? '—'}</td>
                      <td className="text-right">
                        {canManage ? <IconButton icon="edit" label="Revisi catatan" onClick={() => openEdit(assessment)} /> : null}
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
        title={editing ? 'Revisi catatan desil' : 'Catat data desil'}
        description="Pembaruan disimpan sebagai catatan riwayat baru. Catatan lama tidak diubah atau dihapus."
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
              label="Tingkat desil (1–10)"
              value={form.decile}
              onChange={(event) => setForm((current) => ({ ...current, decile: event.target.value }))}
              hint="Isi hanya jika tersedia dari sumber yang digunakan."
            >
              <option value="">Tidak dicatat</option>
              {Array.from({ length: 10 }, (_, index) => index + 1).map((decile) => (
                <option key={decile} value={decile}>
                  Desil {decile}
                </option>
              ))}
            </Select>
            <DateInput
              label="Tanggal data / verifikasi"
              value={form.assessed_at}
              onChange={(value) => setForm((current) => ({ ...current, assessed_at: value }))}
              required
            />
          </div>
          <Input
            label="Sumber informasi"
            placeholder="Contoh: Musyawarah warga, data PBD kelurahan, pendamping PKH"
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
            placeholder="Hindari penilaian subjektif yang tidak bersumber."
          />
        </div>
      </Modal>

      <SocialImportModal
        kind="desil"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          void queryClient.invalidateQueries({ queryKey: ['social-assessments'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          void queryClient.invalidateQueries({ queryKey: ['reports'] });
        }}
      />
    </>
  );
}
