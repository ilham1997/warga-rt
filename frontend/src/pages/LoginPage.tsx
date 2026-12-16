import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lottie } from 'lottie-react';
import { useAuth } from '../lib/auth';
import { apiErrorMessage, assetUrl } from '../lib/api';
import { usePublicSettings } from '../lib/settings';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Icon } from '../components/ui/Icon';
import { InlineAlert } from '../components/ui/Feedback';
import { ctaAnimation, heroAnimation, loginSecurityAnimation } from '../assets/lottie/landingAnimations';

const demoAccounts = [
  { label: 'Ketua RT', email: 'ketua@wargart.id', role: 'owner' },
  { label: 'Bendahara', email: 'bendahara@wargart.id', role: 'treasurer' },
  { label: 'Petugas', email: 'petugas@wargart.id', role: 'data_officer' },
  { label: 'Superadmin', email: 'superadmin@wargart.id', role: 'platform' },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { data: settings } = usePublicSettings();
  const appName = settings?.app_name ?? 'WargaRT';
  const logoUrl = assetUrl(settings?.logo_url);
  const loginBackgroundUrl = assetUrl(settings?.login_background_url);
  const [email, setEmail] = useState('ketua@wargart.id');
  const [password, setPassword] = useState('password');
  const [otp, setOtp] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const session = await login({ email, password, otp: otp.trim() || undefined });
      navigate(
        session.context === 'platform'
          ? session.user.mfa_enabled
            ? '/platform'
            : '/platform/account'
          : session.membership?.role === 'resident'
            ? '/app/portal'
            : '/app',
        { replace: true },
      );
    } catch (exception) {
      const message = apiErrorMessage(exception);
      setError(message);
      if (message.toLowerCase().includes('mfa') || message.toLowerCase().includes('autentikator')) {
        setMfaRequired(true);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-dvh min-h-0 overflow-hidden bg-surface">
      <aside className="relative hidden h-full w-[44%] shrink-0 flex-col justify-between overflow-hidden bg-primary p-gutter-xl text-on-primary lg:flex">
        {loginBackgroundUrl ? (
          <>
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url("${loginBackgroundUrl}")` }}
              aria-hidden="true"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/95 via-primary/80 to-primary/65" aria-hidden="true" />
          </>
        ) : null}
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'radial-gradient(circle at 80% 10%, rgba(220,252,231,0.35), transparent 40%), radial-gradient(circle at 10% 90%, rgba(254,249,195,0.22), transparent 45%)',
          }}
        />
        <div className="pointer-events-none absolute right-5 top-5 z-10 h-24 w-24 opacity-85" aria-hidden="true">
          <Lottie src={ctaAnimation} autoplay loop className="h-full w-full" />
        </div>
        <Link to="/" className="relative flex items-center gap-gutter-sm">
          <span className={`inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded ${logoUrl ? '' : 'bg-white/15'}`}>
            {logoUrl ? (
              <img src={logoUrl} alt={appName} className="h-full w-full object-contain" />
            ) : (
              <Icon name="home_work" className="text-[1.25rem]" filled />
            )}
          </span>
          <span className="font-title text-title-md">{appName}</span>
        </Link>

        <div className="relative flex max-w-md flex-col gap-gutter-md">
          <span className="text-label-sm uppercase tracking-[0.16em] text-on-primary-container">Ruang kerja pengurus RT</span>
          <h1 className="font-title text-[32px] font-bold leading-[1.15] tracking-[-0.02em] text-on-primary lg:text-[38px]">
            Data warga yang tertata dimulai dari satu ruang kerja yang tepat.
          </h1>
          <p className="text-body-md text-on-primary-container">
            {settings?.app_description ??
              'Masuk untuk mengelola KK, warga, iuran, dan catatan sosial RT Anda. Akses dibatasi sesuai peran dan seluruh data operasional terikat ke tenant RT.'}
          </p>
          <div className="mt-gutter-md flex flex-col gap-2.5">
            {[
              ['lock', 'Data antar-RT terisolasi'],
              ['visibility_off', 'NIK dan nomor KK tersamarkan'],
              ['history', 'Perubahan penting tercatat'],
            ].map(([icon, label]) => (
              <span key={label} className="inline-flex items-center gap-2 text-body-sm text-on-primary-container">
                <Icon name={icon} className="text-[1.05rem]" />
                {label}
              </span>
            ))}
          </div>

          <div className="pointer-events-none -mb-2 mt-1 flex items-center gap-2" aria-hidden="true">
            <div className="w-32 sm:w-36">
              <Lottie src={loginSecurityAnimation} autoplay loop className="h-24 w-full sm:h-28" />
            </div>
          </div>
        </div>

        <p className="relative max-w-sm text-body-sm text-on-primary-container/80">
          WargaRT adalah sistem pendataan internal RT, bukan sistem resmi Dukcapil atau penentu kelayakan bantuan sosial.
        </p>
      </aside>

      <main className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center justify-between px-gutter-lg py-3 lg:px-gutter-xl">
          <Link to="/" className="inline-flex items-center gap-gutter-sm text-on-surface lg:hidden">
            <span className={`inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded ${logoUrl ? '' : 'bg-primary text-on-primary'}`}>
              {logoUrl ? (
                <img src={logoUrl} alt={appName} className="h-full w-full object-contain" />
              ) : (
                <Icon name="home_work" className="text-[1.1rem]" />
              )}
            </span>
            <span className="font-title text-title-md">{appName}</span>
          </Link>
          <div className="ml-auto flex items-center gap-gutter-sm text-body-sm text-on-surface-variant">
            Belum punya akun?
            <Link to="/register?plan=trial&purchase=trial" className="font-semibold text-primary hover:underline">
              Coba gratis
            </Link>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto overscroll-contain px-gutter-lg py-gutter-md">
          <div className="w-full max-w-md">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <h2 className="font-headline text-headline-lg-mobile text-on-surface">Masuk ke {appName}</h2>
                <p className="text-body-md text-on-surface-variant">Gunakan akun pengurus RT atau akun platform.</p>
              </div>
              <div className="h-16 w-16 shrink-0" aria-hidden="true">
                <Lottie src={heroAnimation} autoplay loop className="h-full w-full" />
              </div>
            </div>

            {error ? (
              <div className="mb-4">
                <InlineAlert tone="danger" icon="error">
                  {error}
                </InlineAlert>
              </div>
            ) : null}

            <form onSubmit={submit} className="flex flex-col gap-gutter-md">
              <Input
                label="Email"
                type="email"
                icon="mail"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <Input
                label="Kata sandi"
                type="password"
                icon="lock"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              {mfaRequired ? (
                <Input
                  label="Kode MFA"
                  icon="verified_user"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(event) => setOtp(event.target.value)}
                  placeholder="6 digit kode autentikator"
                  hint="Masukkan kode dari aplikasi autentikator atau recovery code."
                  required
                />
              ) : null}
              <div className="flex justify-end">
                <Link to="/forgot-password" className="text-label-sm text-primary hover:underline">
                  Lupa kata sandi?
                </Link>
              </div>
              <Button type="submit" size="lg" loading={loading} iconRight="arrow_forward">
                Masuk
              </Button>
            </form>

            <div className="mt-5 rounded-md border border-outline-variant bg-surface-container-lowest p-gutter-md">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-label-sm text-on-surface-variant">Akun demo</span>
                <span className="text-label-sm font-normal text-outline">Kata sandi: password</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {demoAccounts.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() => {
                      setEmail(account.email);
                      setPassword('password');
                      setOtp('');
                      setMfaRequired(false);
                      setError('');
                    }}
                    className={`flex flex-col items-start rounded border px-2.5 py-2 text-left transition-colors ${
                      email === account.email
                        ? 'border-primary bg-on-primary-container/50'
                        : 'border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low'
                    }`}
                  >
                    <span className="text-label-lg text-on-surface">{account.label}</span>
                    <span className="truncate text-xs text-on-surface-variant">{account.email}</span>
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-4 text-center text-body-sm text-on-surface-variant">
              Dengan masuk, Anda menyetujui pemrosesan data sesuai kebutuhan operasional RT. Jangan bagikan kredensial
              pengurus kepada pihak yang tidak berwenang.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
