import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../lib/api';
import { useAuth, type RegisterPayload } from '../lib/auth';
import { formatCurrency } from '../lib/format';
import type { Plan } from '../types';
import { Button } from '../components/ui/Button';
import { Input, Checkbox } from '../components/ui/Input';
import { RegionFields } from '../components/ui/RegionFields';
import { Icon } from '../components/ui/Icon';
import { InlineAlert } from '../components/ui/Feedback';

type PurchaseType = 'trial' | 'subscription' | 'lifetime';
type BillingInterval = 'monthly' | 'yearly';

const initialForm = {
  tenant_name: '',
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
  owner_name: '',
  email: '',
  password: '',
  password_confirmation: '',
};

function purchaseTypeForPlan(plan: Plan | undefined, requestedPurchase?: string | null): PurchaseType {
  if (!plan) {
    return 'trial';
  }

  const hasLifetime = plan.prices.some((price) => price.purchase_type === 'lifetime' && price.is_active !== false);
  const hasSubscription = plan.prices.some((price) => price.purchase_type === 'subscription' && price.is_active !== false);

  if (requestedPurchase === 'subscription' && hasSubscription) {
    return 'subscription';
  }

  if (requestedPurchase === 'lifetime' && hasLifetime) {
    return 'lifetime';
  }

  if (hasLifetime) {
    return 'lifetime';
  }

  if (hasSubscription) {
    return 'subscription';
  }

  return 'trial';
}

function intervalFromParams(params: URLSearchParams): BillingInterval {
  const requested = params.get('interval') ?? params.get('billing') ?? params.get('billing_interval');

  return requested === 'yearly' ? 'yearly' : 'monthly';
}

function displayPrice(plan: Plan | undefined, interval: BillingInterval): { amount: string; suffix: string } {
  if (!plan) {
    return { amount: '—', suffix: '' };
  }

  const subscription =
    plan.prices.find((price) => price.purchase_type === 'subscription' && price.billing_interval === interval && price.is_active !== false) ??
    plan.prices.find((price) => price.purchase_type === 'subscription' && price.billing_interval === 'monthly' && price.is_active !== false) ??
    plan.prices.find((price) => price.purchase_type === 'subscription' && price.is_active !== false);

  if (subscription) {
    return {
      amount: formatCurrency(subscription.price),
      suffix: subscription.billing_interval === 'yearly' ? '/tahun' : '/bulan',
    };
  }

  const lifetime = plan.prices.find((price) => price.purchase_type === 'lifetime' && price.is_active !== false);

  if (lifetime) {
    return { amount: formatCurrency(lifetime.price), suffix: 'sekali bayar' };
  }

  return { amount: 'Gratis', suffix: '14 hari' };
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [planCode, setPlanCode] = useState(searchParams.get('plan') ?? 'trial');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>(() => intervalFromParams(searchParams));
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);

  const { data: plans = [] } = useQuery<Plan[]>({
    queryKey: ['public-plans'],
    queryFn: async () => {
      const response = await api.get<{ data: Plan[] }>('/plans');

      return response.data.data;
    },
  });

  const selectedPlan = useMemo(() => plans.find((plan) => plan.code === planCode), [plans, planCode]);
  const requestedPurchase = searchParams.get('purchase');
  const purchaseType = purchaseTypeForPlan(selectedPlan, requestedPurchase);
  const price = displayPrice(selectedPlan, billingInterval);
  const subscriptionPrices =
    selectedPlan?.prices.filter((item) => item.purchase_type === 'subscription' && item.is_active !== false) ?? [];
  const monthlyPrice = subscriptionPrices.find((item) => item.billing_interval === 'monthly');
  const yearlyPrice = subscriptionPrices.find((item) => item.billing_interval === 'yearly');

  useEffect(() => {
    if (plans.length > 0 && !plans.some((plan) => plan.code === planCode)) {
      setPlanCode(plans[0].code);
    }
  }, [plans, planCode]);

  useEffect(() => {
    const requested = searchParams.get('plan');

    if (requested && plans.some((plan) => plan.code === requested)) {
      setPlanCode(requested);
    }
  }, [searchParams, plans]);

  useEffect(() => {
    const requested = searchParams.get('interval') ?? searchParams.get('billing') ?? searchParams.get('billing_interval');

    if (requested === 'yearly' || requested === 'monthly') {
      setBillingInterval(requested);
    }
  }, [searchParams]);

  const setField = (field: keyof typeof initialForm) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (form.password !== form.password_confirmation) {
      setError('Konfirmasi kata sandi belum sama.');
      return;
    }

    if (!selectedPlan) {
      setError('Pilih paket terlebih dahulu.');
      return;
    }

    if (!privacyAccepted) {
      setError('Anda harus menyetujui kebijakan privasi dan penggunaan data.');
      return;
    }

    setLoading(true);

    try {
      const payload: RegisterPayload = {
        ...form,
        postal_code: form.postal_code || undefined,
        secretariat_address: form.secretariat_address || undefined,
        head_name: form.head_name || undefined,
        contact_phone: form.contact_phone || undefined,
        plan_code: selectedPlan.code,
        purchase_type: purchaseType,
        billing_interval: purchaseType === 'subscription' ? billingInterval : undefined,
        privacy_accepted: privacyAccepted,
      };

      await register(payload);
      navigate('/app', { replace: true });
    } catch (exception) {
      setError(apiErrorMessage(exception));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-outline-variant bg-surface-container-lowest">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-gutter-lg">
          <Link to="/" className="flex items-center gap-gutter-sm text-on-surface">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded bg-primary text-on-primary">
              <Icon name="home_work" className="text-[1.25rem]" filled />
            </span>
            <span className="font-title text-title-md">WargaRT</span>
          </Link>
          <div className="flex items-center gap-gutter-sm text-body-sm text-on-surface-variant">
            Sudah punya akun?
            <Link to="/login" className="font-semibold text-primary hover:underline">
              Masuk
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-gutter-xl px-gutter-lg py-gutter-xl lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase tracking-[0.14em] text-secondary">Pendaftaran tenant RT</span>
            <h1 className="font-headline text-headline-lg-mobile text-on-surface lg:text-headline-lg">
              Buat ruang kerja RT Anda.
            </h1>
            <p className="max-w-2xl text-body-md text-on-surface-variant">
              Satu tenant merepresentasikan satu RT. Data, akun, konfigurasi, dan laporan tidak dapat diakses oleh RT
              lain.
            </p>
          </div>

          {error ? (
            <InlineAlert tone="danger" icon="error">
              {error}
            </InlineAlert>
          ) : null}

          <section className="surface-card p-gutter-lg">
            <div className="mb-4 flex flex-col gap-1">
              <h2 className="text-title-md text-on-surface">1. Pilih paket</h2>
              <p className="text-body-sm text-on-surface-variant">
                Anda dapat memilih uji coba gratis atau langsung berlangganan/jual lepas.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {plans.map((plan) => {
                const planPrice = displayPrice(plan, billingInterval);
                const active = plan.code === planCode;

                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setPlanCode(plan.code)}
                    className={`flex flex-col gap-1 rounded border p-3 text-left transition-colors ${
                      active
                        ? 'border-primary bg-on-primary-container/40 ring-1 ring-primary/20'
                        : 'border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-label-lg text-on-surface">{plan.name}</span>
                      {active ? <Icon name="check_circle" className="text-[1.1rem] text-primary" filled /> : null}
                    </span>
                    <span className="font-body text-title-md tabular-nums text-on-surface">
                      {planPrice.amount}
                      <span className="ml-1 text-body-sm font-normal text-on-surface-variant">{planPrice.suffix}</span>
                    </span>
                    <span className="text-body-sm text-on-surface-variant">
                      {plan.features.max_households ?? '—'} KK · {plan.features.max_users ?? '—'} pengguna
                    </span>
                  </button>
                );
              })}
            </div>
            {selectedPlan && purchaseType === 'subscription' && (monthlyPrice || yearlyPrice) ? (
              <div className="mt-4 flex flex-col gap-3 rounded border border-outline-variant bg-surface-container-low p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-lg text-on-surface">Periode langganan</span>
                  <span className="text-body-sm text-on-surface-variant">
                    Pilih periode pembayaran untuk paket {selectedPlan.name}.
                  </span>
                </div>
                <div className="inline-flex w-fit items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest p-1" role="group" aria-label="Periode langganan">
                  {monthlyPrice ? (
                    <button
                      type="button"
                      onClick={() => setBillingInterval('monthly')}
                      aria-pressed={billingInterval === 'monthly'}
                      className={`rounded px-3 py-1.5 text-label-sm transition-colors ${
                        billingInterval === 'monthly'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:bg-surface-container-low'
                      }`}
                    >
                      Bulanan · {formatCurrency(monthlyPrice.price)}
                    </button>
                  ) : null}
                  {yearlyPrice ? (
                    <button
                      type="button"
                      onClick={() => setBillingInterval('yearly')}
                      aria-pressed={billingInterval === 'yearly'}
                      className={`rounded px-3 py-1.5 text-label-sm transition-colors ${
                        billingInterval === 'yearly'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:bg-surface-container-low'
                      }`}
                    >
                      Tahunan · {formatCurrency(yearlyPrice.price)}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>

          <form onSubmit={submit} className="flex flex-col gap-gutter-lg">
            <section className="surface-card p-gutter-lg">
              <div className="mb-4 flex flex-col gap-1">
                <h2 className="text-title-md text-on-surface">2. Identitas RT</h2>
                <p className="text-body-sm text-on-surface-variant">Nama wilayah, nomor RT/RW, dan alamat administrasi.</p>
              </div>
              <div className="grid gap-gutter-md sm:grid-cols-2">
                <Input
                  label="Nama RT / lingkungan"
                  placeholder="Contoh: RT 05 / RW 03 Sukamaju"
                  value={form.tenant_name}
                  onChange={setField('tenant_name')}
                  containerClassName="sm:col-span-2"
                  required
                />
                <Input label="Nomor RT" placeholder="05" value={form.rt_number} onChange={setField('rt_number')} required />
                <Input label="Nomor RW" placeholder="03" value={form.rw_number} onChange={setField('rw_number')} required />
                <div className="sm:col-span-2">
                  <RegionFields
                    value={{
                      province_code: form.province_code,
                      regency_code: form.regency_code,
                      district_code: form.district_code,
                      village_code: form.village_code,
                    }}
                    onChange={(region) => setForm((current) => ({ ...current, ...region }))}
                    heading="Wilayah administrasi"
                    description="Data provinsi, kabupaten/kota, kecamatan, dan desa/kelurahan mengikuti kode Kemendagri. Yang disimpan adalah kode wilayah beserta nama resminya."
                  />
                </div>
                <Input label="Kode pos" value={form.postal_code} onChange={setField('postal_code')} />
                <Input label="Nama ketua RT (opsional)" value={form.head_name} onChange={setField('head_name')} />
                <Input
                  label="Nomor kontak resmi (opsional)"
                  value={form.contact_phone}
                  onChange={setField('contact_phone')}
                />
                <Input
                  label="Alamat sekretariat (opsional)"
                  placeholder="Balai RW, jalan, nomor"
                  value={form.secretariat_address}
                  onChange={setField('secretariat_address')}
                  containerClassName="sm:col-span-2"
                />
              </div>
            </section>

            <section className="surface-card p-gutter-lg">
              <div className="mb-4 flex flex-col gap-1">
                <h2 className="text-title-md text-on-surface">3. Akun pemilik / ketua RT</h2>
                <p className="text-body-sm text-on-surface-variant">
                  Akun ini memiliki akses penuh ke ruang kerja RT dan dapat mengundang petugas.
                </p>
              </div>
              <div className="grid gap-gutter-md sm:grid-cols-2">
                <Input
                  label="Nama lengkap"
                  placeholder="Nama ketua RT / pemilik akun"
                  value={form.owner_name}
                  onChange={setField('owner_name')}
                  required
                />
                <Input
                  label="Email"
                  type="email"
                  icon="mail"
                  autoComplete="email"
                  value={form.email}
                  onChange={setField('email')}
                  required
                />
                <Input
                  label="Kata sandi"
                  type="password"
                  icon="lock"
                  autoComplete="new-password"
                  hint="Minimal 8 karakter."
                  value={form.password}
                  onChange={setField('password')}
                  required
                />
                <Input
                  label="Ulangi kata sandi"
                  type="password"
                  icon="lock"
                  autoComplete="new-password"
                  value={form.password_confirmation}
                  onChange={setField('password_confirmation')}
                  required
                />
              </div>
            </section>

            <InlineAlert tone="neutral" icon="info">
              {purchaseType === 'trial'
                ? 'Uji coba gratis 14 hari. Tidak perlu pembayaran sekarang.'
                : 'Setelah pendaftaran, status tenant menjadi menunggu pembayaran. Superadmin akan memverifikasi pembayaran untuk mengaktifkan ruang kerja RT.'}
            </InlineAlert>

            <Checkbox
              label="Saya menyetujui kebijakan privasi dan penggunaan data warga untuk administrasi internal RT."
              checked={privacyAccepted}
              onChange={(event) => setPrivacyAccepted(event.target.checked)}
            />
            <Link to="/privacy" target="_blank" className="w-fit text-label-sm text-primary hover:underline">
              Baca kebijakan privasi
            </Link>

            <div className="flex flex-col-reverse items-center justify-between gap-gutter-sm sm:flex-row">
              <Link to="/" className="text-label-lg text-on-surface-variant hover:text-primary">
                Kembali ke halaman utama
              </Link>
              <Button type="submit" size="lg" loading={loading} iconRight="arrow_forward" className="w-full sm:w-auto">
                Buat ruang kerja RT
              </Button>
            </div>
          </form>
        </div>

        <aside className="lg:sticky lg:top-8 lg:h-fit">
          <div className="surface-card overflow-hidden">
            <div className="border-b border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md">
              <span className="text-label-sm uppercase tracking-[0.12em] text-secondary">Ringkasan</span>
              <h2 className="mt-1 text-title-lg text-on-surface">{selectedPlan?.name ?? 'Pilih paket'}</h2>
              <p className="text-body-sm text-on-surface-variant">{selectedPlan?.description}</p>
            </div>
            <div className="flex flex-col gap-gutter-md p-gutter-lg">
              <div className="flex items-end justify-between gap-2">
                <span className="text-body-sm text-on-surface-variant">Biaya</span>
                <div className="text-right">
                  <span className="font-body text-title-lg tabular-nums text-on-surface">{price.amount}</span>
                  <p className="text-body-sm text-on-surface-variant">{price.suffix}</p>
                </div>
              </div>
              <div className="flex flex-col gap-2 border-t border-outline-variant pt-gutter-md text-body-sm">
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Model</span>
                  <span className="font-medium text-on-surface">
                    {purchaseType === 'subscription' ? 'Langganan' : purchaseType === 'lifetime' ? 'Jual lepas' : 'Uji coba'}
                  </span>
                </div>
                {purchaseType === 'subscription' ? (
                  <div className="flex items-center justify-between">
                    <span className="text-on-surface-variant">Periode</span>
                    <span className="font-medium text-on-surface">
                      {billingInterval === 'yearly' ? 'Tahunan' : 'Bulanan'}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Batas KK</span>
                  <span className="font-medium text-on-surface">{selectedPlan?.features.max_households ?? '—'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Batas warga</span>
                  <span className="font-medium text-on-surface">{selectedPlan?.features.max_residents ?? '—'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Akun pengguna</span>
                  <span className="font-medium text-on-surface">{selectedPlan?.features.max_users ?? '—'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Ekspor data</span>
                  <span className="font-medium text-on-surface">{selectedPlan?.features.data_export === 'true' ? 'Termasuk' : 'Tidak termasuk'}</span>
                </div>
              </div>
              <p className="border-t border-outline-variant pt-gutter-md text-[11px] leading-relaxed text-outline">
                Jual lepas tidak otomatis mencakup hosting, backup, pembaruan besar, dan dukungan selamanya. Ketentuan
                tersebut diatur eksplisit dalam kontrak/lisensi.
              </p>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
