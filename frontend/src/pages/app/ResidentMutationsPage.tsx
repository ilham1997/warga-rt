import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate, inputDate } from '../../lib/format';
import type { Paginated } from '../../types';
import { Tabs } from '../../components/ui/Tabs';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Select, Textarea, Input } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface ResidentOption {
  id: string;
  full_name: string;
  nik: string;
  kk_number?: string | null;
  address?: string | null;
  household?: { id: string; address: string } | null;
}

interface HouseholdOption {
  id: string;
  kk_number: string;
  head_name: string | null;
  address: string;
}

interface ResidentMutation {
  id: string;
  type: string;
  type_label: string;
  effective_date: string;
  reason: string | null;
  notes: string | null;
  resident?: {
    id: string;
    full_name: string;
    nik: string;
    relationship: string;
    status_label: string;
    household?: { id: string; address: string } | null;
  } | null;
  previous_household?: { id: string; address: string; head_name: string | null } | null;
  new_household?: { id: string; address: string; head_name: string | null } | null;
  recorded_by?: string | null;
}

const TYPES = [
  { id: 'arrival', label: 'Warga Datang / Baru', tone: 'success' as const },
  { id: 'departure', label: 'Warga Pindah Keluar', tone: 'warning' as const },
  { id: 'death', label: 'Kematian', tone: 'danger' as const },
  { id: 'kk_change', label: 'Perubahan KK', tone: 'primary' as const },
];

const LABELS: Record<string, string> = Object.fromEntries(TYPES.map((type) => [type.id, type.label]));
const TONES: Record<string, 'success' | 'warning' | 'danger' | 'primary' | 'neutral'> = Object.fromEntries(
  TYPES.map((type) => [type.id, type.tone]),
);

export function ResidentMutationsPage({ mode }: { mode: 'movements' | 'deaths' }) {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('residents.manage');
  const [type, setType] = useState(mode === 'deaths' ? 'death' : 'arrival');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    type: mode === 'deaths' ? 'death' : 'arrival',
    resident_id: '',
    effective_date: inputDate(new Date().toISOString().slice(0, 10)),
    new_household_id: '',
    reason: '',
    notes: '',
  });

  const residentsQuery = useQuery<{ data: ResidentOption[] }>({
    queryKey: ['resident-options-mutation'],
    queryFn: async () => (await api.get<{ data: ResidentOption[] }>('/residents/options', { params: { limit: 100 } })).data,
    enabled: formOpen,
  });

  const householdsQuery = useQuery<{ data: HouseholdOption[] }>({
    queryKey: ['household-options-mutation'],
    queryFn: async () => (await api.get<{ data: HouseholdOption[] }>('/households/options')).data,
    enabled: formOpen,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ message: string; warnings?: string[] }>(`/residents/${form.resident_id}/mutations`, {
          type: form.type,
          effective_date: form.effective_date,
          new_household_id: form.new_household_id || null,
          reason: form.reason || null,
          notes: form.notes || null,
        })
      ).data,
    onSuccess: (result) => {
      if (result.warnings && result.warnings.length > 0) {
        toast.showToast(`${result.message} ${result.warnings.join(' ')}`, 'warning');
      } else {
        toast.showToast(result.message);
      }
      setFormOpen(false);
      setFormError('');
      setForm({ type: mode === 'deaths' ? 'death' : 'arrival', resident_id: '', effective_date: inputDate(new Date().toISOString().slice(0, 10)), new_household_id: '', reason: '', notes: '' });
      setType(mode === 'deaths' ? 'death' : form.type);
      void queryClient.invalidateQueries({ queryKey: ['resident-mutations'] });
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
      void queryClient.invalidateQueries({ queryKey: ['resident'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const query = useQuery<Paginated<ResidentMutation>>({
    queryKey: ['resident-mutations', mode, type, page],
    queryFn: async () => {
      const response = await api.get<Paginated<ResidentMutation>>('/residents/mutations', {
        params: { page, per_page: 20, type },
      });

      return response.data;
    },
  });

  const tabs = mode === 'deaths' ? [] : TYPES.map((item) => ({ id: item.id, label: item.label }));

  return (
    <>
      <PageHeader
        eyebrow="Data kependudukan"
        title={mode === 'deaths' ? 'Data Kematian' : 'Pindah / Datang / Mutasi Warga'}
        description={
          mode === 'deaths'
            ? 'Register kematian warga beserta tanggal efektif dan alasan yang tercatat di riwayat mutasi.'
            : 'Register mutasi warga: kedatangan, kepindahan, perubahan KK, dan riwayat relasi keluarga.'
        }
        actions={
          canManage ? (
            <Button
              icon="swap_horiz"
              onClick={() => {
                setForm((current) => ({ ...current, type: mode === 'deaths' ? 'death' : current.type }));
                setFormError('');
                setFormOpen(true);
              }}
            >
              Catat mutasi
            </Button>
          ) : null
        }
      />

      {mode !== 'deaths' ? (
        <Tabs
          tabs={tabs}
          value={type}
          onChange={(value) => {
            setType(value);
            setPage(1);
          }}
          variant="underline"
        />
      ) : null}

      <InlineAlert tone="neutral" icon="info">
        Setiap perubahan status warga, perpindahan KK, pencatatan datang, dan kematian tersimpan sebagai event mutasi
        beserta tanggal efektif, alasan, dan petugas pencatat.
      </InlineAlert>

      <section className="surface-card overflow-hidden">
        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={apiErrorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : !query.data || query.data.data.length === 0 ? (
          <EmptyState
            icon="swap_horiz"
            title="Belum ada mutasi tercatat"
            description="Catat melalui perubahan status warga, perubahan KK pada data warga, atau saat menambahkan warga dengan tanggal mulai tinggal."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Tanggal efektif</th>
                    <th>Jenis mutasi</th>
                    <th>Warga</th>
                    <th className="hidden md:table-cell">KK / Alamat</th>
                    <th className="hidden sm:table-cell">Alasan / catatan</th>
                    <th>Petugas</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((mutation) => (
                    <tr key={mutation.id}>
                      <td className="whitespace-nowrap text-on-surface-variant">{formatDate(mutation.effective_date)}</td>
                      <td>
                        <Badge tone={TONES[mutation.type] ?? 'neutral'}>{mutation.type_label ?? LABELS[mutation.type] ?? mutation.type}</Badge>
                      </td>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{mutation.resident?.full_name ?? '-'}</span>
                          <span className="font-mono text-mono-md text-on-surface-variant">{mutation.resident?.nik ?? '-'}</span>
                        </div>
                      </td>
                      <td className="hidden max-w-[280px] md:table-cell">
                        <div className="flex flex-col text-body-sm">
                          <span className="text-on-surface-variant">{mutation.resident?.household?.address ?? '-'}</span>
                          {mutation.previous_household && mutation.new_household && mutation.previous_household.id !== mutation.new_household.id ? (
                            <span className="text-outline">
                              {mutation.previous_household.address} → {mutation.new_household.address}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="hidden max-w-[300px] text-body-sm text-on-surface-variant sm:table-cell">
                        {[mutation.reason, mutation.notes].filter(Boolean).join(' · ') || '-'}
                      </td>
                      <td className="text-body-sm text-on-surface-variant">{mutation.recorded_by ?? 'Sistem'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={query.data.current_page}
              lastPage={query.data.last_page}
              total={query.data.total}
              from={query.data.from}
              to={query.data.to}
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Catat mutasi warga"
        description="Mutasi akan memperbarui status/KK warga, mencatat riwayat status, dan tersimpan sebagai event mutasi."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button
              icon="save"
              loading={createMutation.isPending}
              disabled={!form.resident_id || !form.effective_date}
              onClick={() => createMutation.mutate()}
            >
              Simpan mutasi
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {formError ? <InlineAlert tone="danger" icon="error">{formError}</InlineAlert> : null}
          <Select
            label="Jenis mutasi"
            required
            value={form.type}
            onChange={(event) => setForm((current) => ({ ...current, type: event.target.value, new_household_id: '' }))}
          >
            {TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </Select>
          <Select
            label="Warga"
            required
            value={form.resident_id}
            onChange={(event) => setForm((current) => ({ ...current, resident_id: event.target.value }))}
            placeholder={residentsQuery.isLoading ? 'Memuat warga...' : 'Pilih warga'}
            hint="Nama yang sama dengan NIK berbeda adalah warga yang berbeda. Gunakan NIK untuk membedakan."
          >
            {(residentsQuery.data?.data ?? []).map((resident) => (
              <option key={resident.id} value={resident.id}>
                {resident.nik} · {resident.full_name} · {resident.address ?? resident.household?.address ?? '-'}
              </option>
            ))}
          </Select>
          <DateInput
            label="Tanggal efektif"
            required
            value={form.effective_date}
            onChange={(value) => setForm((current) => ({ ...current, effective_date: value }))}
          />
          {form.type === 'kk_change' || form.type === 'arrival' ? (
            <Select
              label={form.type === 'kk_change' ? 'KK tujuan' : 'KK (opsional)'}
              required={form.type === 'kk_change'}
              value={form.new_household_id}
              onChange={(event) => setForm((current) => ({ ...current, new_household_id: event.target.value }))}
              placeholder="Pilih KK"
            >
              <option value="">{form.type === 'kk_change' ? 'Pilih KK tujuan' : 'Gunakan KK saat ini'}</option>
              {(householdsQuery.data?.data ?? []).map((household) => (
                <option key={household.id} value={household.id}>
                  {household.head_name ?? 'Tanpa kepala'} · {household.kk_number} · {household.address}
                </option>
              ))}
            </Select>
          ) : null}
          <Input
            label="Alasan"
            value={form.reason}
            onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
            placeholder="Contoh: pindah domisili, surat kematian, pernikahan"
          />
          <Textarea
            label="Catatan"
            rows={2}
            value={form.notes}
            onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
          />
          {form.type === 'kk_change' ? (
            <InlineAlert tone="neutral" icon="info">
              Jika KK tujuan sudah memiliki kepala keluarga, status kepala keluarga warga ini dilepas otomatis agar tidak terjadi benturan.
            </InlineAlert>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
