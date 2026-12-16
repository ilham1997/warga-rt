import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, assetUrl } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import type { Tenant } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Textarea } from '../../components/ui/Input';
import { CoordinateFields } from '../../components/ui/CoordinateFields';
import { RegionFields } from '../../components/ui/RegionFields';
import { Badge } from '../../components/ui/Badge';
import { InlineAlert, LoadingState, ErrorState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';
import { useNavigate } from 'react-router-dom';

export function SettingsPage() {
  const { session, hasPermission, refresh } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const canManage = hasPermission('settings.manage');
  const canManageCoordinates = hasPermission('coordinates.manage');
  const canCustomBranding = session?.entitlement?.features?.custom_branding === 'true';
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoError, setLogoError] = useState('');
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    name: '',
    rt_number: '',
    rw_number: '',
    province_code: '',
    regency_code: '',
    district_code: '',
    village_code: '',
    postal_code: '',
    secretariat_address: '',
    head_name: '',
    contact_phone: '',
    latitude: '',
    longitude: '',
  });

  const { data, isLoading, isError, error, refetch } = useQuery<Tenant>({
    queryKey: ['tenant-profile'],
    queryFn: async () => {
      const response = await api.get<{ tenant: Tenant }>('/tenant/profile');

      return response.data.tenant;
    },
  });

  useEffect(() => {
    if (data) {
      setForm({
        name: data.name,
        rt_number: data.rt_number,
        rw_number: data.rw_number,
        province_code: data.province_code ?? '',
        regency_code: data.regency_code ?? '',
        district_code: data.district_code ?? '',
        village_code: data.village_code ?? '',
        postal_code: data.postal_code ?? '',
        secretariat_address: data.secretariat_address ?? '',
        head_name: data.head_name ?? '',
        contact_phone: data.contact_phone ?? '',
        latitude: data.latitude !== null ? String(data.latitude) : '',
        longitude: data.longitude !== null ? String(data.longitude) : '',
      });
    }
  }, [data]);

  const logoMutation = useMutation({
    mutationFn: async () => {
      if (!logoFile) {
        throw new Error('Pilih berkas logo terlebih dahulu.');
      }

      const formData = new FormData();
      formData.append('logo', logoFile);
      const response = await api.post<{ tenant: Tenant; message: string }>('/tenant/profile/logo', formData);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setLogoFile(null);
      setLogoError('');
      void queryClient.invalidateQueries({ queryKey: ['tenant-profile'] });
      void refresh();
    },
    onError: (exception) => setLogoError(apiErrorMessage(exception)),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const response = await api.put<{ tenant: Tenant; message: string }>('/tenant/profile', form);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['tenant-profile'] });
      void refresh();
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  if (isLoading) {
    return <LoadingState label="Memuat profil RT…" />;
  }

  if (isError || !data) {
    return <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  return (
    <>
      <PageHeader
        eyebrow="Pengaturan"
        title="Profil & Wilayah RT"
        description="Identitas wilayah, alamat sekretariat, dan kontak resmi. Perubahan dicatat dalam audit aktivitas."
        actions={
          <Badge tone={data.status === 'active' ? 'success' : data.status === 'trial' ? 'warning' : 'danger'}>
            {data.status_label}
          </Badge>
        }
      />

      <div className="grid gap-gutter-lg lg:grid-cols-[1fr_320px]">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saveMutation.mutate();
          }}
          className="flex flex-col gap-gutter-lg"
        >
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}

          {!canManage ? (
            <InlineAlert tone="neutral" icon="visibility">
              Anda dapat melihat profil RT, tetapi perubahan hanya dapat dilakukan pemilik/admin RT.
            </InlineAlert>
          ) : null}

          <section className="surface-card p-gutter-lg">
            <div className="mb-4 flex flex-col gap-1">
              <h2 className="text-title-md text-on-surface">Identitas wilayah</h2>
              <p className="text-body-sm text-on-surface-variant">Data ini tampil pada ruang kerja dan laporan.</p>
            </div>
            <div className="grid gap-gutter-md sm:grid-cols-2">
              <Input
                label="Nama RT / lingkungan"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                required
                disabled={!canManage}
                containerClassName="sm:col-span-2"
              />
              <Input
                label="Nomor RT"
                value={form.rt_number}
                onChange={(event) => setForm((current) => ({ ...current, rt_number: event.target.value }))}
                required
                disabled={!canManage}
              />
              <Input
                label="Nomor RW"
                value={form.rw_number}
                onChange={(event) => setForm((current) => ({ ...current, rw_number: event.target.value }))}
                required
                disabled={!canManage}
              />
              <div className="sm:col-span-2">
                <RegionFields
                  value={{
                    province_code: form.province_code,
                    regency_code: form.regency_code,
                    district_code: form.district_code,
                    village_code: form.village_code,
                  }}
                  onChange={(region) => setForm((current) => ({ ...current, ...region }))}
                  disabled={!canManage}
                  heading="Wilayah administrasi"
                  description="Wilayah mengikuti kode Kemendagri. Kode dan nama resmi disimpan pada profil RT."
                />
              </div>
              <Input
                label="Kode pos"
                value={form.postal_code}
                onChange={(event) => setForm((current) => ({ ...current, postal_code: event.target.value }))}
                disabled={!canManage}
              />
              <Input
                label="Nama ketua RT"
                value={form.head_name}
                onChange={(event) => setForm((current) => ({ ...current, head_name: event.target.value }))}
                disabled={!canManage}
              />
            </div>
          </section>

          <section className="surface-card p-gutter-lg">
            <div className="mb-4 flex flex-col gap-1">
              <h2 className="text-title-md text-on-surface">Sekretariat & kontak resmi</h2>
              <p className="text-body-sm text-on-surface-variant">Digunakan pada laporan dan komunikasi resmi RT.</p>
            </div>
            <div className="flex flex-col gap-gutter-md">
              <Textarea
                label="Alamat sekretariat (opsional)"
                rows={2}
                value={form.secretariat_address}
                onChange={(event) => setForm((current) => ({ ...current, secretariat_address: event.target.value }))}
                disabled={!canManage}
              />
              <Input
                label="Nomor kontak resmi (opsional)"
                value={form.contact_phone}
                onChange={(event) => setForm((current) => ({ ...current, contact_phone: event.target.value }))}
                disabled={!canManage}
                containerClassName="sm:max-w-sm"
              />
            </div>
          </section>

          <section className="surface-card p-gutter-lg">
            <div className="mb-4 flex flex-col gap-1">
              <h2 className="text-title-md text-on-surface">Logo / foto lingkungan RT</h2>
              <p className="text-body-sm text-on-surface-variant">
                Tampil sebagai identitas RT. Fitur ini tersedia pada paket dengan branding khusus.
              </p>
            </div>
            {logoError ? <InlineAlert tone="danger" icon="error">{logoError}</InlineAlert> : null}
            <div className="flex flex-wrap items-center gap-gutter-md">
              {assetUrl(data.logo_url ?? data.logo_path) ? (
                <img src={assetUrl(data.logo_url ?? data.logo_path) ?? ''} alt="Logo RT" className="h-20 w-20 rounded border border-outline-variant object-contain" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded border border-dashed border-outline-variant text-outline">
                  <Icon name="image" />
                </div>
              )}
              {canManage && canCustomBranding ? (
                <div className="flex flex-col gap-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="text-body-sm text-on-surface-variant"
                    onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon="upload"
                    loading={logoMutation.isPending}
                    disabled={!logoFile}
                    onClick={() => logoMutation.mutate()}
                  >
                    Unggah logo RT
                  </Button>
                </div>
              ) : (
                <p className="text-body-sm text-on-surface-variant">
                  {canCustomBranding ? 'Hanya pengguna dengan izin pengaturan yang dapat mengunggah.' : 'Paket saat ini tidak mencakup custom_branding.'}
                </p>
              )}
            </div>
          </section>

          <section className="surface-card p-gutter-lg">
            <div className="mb-4 flex flex-col gap-1">
              <h2 className="text-title-md text-on-surface">Titik koordinat sekretariat RT</h2>
              <p className="text-body-sm text-on-surface-variant">
                Titik ini tampil sebagai penanda biru pada menu Peta Warga, berbeda dari titik rumah KK.
              </p>
            </div>
            <CoordinateFields
              latitude={form.latitude}
              longitude={form.longitude}
              disabled={!canManageCoordinates}
              onChange={(latitude, longitude) => setForm((current) => ({ ...current, latitude, longitude }))}
            />
          </section>

          {canManage ? (
            <div className="flex justify-end">
              <Button type="submit" icon="save" loading={saveMutation.isPending}>
                Simpan perubahan
              </Button>
            </div>
          ) : null}
        </form>

        <aside className="flex flex-col gap-gutter-md">
          <article className="surface-card p-gutter-lg">
            <h2 className="mb-3 text-title-md text-on-surface">Ringkasan ruang kerja</h2>
            <div className="flex flex-col gap-2 text-body-sm">
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Kode slug</span>
                <span className="font-mono text-mono-md text-on-surface">{data.slug}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Status</span>
                <Badge tone={data.status === 'active' ? 'success' : data.status === 'trial' ? 'warning' : 'danger'}>
                  {data.status_label}
                </Badge>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Dibuat</span>
                <span className="text-on-surface">{formatDate(data.created_at)}</span>
              </div>
              {data.trial_ends_at ? (
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">Trial berakhir</span>
                  <span className="text-on-surface">{formatDate(data.trial_ends_at)}</span>
                </div>
              ) : null}
            </div>
          </article>

          <article className="surface-card p-gutter-lg">
            <h2 className="mb-2 text-title-md text-on-surface">Paket aktif</h2>
            <p className="text-body-sm text-on-surface-variant">
              {session?.entitlement?.plan ? (
                <>
                  Paket <strong className="text-on-surface">{session.entitlement.plan.name}</strong>
                  {session.entitlement.ends_at ? <> sampai {formatDate(session.entitlement.ends_at)}</> : ' · permanen'}
                </>
              ) : (
                'Belum ada paket aktif.'
              )}
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 px-0"
              iconRight="arrow_forward"
              onClick={() => navigate('/app/subscription')}
            >
              Lihat paket & langganan
            </Button>
          </article>

          <article className="surface-card flex gap-gutter-sm p-gutter-lg">
            <Icon name="shield_lock" className="mt-0.5 text-[1.3rem] text-primary" />
            <div className="flex flex-col gap-1">
              <h2 className="text-title-md text-on-surface">Privasi data warga</h2>
              <p className="text-body-sm text-on-surface-variant">
                Jangan memasukkan data yang tidak diperlukan. NIK/KK dan data sosial hanya untuk keperluan pendataan
                internal RT sesuai tugas pengurus.
              </p>
            </div>
          </article>
        </aside>
      </div>
    </>
  );
}
