import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatCurrency } from '../../lib/format';
import type { ContributionType } from '../../types';
import { BILLING_FREQUENCIES, BILLING_UNITS } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

const emptyForm = {
  name: '',
  description: '',
  default_amount: '50000',
  billing_unit: 'household',
  frequency: 'monthly',
  due_day: '10',
  is_active: true,
};

export function ContributionTypesPage({ embedded = false }: { embedded?: boolean }) {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ContributionType | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState<ContributionType | null>(null);

  const canManage = hasPermission('contributions.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<ContributionType[]>({
    queryKey: ['contribution-types'],
    queryFn: async () => {
      const response = await api.get<{ data: ContributionType[] }>('/contribution-types');

      return response.data.data;
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (type: ContributionType) => {
    setEditing(type);
    setForm({
      name: type.name,
      description: type.description ?? '',
      default_amount: String(type.default_amount),
      billing_unit: type.billing_unit,
      frequency: type.frequency,
      due_day: type.due_day !== null ? String(type.due_day) : '',
      is_active: type.is_active,
    });
    setFormError('');
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        description: form.description || null,
        default_amount: Number(form.default_amount),
        billing_unit: form.billing_unit,
        frequency: form.frequency,
        due_day: form.due_day ? Number(form.due_day) : null,
        is_active: form.is_active,
      };

      if (editing) {
        const response = await api.put<{ message: string }>(`/contribution-types/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ message: string }>('/contribution-types', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['contribution-types'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (type: ContributionType) => {
      const response = await api.delete<{ message: string }>(`/contribution-types/${type.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['contribution-types'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  return (
    <>
      {!embedded ? (
        <PageHeader
          eyebrow="Iuran warga"
          title="Jenis Iuran"
          description="Definisikan iuran rutin atau insidental. Satuan penagihan menentukan apakah tagihan dibuat per KK atau per warga."
          actions={
            canManage ? (
              <Button icon="add" onClick={openCreate}>
                Buat jenis iuran
              </Button>
            ) : null
          }
        />
      ) : canManage ? (
        <div className="flex justify-end">
          <Button variant="secondary" icon="add" onClick={openCreate}>
            Buat jenis iuran
          </Button>
        </div>
      ) : null}

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
      ) : !data || data.length === 0 ? (
        <EmptyState
          icon="category"
          title="Belum ada jenis iuran"
          description="Mulai dengan iuran kebersihan, kas RT, atau dana sosial warga."
          action={canManage ? <Button icon="add" onClick={openCreate}>Buat jenis iuran</Button> : undefined}
        />
      ) : (
        <section className="grid gap-gutter-md md:grid-cols-2">
          {data.map((type) => (
            <article key={type.id} className="surface-card flex flex-col gap-gutter-sm p-gutter-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-title-md text-on-surface">{type.name}</h2>
                    <Badge tone={type.is_active ? 'success' : 'neutral'}>{type.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{type.description ?? 'Tanpa deskripsi.'}</p>
                </div>
                {canManage ? (
                  <div className="flex shrink-0 gap-1">
                    <IconButton icon="edit" label="Ubah jenis iuran" onClick={() => openEdit(type)} />
                    {type.is_active ? (
                      <IconButton icon="block" label="Nonaktifkan" onClick={() => setDeactivateTarget(type)} />
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="mt-auto flex flex-wrap items-end justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-body-sm text-on-surface-variant">
                    <Icon name="repeat" className="text-[1rem]" />
                    {type.billing_unit_label} · {type.frequency_label}
                    {type.due_day ? ` · jatuh tempo tgl ${type.due_day}` : ''}
                  </span>
                  <span className="text-label-sm text-outline">{type.bills_count ?? 0} tagihan pernah dibuat</span>
                </div>
                <span className="font-body text-title-lg tabular-nums text-on-surface">{formatCurrency(type.default_amount)}</span>
              </div>
            </article>
          ))}
        </section>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Ubah jenis iuran' : 'Buat jenis iuran'}
        description="Nominal default dapat disesuaikan per tagihan saat pembuatan tagihan."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button loading={saveMutation.isPending} icon="save" onClick={() => saveMutation.mutate()}>
              Simpan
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
          <Input
            label="Nama iuran"
            placeholder="Contoh: Kebersihan & Keamanan"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            required
          />
          <Textarea
            label="Deskripsi"
            value={form.description}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            rows={2}
          />
          <div className="grid gap-gutter-md sm:grid-cols-2">
            <MoneyInput
              label="Nominal default"
              value={form.default_amount}
              onChange={(value) => setForm((current) => ({ ...current, default_amount: value }))}
              required
            />
            <Input
              label="Tanggal jatuh tempo"
              type="number"
              min={1}
              max={31}
              value={form.due_day}
              onChange={(event) => setForm((current) => ({ ...current, due_day: event.target.value }))}
              hint="Tanggal dalam bulan periode tagihan."
            />
            <Select
              label="Satuan penagihan"
              value={form.billing_unit}
              onChange={(event) => setForm((current) => ({ ...current, billing_unit: event.target.value }))}
            >
              {BILLING_UNITS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
            <Select
              label="Frekuensi"
              value={form.frequency}
              onChange={(event) => setForm((current) => ({ ...current, frequency: event.target.value }))}
            >
              {BILLING_FREQUENCIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-body-md text-on-surface">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))}
              className="h-4 w-4 rounded-xs border-outline-variant text-primary focus:ring-primary"
            />
            Aktif dan dapat dibuatkan tagihan
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Nonaktifkan jenis iuran?"
        description={`${deactivateTarget?.name ?? ''} tidak akan muncul saat membuat tagihan baru. Riwayat tagihan dan pembayaran tetap tersimpan.`}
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
