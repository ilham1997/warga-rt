import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Lottie } from 'lottie-react';
import { api, assetUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { usePublicSettings } from '../lib/settings';
import { formatCurrency } from '../lib/format';
import type { Plan } from '../types';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { ctaAnimation, heroAnimation, trustBadgeAnimation, workflowAnimation } from '../assets/lottie/landingAnimations';

type BillingMode = 'subscription' | 'lifetime';
type Interval = 'monthly' | 'yearly';

const faqs = [
  {
    question: 'Apakah data RT lain dapat terlihat oleh RT kami?',
    answer:
      'Tidak. Setiap RT memiliki ruang kerja terisolasi. Setiap data operasional membawa tenant_id dan backend hanya menerima konteks tenant dari keanggotaan pengguna yang terverifikasi, bukan dari parameter request.',
  },
  {
    question: 'Apakah NIK dan nomor KK ditampilkan apa adanya?',
    answer:
      'Pada daftar umum, NIK dan nomor KK ditampilkan tersamarkan. Hanya peran yang membutuhkan yang dapat melihat data penuh. Ekspor berisi data lengkap tetap tercatat dalam audit aktivitas.',
  },
  {
    question: 'Apakah WargaRT menentukan penerima bantuan sosial?',
    answer:
      'Tidak. WargaRT adalah sistem pendataan internal RT. Data desil dan PKH dicatat beserta sumber dan tanggal verifikasi, bukan penetapan resmi kelayakan bantuan dari pemerintah.',
  },
  {
    question: 'Apa beda langganan dan jual lepas?',
    answer:
      'Langganan memberi hak pakai selama periode berbayar. Jual lepas memberi hak pakai permanen sesuai versi/fitur pada lisensi. Hosting, backup, pembaruan besar, dan dukungan dapat diatur terpisah sesuai kontrak.',
  },
  {
    question: 'Bisakah kami mengimpor data lama?',
    answer:
      'Bisa. Tersedia template CSV dan XLSX untuk KK dan warga. Sistem menampilkan pratinjau per baris, mendeteksi duplikasi NIK/nomor KK, memproses impor melalui antrean, dan tidak menggabungkan data konflik secara otomatis.',
  },
];

function planBenefits(plan: Plan): string[] {
  const features = plan.features ?? {};
  const benefits: string[] = [];

  if (features.max_households) {
    benefits.push(`${features.max_households} KK · ${features.max_residents ?? '—'} warga`);
  }
  if (features.max_users) {
    benefits.push(`${features.max_users} akun pengguna RT`);
  }

  benefits.push('Data KK, warga, iuran, desil, dan PKH');
  benefits.push(features.data_export === 'true' ? 'Impor & ekspor data CSV/XLSX' : 'Pencarian dan rekap dasar');

  if (features.advanced_reports === 'true') {
    benefits.push('Laporan lanjutan dan audit aktivitas');
  }

  if (features.support_level) {
    const supportLabels: Record<string, string> = {
      priority: 'Dukungan prioritas',
      email: 'Dukungan melalui email',
      community: 'Dukungan komunitas',
      best_effort: 'Dukungan best effort',
    };
    benefits.push(supportLabels[features.support_level] ?? `Dukungan ${features.support_level}`);
  }

  return benefits;
}

function PriceBlock({ plan, mode, interval }: { plan: Plan; mode: BillingMode; interval: Interval }) {
  const trialPrice = plan.prices.find((item) => item.purchase_type === 'trial');
  const price =
    mode === 'subscription'
      ? plan.prices.find((item) => item.purchase_type === 'subscription' && item.billing_interval === interval)
      : plan.prices.find((item) => item.purchase_type === 'lifetime');

  if (!price && !(mode === 'subscription' && trialPrice)) {
    return null;
  }

  const displayPrice = price?.price ?? trialPrice?.price ?? 0;
  const suffix =
    mode === 'subscription'
      ? price
        ? interval === 'monthly'
          ? '/bulan'
          : '/tahun'
        : '/14 hari'
      : 'sekali bayar';

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-end gap-1">
        <span className="font-body text-headline-md tabular-nums text-on-surface">{formatCurrency(displayPrice)}</span>
        <span className="pb-1 text-body-sm text-on-surface-variant">{suffix}</span>
      </div>
      <span className="text-body-sm text-on-surface-variant">
        {mode === 'subscription'
          ? price
            ? 'Dapat diperpanjang sesuai periode.'
            : 'Gratis 14 hari tanpa perpanjangan otomatis.'
          : 'Hak pakai permanen sesuai ketentuan lisensi.'}
      </span>
    </div>
  );
}

export function LandingPage() {
  const { session } = useAuth();
  const { data: settings } = usePublicSettings();
  const appName = settings?.app_name ?? 'WargaRT';
  const logoUrl = assetUrl(settings?.logo_url);
  const [mode, setMode] = useState<BillingMode>('subscription');
  const [interval, setInterval] = useState<Interval>('monthly');

  const { data: plans = [], isLoading } = useQuery<Plan[]>({
    queryKey: ['public-plans'],
    queryFn: async () => {
      const response = await api.get<{ data: Plan[] }>('/plans');

      return response.data.data;
    },
  });

  const shownPlans = useMemo(
    () =>
      plans.filter((plan) =>
        mode === 'subscription'
          ? plan.prices.some((price) => ['subscription', 'trial'].includes(price.purchase_type))
          : plan.prices.some((price) => price.purchase_type === 'lifetime'),
      ),
    [plans, mode],
  );

  const appLink = session ? (session.context === 'platform' ? '/platform' : '/app') : null;
  const trialPlan = plans.find((plan) => plan.code === 'trial');

  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-40 border-b border-outline-variant bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-gutter-lg px-gutter-lg">
          <a href="#atas" className="flex items-center gap-gutter-sm text-on-surface">
            <span className={`inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded ${logoUrl ? '' : 'bg-primary text-on-primary'}`}>
              {logoUrl ? (
                <img src={logoUrl} alt={appName} className="h-full w-full object-contain" />
              ) : (
                <Icon name="home_work" className="text-[1.25rem]" filled />
              )}
            </span>
            <span className="font-title text-title-md tracking-tight">{appName}</span>
          </a>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-gutter-xl lg:flex">
            <a href="#perbandingan" className="text-label-lg text-on-surface-variant transition-colors hover:text-primary">
              Perbandingan
            </a>
            <a href="#alur" className="text-label-lg text-on-surface-variant transition-colors hover:text-primary">
              Alur kerja
            </a>
            <a href="#paket" className="text-label-lg text-on-surface-variant transition-colors hover:text-primary">
              Paket harga
            </a>
            <a href="#faq" className="text-label-lg text-on-surface-variant transition-colors hover:text-primary">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-gutter-sm">
            {appLink ? (
              <Link to={appLink}>
                <Button icon="arrow_forward" iconRight="chevron_right">
                  Buka aplikasi
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:block">
                  <Button variant="secondary">Masuk</Button>
                </Link>
                <Link to="/register?plan=trial&purchase=trial">
                  <Button>Coba gratis</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="atas">
        <section className="relative overflow-hidden border-b border-outline-variant">
          <div
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{
              backgroundImage:
                'radial-gradient(circle at 15% 10%, rgba(219,234,254,0.9), transparent 40%), radial-gradient(circle at 85% 20%, rgba(255,219,202,0.55), transparent 35%)',
            }}
          />
          <div className="relative mx-auto flex max-w-6xl flex-col gap-section-sm px-gutter-lg pb-16 pt-section-sm lg:flex-row lg:items-center lg:gap-gutter-xl lg:pt-section-lg">
            <div className="flex max-w-2xl flex-col items-start gap-gutter-lg">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-lowest px-gutter-md py-1 text-label-sm text-primary">
                <Icon name="verified_user" className="text-[1rem]" />
                Ruang kerja terisolasi per RT · Selaras UU PDP
              </span>

              <div className="flex flex-col gap-gutter-md">
                <h1 className="text-balance font-headline text-display-lg-mobile text-on-surface sm:text-display-lg">
                  Pendataan warga dan iuran RT, <em className="text-primary">tertib</em> dari satu ruang kerja.
                </h1>
                <p className="max-w-xl text-body-lg text-on-surface-variant">
                  Kelola Kartu Keluarga, anggota warga, tagihan iuran bulanan, hingga catatan sosial berizin khusus dalam
                  satu sistem yang nyaman dipakai petugas dari ponsel saat berkunjung ke rumah warga.
                </p>
              </div>

              <div className="flex flex-col gap-gutter-sm sm:flex-row">
                <Link to="/register?plan=trial&purchase=trial">
                  <Button size="lg" icon="arrow_forward" iconRight="trending_flat" className="w-full sm:w-auto">
                    Mulai uji coba gratis
                  </Button>
                </Link>
                <a href="#paket">
                  <Button size="lg" variant="secondary" className="w-full sm:w-auto">
                    Lihat paket harga
                  </Button>
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-sm text-body-sm text-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check_circle" className="text-[1rem] text-success" /> 14 hari tanpa biaya
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check_circle" className="text-[1rem] text-success" /> Tanpa kartu kredit
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check_circle" className="text-[1rem] text-success" /> Data siap diekspor
                </span>
              </div>
            </div>

            <div className="relative w-full max-w-xl lg:max-w-[540px]">
              <div className="absolute -left-4 top-6 hidden h-24 w-24 rounded-full bg-secondary-container/70 blur-2xl lg:block" />
              <div className="pointer-events-none absolute -right-3 -top-7 z-10 w-20 sm:-right-4 sm:w-28">
                <Lottie src={heroAnimation} autoplay loop className="h-20 w-20 sm:h-28 sm:w-28" aria-hidden="true" />
              </div>
              <div className="relative overflow-hidden rounded-lg border border-outline-variant bg-surface-container-lowest shadow-panel">
                <div className="flex items-center justify-between border-b border-outline-variant bg-surface-container-low px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-error/50" />
                    <span className="h-2.5 w-2.5 rounded-full bg-warning/50" />
                    <span className="h-2.5 w-2.5 rounded-full bg-success/50" />
                  </div>
                  <span className="font-mono text-[11px] text-on-surface-variant">wargart.id/app</span>
                  <Icon name="lock" className="text-[0.95rem] text-outline" />
                </div>
                <div className="flex">
                  <div className="hidden w-36 shrink-0 border-r border-outline-variant bg-surface-container-low p-3 sm:block">
                    <div className="mb-4 flex items-center gap-1.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded bg-primary text-on-primary">
                        <Icon name="home_work" className="text-[0.8rem]" />
                      </span>
                      <span className="text-[11px] font-semibold text-on-surface">RT 05 / RW 03</span>
                    </div>
                    {[
                      ['Dashboard', 'dashboard'],
                      ['Data KK', 'family_restroom'],
                      ['Iuran', 'payments'],
                      ['Data sosial', 'volunteer_activism'],
                    ].map(([label, icon], index) => (
                      <div
                        key={label}
                        className={`mb-1 flex items-center gap-1.5 rounded px-2 py-1.5 text-[10px] ${
                          index === 2 ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
                        }`}
                      >
                        <Icon name={icon} className="text-[0.9rem]" />
                        {label}
                      </div>
                    ))}
                  </div>
                  <div className="min-w-0 flex-1 p-4">
                    <div className="mb-3 flex items-end justify-between">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-secondary">Iuran Desember</p>
                        <p className="font-title text-lg font-semibold text-on-surface">Rp 6.325.000</p>
                      </div>
                      <span className="rounded-xs bg-success-container px-1.5 py-0.5 text-[10px] font-semibold text-on-success-container">
                        89% lunas
                      </span>
                    </div>
                    <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-container">
                      <div className="h-full w-[89%] rounded-full bg-success" />
                    </div>
                    <div className="overflow-hidden rounded border border-outline-variant">
                      <div className="grid grid-cols-[1fr_70px_58px] gap-1 border-b border-outline-variant bg-surface-container-low px-2 py-1.5 text-[9px] font-semibold uppercase tracking-wide text-on-surface-variant">
                        <span>Kepala keluarga</span>
                        <span>Tagihan</span>
                        <span>Status</span>
                      </div>
                      {[
                        ['Hendra Wijaya', 'Rp 50.000', 'Lunas', 'success'],
                        ['Siti Aminah', 'Rp 50.000', 'Sebagian', 'warning'],
                        ['Agus Pratama', 'Rp 50.000', 'Belum', 'danger'],
                      ].map(([name, amount, status, tone]) => (
                        <div key={name} className="grid grid-cols-[1fr_70px_58px] items-center gap-1 border-b border-outline-variant/60 px-2 py-1.5 text-[10px] last:border-0">
                          <span className="truncate font-medium text-on-surface">{name}</span>
                          <span className="font-mono text-[9px] tabular-nums text-on-surface-variant">{amount}</span>
                          <span
                            className={`w-fit rounded-xs px-1 py-0.5 text-[8px] font-semibold ${
                              tone === 'success'
                                ? 'bg-success-container text-on-success-container'
                                : tone === 'warning'
                                  ? 'bg-warning-container text-on-warning-container'
                                  : 'bg-error-container text-on-error-container'
                            }`}
                          >
                            {status}
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 flex items-center gap-1 text-[9px] text-on-surface-variant">
                      <Icon name="lock" className="text-[0.75rem]" />
                      NIK & nomor KK tersamarkan di daftar umum
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-outline-variant bg-surface-container-lowest">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-gutter-md px-gutter-lg py-gutter-lg md:grid-cols-4">
            {[
              ['Data terisolasi', 'Satu ruang kerja per RT', 'domain'],
              ['NIK & KK terlindungi', 'Masking dan akses berbasis peran', 'shield'],
              ['Audit perubahan', 'Jejak aktivitas penting', 'history'],
              ['Siap ekspor', 'Data warga tidak terkunci', 'download'],
            ].map(([title, description, icon]) => (
              <div key={title} className="flex items-start gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-container text-primary">
                  <Icon name={icon} className="text-[1.05rem]" />
                </span>
                <div className="flex flex-col">
                  <span className="text-label-lg text-on-surface">{title}</span>
                  <span className="text-body-sm text-on-surface-variant">{description}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="perbandingan" className="mx-auto max-w-6xl px-gutter-lg py-section-sm lg:py-section-lg">
          <div className="mb-10 flex flex-col items-center gap-gutter-sm text-center">
            <div className="h-20 w-20" aria-hidden="true">
              <Lottie src={trustBadgeAnimation} autoplay loop className="h-full w-full" />
            </div>
            <span className="text-label-sm uppercase tracking-[0.14em] text-secondary">Kenapa bukan spreadsheet?</span>
            <h2 className="max-w-2xl text-balance font-headline text-headline-lg-mobile text-on-surface lg:text-headline-lg">
              Buku dan spreadsheet tidak dirancang untuk data kependudukan.
            </h2>
            <p className="max-w-xl text-body-md text-on-surface-variant">
              WargaRT menyatukan KK, anggota keluarga, iuran, dan catatan sosial dengan aturan akses yang jelas.
            </p>
          </div>

          <div className="overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest">
            <div className="grid grid-cols-[1.4fr_1fr_1fr] border-b border-outline-variant bg-surface-container-low px-gutter-md py-3 text-label-sm text-on-surface-variant sm:px-gutter-lg">
              <span>Kebutuhan pengurus RT</span>
              <span className="flex items-center gap-1.5">
                <Icon name="description" className="text-[1rem]" /> Buku / spreadsheet
              </span>
              <span className="flex items-center gap-1.5 text-primary">
                <Icon name="home_work" className="text-[1rem]" /> WargaRT
              </span>
            </div>
            {[
              ['Mencari KK atau warga tanpa membuka banyak file', 'Rawan duplikat dan salah file', 'Pencarian nama, NIK, nomor KK'],
              ['Satu KK dengan banyak anggota keluarga', 'Baris berulang dan mudah tertukar', 'Relasi KK dan warga terstruktur'],
              ['Tagihan, cicilan, dan tunggakan iuran', 'Rumus manual, rawan selisih', 'Pembayaran tercatat, status terhitung'],
              ['Data desil dan PKH dengan sumber', 'Catatan tersebar, tanpa riwayat', 'Riwayat, sumber, dan tanggal verifikasi'],
              ['Akses berbeda per peran pengurus', 'Satu file bisa dibuka siapa saja', 'Peran, izin, dan audit perubahan'],
              ['Ekspor data dan laporan', 'Sulit dijaga versi terbarunya', 'CSV, rekap, dan audit ekspor'],
            ].map(([need, oldWay, newWay], index) => (
              <div
                key={need}
                className={`grid grid-cols-[1.4fr_1fr_1fr] items-start gap-gutter-sm px-gutter-md py-3.5 text-body-sm sm:px-gutter-lg ${
                  index % 2 === 0 ? 'bg-surface-container-lowest' : 'bg-surface-container-low/40'
                }`}
              >
                <span className="font-medium text-on-surface">{need}</span>
                <span className="flex items-start gap-1.5 text-on-surface-variant">
                  <Icon name="remove" className="mt-0.5 shrink-0 text-[0.95rem] text-error" />
                  {oldWay}
                </span>
                <span className="flex items-start gap-1.5 text-on-surface">
                  <Icon name="check" className="mt-0.5 shrink-0 text-[0.95rem] text-success" />
                  {newWay}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-body-sm text-on-surface-variant">
            WargaRT adalah sistem pendataan internal RT, bukan sistem resmi Dukcapil dan bukan penentu kelayakan bantuan
            sosial.
          </p>
        </section>

        <section id="alur" className="border-y border-outline-variant bg-surface-container-lowest">
          <div className="mx-auto max-w-6xl px-gutter-lg py-section-sm lg:py-section-lg">
            <div className="mb-10 flex flex-col items-center gap-gutter-sm text-center">
              <span className="text-label-sm uppercase tracking-[0.14em] text-secondary">Alur kerja</span>
              <h2 className="font-headline text-headline-lg-mobile text-on-surface lg:text-headline-lg">
                Dari buku ke ruang kerja yang tertata.
              </h2>
            </div>
            <div className="mx-auto mb-6 flex w-full max-w-[360px] justify-center sm:mb-8" aria-hidden="true">
              <Lottie src={workflowAnimation} autoplay loop className="h-28 w-full" />
            </div>
            <div className="grid gap-gutter-lg md:grid-cols-3">
              {[
                {
                  number: '01',
                  icon: 'add_home',
                  title: 'Buat ruang kerja RT',
                  description:
                    'Isi identitas RT, buat akun pemilik, dan mulai dari paket uji coba atau paket berbayar pilihan.',
                },
                {
                  number: '02',
                  icon: 'family_restroom',
                  title: 'Susun KK dan warga',
                  description:
                    'Masukkan nomor KK 16 digit, lalu tambahkan anggota keluarga. Tandai kepala keluarga dan lengkapi data tambahan RT.',
                },
                {
                  number: '03',
                  icon: 'monitoring',
                  title: 'Pantau iuran dan data sosial',
                  description:
                    'Buat tagihan per KK atau warga, catat cicilan, pantau tunggakan, dan rawat catatan desil/PKH dengan sumbernya.',
                },
              ].map((step) => (
                <article key={step.number} className="flex flex-col gap-gutter-sm rounded-md border border-outline-variant bg-surface p-gutter-lg">
                  <div className="flex items-center justify-between">
                    <span className="font-headline text-headline-lg text-secondary/80">{step.number}</span>
                    <span className="flex h-10 w-10 items-center justify-center rounded bg-primary text-on-primary">
                      <Icon name={step.icon} className="text-[1.3rem]" />
                    </span>
                  </div>
                  <h3 className="text-title-lg text-on-surface">{step.title}</h3>
                  <p className="text-body-sm text-on-surface-variant">{step.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="paket" className="mx-auto max-w-6xl px-gutter-lg py-section-sm lg:py-section-lg">
          <div className="mb-8 flex flex-col items-center gap-gutter-sm text-center">
            <div className="h-20 w-20" aria-hidden="true">
              <Lottie src={heroAnimation} autoplay loop className="h-full w-full" />
            </div>
            <span className="text-label-sm uppercase tracking-[0.14em] text-secondary">Paket harga</span>
            <h2 className="font-headline text-headline-lg-mobile text-on-surface lg:text-headline-lg">
              Pilih cara memiliki yang sesuai untuk RT Anda.
            </h2>
            <p className="max-w-xl text-body-md text-on-surface-variant">
              Langganan fleksibel atau jual lepas dengan hak pakai permanen. Hosting, backup, dan maintenance lanjutan
              diatur terpisah sesuai kontrak.
            </p>
          </div>

          <div className="mb-6 flex flex-col items-center justify-center gap-gutter-md sm:flex-row">
            <div className="inline-flex rounded border border-outline-variant bg-surface-container-lowest p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'subscription'}
                onClick={() => setMode('subscription')}
                className={`rounded px-gutter-md py-1.5 text-label-lg transition-colors ${
                  mode === 'subscription' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                Langganan
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'lifetime'}
                onClick={() => setMode('lifetime')}
                className={`rounded px-gutter-md py-1.5 text-label-lg transition-colors ${
                  mode === 'lifetime' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                Jual lepas
              </button>
            </div>
            {mode === 'subscription' ? (
              <div className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-lowest px-1 py-1">
                <button
                  type="button"
                  onClick={() => setInterval('monthly')}
                  className={`rounded-full px-3 py-1 text-label-sm ${interval === 'monthly' ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'}`}
                >
                  Bulanan
                </button>
                <button
                  type="button"
                  onClick={() => setInterval('yearly')}
                  className={`rounded-full px-3 py-1 text-label-sm ${interval === 'yearly' ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'}`}
                >
                  Tahunan · lebih hemat
                </button>
              </div>
            ) : null}
          </div>

          {isLoading ? (
            <div className="grid gap-gutter-md md:grid-cols-2">
              {[0, 1].map((item) => (
                <div key={item} className="h-80 animate-pulse rounded-md border border-outline-variant bg-surface-container-lowest" />
              ))}
            </div>
          ) : (
            <div className="grid gap-gutter-md md:grid-cols-2 xl:grid-cols-3">
              {shownPlans.map((plan) => {
                const isPopular = plan.code === 'pro' || plan.code === 'lifetime-pro';
                const isLifetime = mode === 'lifetime';
                const isTrial = plan.prices.some((price) => price.purchase_type === 'trial') && !isLifetime;
                const purchase = isTrial ? 'trial' : isLifetime ? 'lifetime' : 'subscription';

                return (
                  <article
                    key={plan.id}
                    className={`relative flex flex-col gap-gutter-md rounded-md border bg-surface-container-lowest p-gutter-lg ${
                      isPopular ? 'border-primary ring-1 ring-primary/20' : 'border-outline-variant'
                    }`}
                  >
                    {isPopular ? (
                      <span className="absolute -top-3 left-gutter-lg rounded-full bg-primary px-3 py-0.5 text-label-sm text-on-primary">
                        Paling sering dipilih
                      </span>
                    ) : null}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <span className="text-label-sm uppercase tracking-wide text-on-surface-variant">
                          {isTrial ? 'Trial 14 Hari' : isLifetime ? 'Jual Lepas' : 'Subscription'}
                        </span>
                        <div className="flex items-center gap-2">
                          <h3 className="text-title-lg text-on-surface">{plan.name}</h3>
                          {isLifetime ? <span className="rounded-xs bg-secondary-container px-1.5 py-0.5 text-[10px] font-semibold text-on-secondary-container">Lifetime</span> : null}
                        </div>
                        <p className="max-w-md text-body-sm text-on-surface-variant">{plan.description}</p>
                      </div>
                      <Icon name={isLifetime ? 'verified' : 'workspace_premium'} className="text-[1.5rem] text-secondary" />
                    </div>

                    <PriceBlock plan={plan} mode={mode} interval={interval} />

                    <div className="border-t border-outline-variant pt-gutter-md">
                      <ul className="flex flex-col gap-2">
                        {planBenefits(plan).map((benefit) => (
                          <li key={benefit} className="flex items-start gap-2 text-body-sm text-on-surface-variant">
                            <Icon name="check_circle" className="mt-0.5 shrink-0 text-[1rem] text-success" />
                            {benefit}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      to={`/register?plan=${plan.code}&purchase=${purchase}${purchase === 'subscription' ? `&interval=${interval}` : ''}`}
                      className="mt-auto"
                    >
                      <Button className="w-full" variant={isPopular ? 'primary' : 'secondary'} iconRight="arrow_forward">
                        {isTrial ? 'Mulai Trial Gratis' : `Pilih ${plan.name}`}
                      </Button>
                    </Link>
                  </article>
                );
              })}
            </div>
          )}

          <div className="mt-6 flex flex-col items-center gap-2 rounded-md border border-dashed border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md text-center">
            <p className="text-body-sm text-on-surface-variant">
              Belum yakin? Coba seluruh alur inti selama 14 hari dengan paket uji coba
              {trialPlan ? ` — sampai 30 KK dan 120 warga` : ''}.
            </p>
            <Link to="/register?plan=trial&purchase=trial">
              <Button variant="ghost" icon="rocket_launch">
                Mulai uji coba gratis
              </Button>
            </Link>
          </div>
        </section>

        <section className="border-y border-outline-variant bg-primary text-on-primary">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-gutter-lg px-gutter-lg py-gutter-xl md:flex-row md:items-center">
            <div className="max-w-2xl">
              <h2 className="font-headline text-headline-lg-mobile text-on-primary lg:text-headline-lg">
                Mulai rapikan data RT tanpa menunggu akhir tahun.
              </h2>
              <p className="mt-2 text-body-md text-on-primary-container">
                Satu ruang kerja untuk KK, warga, iuran, dan catatan sosial — dengan akses yang bisa Anda pertanggungjawabkan.
              </p>
            </div>
            <div className="flex flex-col items-center gap-gutter-md sm:flex-row">
              <div className="h-24 w-32 shrink-0" aria-hidden="true">
                <Lottie src={ctaAnimation} autoplay loop className="h-full w-full" />
              </div>
              <Link to="/register?plan=trial&purchase=trial">
                <Button variant="secondary" size="lg" iconRight="arrow_forward">
                  Coba gratis 14 hari
                </Button>
              </Link>
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-4xl px-gutter-lg py-section-sm lg:py-section-lg">
          <div className="mb-8 flex flex-col items-center gap-gutter-sm text-center">
            <div className="h-20 w-20" aria-hidden="true">
              <Lottie src={trustBadgeAnimation} autoplay loop className="h-full w-full" />
            </div>
            <span className="text-label-sm uppercase tracking-[0.14em] text-secondary">Pertanyaan umum</span>
            <h2 className="font-headline text-headline-lg-mobile text-on-surface lg:text-headline-lg">Hal yang perlu diketahui pengurus RT.</h2>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant rounded-md border border-outline-variant bg-surface-container-lowest">
            {faqs.map((faq) => (
              <details key={faq.question} className="group px-gutter-lg py-gutter-md">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-gutter-md text-title-md text-on-surface">
                  {faq.question}
                  <Icon name="expand_more" className="shrink-0 text-[1.2rem] text-on-surface-variant transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2.5 text-body-sm text-on-surface-variant">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-lowest">
        <div className="mx-auto flex max-w-6xl flex-col gap-gutter-md px-gutter-lg py-gutter-xl">
          <div className="flex flex-col justify-between gap-gutter-md sm:flex-row sm:items-center">
            <div className="flex items-center gap-gutter-sm">
              <span className={`inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded ${logoUrl ? '' : 'bg-primary text-on-primary'}`}>
                {logoUrl ? (
                  <img src={logoUrl} alt={appName} className="h-full w-full object-contain" />
                ) : (
                  <Icon name="home_work" className="text-[1.1rem]" />
                )}
              </span>
              <span className="font-title text-title-md">{appName}</span>
            </div>
            <div className="flex flex-wrap gap-gutter-md text-label-sm text-on-surface-variant">
              <Link to="/login" className="hover:text-primary">
                Masuk
              </Link>
              <Link to="/register?plan=trial&purchase=trial" className="hover:text-primary">
                Coba gratis
              </Link>
              <a href="#paket" className="hover:text-primary">
                Paket
              </a>
              <a href="#faq" className="hover:text-primary">
                FAQ
              </a>
            </div>
          </div>
          <p className="max-w-3xl text-body-sm text-on-surface-variant">
            WargaRT adalah sistem pendataan internal RT. Bukan sistem resmi Dukcapil, bukan penetapan penerima bantuan
            sosial. Data pribadi diproses dengan prinsip minimisasi, pembatasan akses, dan audit sesuai UU No. 27 Tahun
            2022 tentang Pelindungan Data Pribadi.
          </p>
          <p className="text-label-sm text-outline">© {new Date().getFullYear()} WargaRT - PT SAHABAT EDU DIGITAL</p>
        </div>
      </footer>
    </div>
  );
}
