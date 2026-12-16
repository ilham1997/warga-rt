import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, assetUrl } from '../../lib/api';
import type { AppSettings } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';

export function PlatformSettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [appName, setAppName] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [logo, setLogo] = useState<File | null>(null);
  const [loginBackground, setLoginBackground] = useState<File | null>(null);
  const [removeLoginBackground, setRemoveLoginBackground] = useState(false);
  const [gatewayEnabled, setGatewayEnabled] = useState('false');
  const [gatewayProvider, setGatewayProvider] = useState('manual');
  const [gatewayMerchant, setGatewayMerchant] = useState('');
  const [gatewayKey, setGatewayKey] = useState('');
  const [gatewayWebhookToken, setGatewayWebhookToken] = useState('');
  const [formError, setFormError] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery<AppSettings>({
    queryKey: ['platform-settings'],
    queryFn: async () => {
      const response = await api.get<{ data: AppSettings }>('/platform/settings');

      return response.data.data;
    },
  });

  useEffect(() => {
    if (data) {
      setAppName(data.app_name);
      setAppDescription(data.app_description);
      setLoginBackground(null);
      setRemoveLoginBackground(false);
      setGatewayEnabled(data.payment_gateway_enabled ? 'true' : 'false');
      setGatewayProvider(data.payment_gateway_provider ?? 'manual');
      setGatewayMerchant(data.payment_gateway_merchant_id ?? '');
      setGatewayKey('');
      setGatewayWebhookToken('');
    }
  }, [data]);

  const previewUrl = useMemo(() => (logo ? URL.createObjectURL(logo) : assetUrl(data?.logo_url ?? null)), [logo, data?.logo_url]);
  const loginBackgroundPreview = useMemo(
    () =>
      loginBackground
        ? URL.createObjectURL(loginBackground)
        : removeLoginBackground
          ? null
          : assetUrl(data?.login_background_url ?? null),
    [loginBackground, removeLoginBackground, data?.login_background_url],
  );

  useEffect(() => {
    return () => {
      if (logo && previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [logo, previewUrl]);

  useEffect(() => {
    return () => {
      if (loginBackground && loginBackgroundPreview) {
        URL.revokeObjectURL(loginBackgroundPreview);
      }
    };
  }, [loginBackground, loginBackgroundPreview]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('app_name', appName);
      formData.append('app_description', appDescription);
      formData.append('payment_gateway_enabled', gatewayEnabled === 'true' ? '1' : '0');
      formData.append('payment_gateway_provider', gatewayProvider);
      formData.append('payment_gateway_merchant_id', gatewayMerchant);

      if (gatewayKey.trim() !== '') {
        formData.append('payment_gateway_server_key', gatewayKey);
      }

      if (gatewayWebhookToken.trim() !== '') {
        formData.append('payment_gateway_webhook_token', gatewayWebhookToken);
      }

      if (logo) {
        formData.append('logo', logo);
      }

      if (loginBackground) {
        formData.append('login_background', loginBackground);
      }

      if (removeLoginBackground) {
        formData.append('clear_login_background', '1');
      }

      const response = await api.post<{ data: AppSettings; message: string }>('/platform/settings', formData);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setLogo(null);
      setLoginBackground(null);
      setRemoveLoginBackground(false);
      setGatewayKey('');
      setGatewayWebhookToken('');
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['platform-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['public-settings'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  if (isLoading) {
    return <LoadingState label="Memuat pengaturan aplikasi…" />;
  }

  if (isError || !data) {
    return <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Pengaturan Aplikasi"
        description="Atur nama, deskripsi, dan logo aplikasi yang tampil pada web serta layar masuk aplikasi mobile."
      />

      <div className="grid gap-gutter-lg lg:grid-cols-[1.3fr_1fr]">
        <form
          className="surface-card flex flex-col gap-gutter-lg p-gutter-lg"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            saveMutation.mutate();
          }}
        >
          {formError ? <InlineAlert tone="danger" icon="error">{formError}</InlineAlert> : null}

          <Input
            label="Nama aplikasi"
            value={appName}
            onChange={(event) => setAppName(event.target.value)}
            required
            maxLength={120}
            hint="Nama ini tampil di sidebar, halaman masuk, dan aplikasi mobile."
          />

          <Textarea
            label="Deskripsi aplikasi"
            value={appDescription}
            onChange={(event) => setAppDescription(event.target.value)}
            maxLength={1000}
            hint="Deskripsi singkat yang tampil pada layar masuk mobile."
          />

          <div className="flex flex-col gap-2">
            <span className="text-label-sm text-on-surface-variant">Logo aplikasi</span>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded border border-dashed border-outline-variant bg-surface-container-low px-gutter-lg py-8 text-center transition-colors hover:border-primary">
              <Icon name="upload" className="text-[1.5rem] text-primary" />
              <span className="text-body-md text-on-surface">{logo ? logo.name : 'Pilih berkas logo'}</span>
              <span className="text-body-sm text-on-surface-variant">PNG, JPG, atau WebP. Maksimal 2 MB.</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => setLogo(event.target.files?.[0] ?? null)}
              />
            </label>
            {logo ? (
              <button type="button" className="w-fit text-label-sm text-error hover:underline" onClick={() => setLogo(null)}>
                Batalkan pilihan logo baru
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-label-sm text-on-surface-variant">Background halaman login</span>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded border border-dashed border-outline-variant bg-surface-container-low text-center transition-colors hover:border-primary">
              {loginBackgroundPreview ? (
                <img src={loginBackgroundPreview} alt="Pratinjau background login" className="h-36 w-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-2 px-gutter-lg py-8">
                  <Icon name="image" className="text-[1.5rem] text-primary" />
                  <span className="text-body-md text-on-surface">{loginBackground ? loginBackground.name : 'Pilih gambar background'}</span>
                  <span className="text-body-sm text-on-surface-variant">PNG, JPG, atau WebP. Maksimal 4 MB.</span>
                </span>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => {
                  setLoginBackground(event.target.files?.[0] ?? null);
                  setRemoveLoginBackground(false);
                }}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body-sm text-on-surface-variant">
                Tampil di panel kiri halaman login. Disarankan gambar lanskap atau potret dengan area tengah tidak terlalu ramai.
              </span>
              {loginBackgroundPreview || data.login_background_url ? (
                <button
                  type="button"
                  className="w-fit text-label-sm text-error hover:underline"
                  onClick={() => {
                    setLoginBackground(null);
                    setRemoveLoginBackground(true);
                  }}
                >
                  Hapus background
                </button>
              ) : null}
            </div>
          </div>

          <div className="border-t border-outline-variant pt-gutter-lg">
            <h2 className="mb-1 text-title-md text-on-surface">Payment gateway</h2>
            <p className="mb-4 text-body-sm text-on-surface-variant">
              Konfigurasi kanal pembayaran paket. Mode manual tetap memakai verifikasi order oleh superadmin.
            </p>
            <div className="grid gap-gutter-md sm:grid-cols-2">
              <Select
                label="Status gateway"
                value={gatewayEnabled}
                onChange={(event) => setGatewayEnabled(event.target.value)}
                options={[
                  { value: 'false', label: 'Nonaktif (manual)' },
                  { value: 'true', label: 'Aktif' },
                ]}
              />
              <Select
                label="Provider"
                value={gatewayProvider}
                onChange={(event) => setGatewayProvider(event.target.value)}
                options={[
                  { value: 'manual', label: 'Manual' },
                  { value: 'wijayapay', label: 'WijayaPay (QRIS)' },
                  { value: 'midtrans', label: 'Midtrans' },
                  { value: 'xendit', label: 'Xendit' },
                ]}
              />
              <Input
                label="Kode merchant / client ID"
                value={gatewayMerchant}
                onChange={(event) => setGatewayMerchant(event.target.value)}
                placeholder="Untuk WijayaPay: code_merchant"
              />
              <Input
                label="API key / server key"
                type="password"
                value={gatewayKey}
                onChange={(event) => setGatewayKey(event.target.value)}
                placeholder={data.payment_gateway_server_key_set ? 'Sudah tersimpan — isi hanya untuk mengganti' : 'Opsional'}
                hint="API key/server key terenkripsi dan tidak pernah ditampilkan kembali oleh API. Kosongkan jika tidak ingin mengganti."
              />
              <Input
                label="Webhook verification token (Xendit)"
                type="password"
                value={gatewayWebhookToken}
                onChange={(event) => setGatewayWebhookToken(event.target.value)}
                placeholder={data.payment_gateway_webhook_token_set ? 'Sudah tersimpan — isi hanya untuk mengganti' : 'Opsional'}
                hint="Hanya untuk Xendit (x-callback-token). WijayaPay memverifikasi signature MD5(code_merchant + api_key + ref_id) lewat header X-Signature."
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" icon="save" loading={saveMutation.isPending}>
              Simpan pengaturan
            </Button>
          </div>
        </form>

        <aside className="flex flex-col gap-gutter-md">
          <article className="surface-card p-gutter-lg">
            <h2 className="mb-3 text-title-md text-on-surface">Pratinjau branding</h2>
            <div className="flex flex-col items-center gap-3 rounded border border-outline-variant bg-surface-container-low p-gutter-lg text-center">
              {previewUrl ? (
                <img src={previewUrl} alt="Pratinjau logo" className="h-20 w-20 rounded object-contain" />
              ) : (
                <span className="inline-flex h-20 w-20 items-center justify-center rounded bg-primary text-on-primary">
                  <Icon name="home_work" className="text-[2rem]" filled />
                </span>
              )}
              <div>
                <p className="font-headline text-title-lg text-on-surface">{appName || 'Nama aplikasi'}</p>
                <p className="mt-1 text-body-sm text-on-surface-variant">{appDescription || 'Deskripsi aplikasi'}</p>
              </div>
            </div>
          </article>

          <article className="surface-card p-gutter-lg text-body-sm text-on-surface-variant">
            <h2 className="mb-2 flex items-center gap-2 text-title-md text-on-surface">
              <Icon name="info" className="text-primary" />
              Catatan penerapan
            </h2>
            <ul className="flex list-disc flex-col gap-2 pl-4">
              <li>Logo disimpan pada penyimpanan privat dan disajikan melalui endpoint aplikasi.</li>
              <li>Perubahan nama/deskripsi tampil setelah aplikasi memuat ulang pengaturan.</li>
              <li>Gunakan logo persegi atau horizontal dengan latar transparan agar tampil rapi.</li>
            </ul>
          </article>
        </aside>
      </div>
    </>
  );
}
