import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import type { Paginated, Plan } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { MoneyInput } from '../../components/ui/MoneyInput';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface PriceRow {
  purchase_type: string;
  billing_interval: string;
  price: string;
  duration_days: string;
  is_active: boolean;
}

interface FeatureRow {
  feature_key: string;
  value: string;
}

interface PlanForm {
  name: string;
  code: string;
  description: string;
  is_active: boolean;
  prices: PriceRow[];
  features: FeatureRow[];
}

const defaultFeatures: FeatureRow[] = [
  { feature_key: 'max_households', value: '200' },
  { feature_key: 'max_residents', value: '800' },
  { feature_key: 'max_users', value: '3' },
  { feature_key: 'modules', value: 'households,residents,contributions,social' },
  { feature_key: 'data_export', value: 'false' },
  { feature_key: 'advanced_reports', value: 'false' },
  { feature_key: 'custom_branding', value: 'false' },
  { feature_key: 'support_level', value: 'email' },
  { feature_key: 'storage_limit_mb', value: '500' },
];

const emptyForm: PlanForm = {
  name: '',
  code: '',
  description: '',
  is_active: true,
  prices: [{ purchase_type: 'subscription', billing_interval: 'monthly', price: '49000', duration_days: '30', is_active: true }],
  features: defaultFeatures,
};

export function PlatformPlansPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [form, setForm] = useState<PlanForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState<Plan | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<Plan>>({
    queryKey: ['platform-plans', page],
    queryFn: async () => {
      const response = await api.get<Paginated<Plan>>('/platform/plans', { params: { page, per_page: 20 } });

      return response.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        code: form.code,
        description: form.description || null,
        is_active: form.is_active,
        prices: form.prices.map((price) => ({
          purchase_type: price.purchase_type,
          billing_interval: price.purchase_type === 'subscription' ? price.billing_interval || null : price.purchase_type === 'lifetime' ? 'one_time' : null,
          price: Number(price.price),
          currency: 'IDR',
          duration_days: price.duration_days ? Number(price.duration_days) : null,
          is_active: price.is_active,
        })),
        features: form.features.filter((feature) => feature.feature_key.trim() !== ''),
      };

      if (editing) {
        const response = await api.put<{ message: string }>(`/platform/plans/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ message: string }>('/platform/plans', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['platform-plans'] });
      void queryClient.invalidateQueries({ queryKey: ['public-plans'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (plan: Plan) => {
      const response = await api.delete<{ message: string }>(`/platform/plans/${plan.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-plans'] });
      void queryClient.invalidateQueries({ queryKey: ['public-plans'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, prices: emptyForm.prices.map((price) => ({ ...price })), features: defaultFeatures.map((feature) => ({ ...feature })) });
    setFormError('');
    setFormOpen(true);
  }

  function openEdit(plan: Plan) {
    setEditing(plan);
    setFormError('');
    setForm({
      name: plan.name,
      code: plan.code,
      description: plan.description ?? '',
      is_active: plan.is_active,
      prices: plan.prices.map((price) => ({
        purchase_type: price.purchase_type,
        billing_interval: price.billing_interval ?? '',
        price: String(price.price),
        duration_days: price.duration_days !== null ? String(price.duration_days) : '',
        is_active: price.is_active,
      })),
      features: plan.features_list?.map((feature) => ({ feature_key: feature.feature_key, value: feature.value })) ?? Object.entries(plan.features ?? {}).map(([feature_key, value]) => ({ feature_key, value })),
    });
    setFormOpen(true);
  }

  function updatePrice(index: number, field: keyof PriceRow, value: string | boolean) {
    setForm((current) => ({
      ...current,
      prices: current.prices.map((price, priceIndex) => (priceIndex === index ? { ...price, [field]: value } : price)),
    }));
  }

  function updateFeature(index: number, field: keyof FeatureRow, value: string) {
    setForm((current) => ({
      ...current,
      features: current.features.map((feature, featureIndex) => (featureIndex === index ? { ...feature, [field]: value } : feature)),
    }));
  }

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Paket & Fitur"
        description="Paket komersial dipisahkan dari status tenant. Fitur dan batas disimpan sebagai konfigurasi yang dapat berubah."
        actions={<Button icon="add" onClick={openCreate}>Buat paket</Button>}
      />

      <section className="surface-card overflow-hidden">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <p className="px-gutter-lg py-10 text-center text-body-sm text-on-surface-variant">Belum ada paket.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Paket</th>
                    <th>Harga</th>
                    <th className="hidden md:table-cell">Fitur utama</th>
                    <th>Langganan</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((plan) => (
                    <tr key={plan.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{plan.name}</span>
                          <span className="font-mono text-[11px] text-on-surface-variant">{plan.code}</span>
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col gap-0.5 text-body-sm">
                          {plan.prices.map((price) => (
                            <span key={price.id} className="text-on-surface">
                              {formatCurrency(price.price)}
                              <span className="text-on-surface-variant">
                                {' '}
                                · {price.purchase_type === 'lifetime' ? 'lifetime' : price.purchase_type === 'trial' ? 'trial' : price.billing_interval}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="hidden md:table-cell">
                        <div className="flex max-w-[280px] flex-wrap gap-1">
                          {Object.entries(plan.features ?? {}).slice(0, 4).map(([key, value]) => (
                            <Badge key={key} tone="neutral">
                              {key.replace('max_', '').replaceAll('_', ' ')}: {value}
                            </Badge>
                          ))}
                          {Object.keys(plan.features ?? {}).length > 4 ? (
                            <Badge tone="neutral">+{Object.keys(plan.features).length - 4}</Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="text-on-surface-variant">{plan.subscriptions_count ?? 0}</td>
                      <td>
                        <Badge tone={plan.is_active ? 'success' : 'neutral'}>{plan.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <IconButton icon="edit" label="Ubah paket" onClick={() => openEdit(plan)} />
                          {plan.is_active ? <IconButton icon="block" label="Nonaktifkan paket" onClick={() => setDeactivateTarget(plan)} /> : null}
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
        title={editing ? 'Ubah paket' : 'Buat paket'}
        description="Harga, model pembelian, dan fitur dapat diubah. Order lama tetap menyimpan referensi harga yang dibeli."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button loading={saveMutation.isPending} icon="save" onClick={() => saveMutation.mutate()}>
              Simpan paket
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-lg">
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}

          <section className="grid gap-gutter-md sm:grid-cols-2">
            <Input label="Nama paket" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
            <Input label="Kode" value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value }))} required hint="Huruf kecil, unik. Contoh: starter, pro." />
            <Textarea label="Deskripsi" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} rows={2} containerClassName="sm:col-span-2" />
            <label className="flex items-center gap-2 text-body-md text-on-surface">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))}
                className="h-4 w-4 rounded-xs border-outline-variant text-primary"
              />
              Paket aktif dan tampil di halaman harga
            </label>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="text-title-md text-on-surface">Harga</h3>
                <p className="text-body-sm text-on-surface-variant">Dukung langganan bulanan/tahunan, lifetime, atau trial.</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon="add"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    prices: [...current.prices, { purchase_type: 'subscription', billing_interval: 'monthly', price: '0', duration_days: '30', is_active: true }],
                  }))
                }
              >
                Tambah harga
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {form.prices.map((price, index) => (
                <div key={index} className="grid gap-2 rounded border border-outline-variant bg-surface-container-low p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                  <Select
                    label="Model"
                    value={price.purchase_type}
                    onChange={(event) => updatePrice(index, 'purchase_type', event.target.value)}
                  >
                    <option value="subscription">Langganan</option>
                    <option value="lifetime">Jual lepas</option>
                    <option value="trial">Trial</option>
                  </Select>
                  <Select
                    label="Interval"
                    value={price.billing_interval}
                    onChange={(event) => updatePrice(index, 'billing_interval', event.target.value)}
                    disabled={price.purchase_type !== 'subscription'}
                  >
                    <option value="">Sekali</option>
                    <option value="monthly">Bulanan</option>
                    <option value="yearly">Tahunan</option>
                  </Select>
                  <MoneyInput
                    label="Harga"
                    value={price.price}
                    onChange={(value) => updatePrice(index, 'price', value)}
                  />
                  <Input
                    label="Durasi (hari)"
                    type="number"
                    min={1}
                    value={price.duration_days}
                    onChange={(event) => updatePrice(index, 'duration_days', event.target.value)}
                  />
                  <div className="flex items-end pb-1">
                    <IconButton icon="delete" label="Hapus harga" onClick={() => setForm((current) => ({ ...current, prices: current.prices.filter((_, priceIndex) => priceIndex !== index) }))} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="text-title-md text-on-surface">Fitur & batas</h3>
                <p className="text-body-sm text-on-surface-variant">Nilai berupa angka, teks, atau boolean (true/false).</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon="add"
                onClick={() => setForm((current) => ({ ...current, features: [...current.features, { feature_key: '', value: '' }] }))}
              >
                Tambah fitur
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              {form.features.map((feature, index) => (
                <div key={index} className="grid gap-2 rounded border border-outline-variant bg-surface-container-low p-3 sm:grid-cols-[1fr_1.5fr_auto]">
                  <Input
                    label="Kunci fitur"
                    value={feature.feature_key}
                    onChange={(event) => updateFeature(index, 'feature_key', event.target.value)}
                    placeholder="max_households"
                  />
                  <Input
                    label="Nilai"
                    value={feature.value}
                    onChange={(event) => updateFeature(index, 'value', event.target.value)}
                    placeholder="200"
                  />
                  <div className="flex items-end pb-1">
                    <IconButton icon="delete" label="Hapus fitur" onClick={() => setForm((current) => ({ ...current, features: current.features.filter((_, featureIndex) => featureIndex !== index) }))} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Nonaktifkan paket?"
        description={`${deactivateTarget?.name ?? ''} tidak akan dapat dipilih pada pendaftaran baru. Tenant dan order lama tidak terpengaruh.`}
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

