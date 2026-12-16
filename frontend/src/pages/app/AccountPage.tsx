import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ROLE_LABELS } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { InlineAlert } from '../../components/ui/Feedback';
import { Avatar } from '../../components/ui/StatCard';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';

export function AccountPage() {
  const { session, refresh, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({
    name: session?.user.name ?? '',
    email: session?.user.email ?? '',
  });
  const [profileError, setProfileError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [password, setPassword] = useState({
    current_password: '',
    password: '',
    password_confirmation: '',
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; qr_data_uri: string; otpauth_url: string } | null>(null);
  const [mfaOtp, setMfaOtp] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[]>([]);
  const [mfaError, setMfaError] = useState('');
  const [mfaLoading, setMfaLoading] = useState(false);
  const [disableForm, setDisableForm] = useState({ password: '', otp: '' });

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileError('');
    setProfileSaving(true);

    try {
      await api.put('/auth/profile', profile);
      await refresh();
      toast.showToast('Profil akun diperbarui.');
    } catch (exception) {
      setProfileError(apiErrorMessage(exception));
    } finally {
      setProfileSaving(false);
    }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError('');

    if (password.password !== password.password_confirmation) {
      setPasswordError('Konfirmasi kata sandi baru belum sama.');
      return;
    }

    setPasswordSaving(true);

    try {
      const response = await api.put<{ message: string }>('/auth/password', password);
      toast.showToast(response.data.message);
      setPassword({ current_password: '', password: '', password_confirmation: '' });
    } catch (exception) {
      setPasswordError(apiErrorMessage(exception));
    } finally {
      setPasswordSaving(false);
    }
  };

  const startMfaSetup = async () => {
    setMfaError('');
    setMfaLoading(true);
    try {
      const response = await api.post<{ secret: string; qr_data_uri: string; otpauth_url: string }>('/auth/mfa/setup');
      setMfaSetup(response.data);
      setMfaOtp('');
    } catch (exception) {
      setMfaError(apiErrorMessage(exception));
    } finally {
      setMfaLoading(false);
    }
  };

  const confirmMfa = async () => {
    setMfaError('');
    setMfaLoading(true);
    try {
      const response = await api.post<{ recovery_codes: string[]; message: string }>('/auth/mfa/confirm', { otp: mfaOtp });
      setMfaRecoveryCodes(response.data.recovery_codes);
      setMfaSetup(null);
      setMfaOtp('');
      toast.showToast(response.data.message);
      await refresh();
    } catch (exception) {
      setMfaError(apiErrorMessage(exception));
    } finally {
      setMfaLoading(false);
    }
  };

  const disableMfa = async () => {
    setMfaError('');
    setMfaLoading(true);
    try {
      const response = await api.post<{ message: string }>('/auth/mfa/disable', disableForm);
      toast.showToast(response.data.message);
      setDisableForm({ password: '', otp: '' });
      setMfaRecoveryCodes([]);
      await refresh();
    } catch (exception) {
      setMfaError(apiErrorMessage(exception));
    } finally {
      setMfaLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <>
      <PageHeader eyebrow="Akun" title="Pengaturan Akun" description="Kelola identitas login dan kata sandi akun Anda." />

      <div className="grid gap-gutter-lg lg:grid-cols-[320px_1fr]">
        <aside className="flex flex-col gap-gutter-md">
          <article className="surface-card flex flex-col items-center gap-2 p-gutter-lg text-center">
            <Avatar name={session?.user.name ?? '?'} size="lg" tone="primary" />
            <div className="flex flex-col">
              <span className="text-title-md text-on-surface">{session?.user.name}</span>
              <span className="text-body-sm text-on-surface-variant">{session?.user.email}</span>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {session?.context === 'platform' ? (
                <Badge tone="secondary">Superadmin platform</Badge>
              ) : (
                <>
                  <Badge tone="primary">{session?.membership ? ROLE_LABELS[session.membership.role] : 'Pengguna'}</Badge>
                  {session?.tenant ? <Badge tone="neutral">{session.tenant.name}</Badge> : null}
                </>
              )}
            </div>
          </article>

          <article className="surface-card p-gutter-lg">
            <h2 className="mb-2 text-title-md text-on-surface">Keamanan</h2>
            <p className="text-body-sm text-on-surface-variant">
              Gunakan kata sandi unik minimal 8 karakter. Jangan bagikan akun pengurus kepada pihak yang tidak berwenang.
              Mengganti kata sandi akan mengakhiri sesi lain yang aktif.
            </p>
            <Button variant="ghost" size="sm" className="mt-2 px-0" icon="logout" onClick={() => void handleLogout()}>
              Keluar dari akun
            </Button>
          </article>
        </aside>

        <div className="flex flex-col gap-gutter-lg">
          <form onSubmit={saveProfile} className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
            <div>
              <h2 className="text-title-md text-on-surface">Identitas akun</h2>
              <p className="text-body-sm text-on-surface-variant">Email digunakan untuk masuk ke aplikasi.</p>
            </div>
            {profileError ? (
              <InlineAlert tone="danger" icon="error">
                {profileError}
              </InlineAlert>
            ) : null}
            <div className="grid gap-gutter-md sm:grid-cols-2">
              <Input
                label="Nama lengkap"
                value={profile.name}
                onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))}
                required
              />
              <Input
                label="Email"
                type="email"
                value={profile.email}
                onChange={(event) => setProfile((current) => ({ ...current, email: event.target.value }))}
                required
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" icon="save" loading={profileSaving}>
                Simpan identitas
              </Button>
            </div>
          </form>

          <form onSubmit={savePassword} className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
            <div>
              <h2 className="text-title-md text-on-surface">Ganti kata sandi</h2>
              <p className="text-body-sm text-on-surface-variant">Diperlukan kata sandi saat ini untuk konfirmasi.</p>
            </div>
            {passwordError ? (
              <InlineAlert tone="danger" icon="error">
                {passwordError}
              </InlineAlert>
            ) : null}
            <div className="grid gap-gutter-md sm:grid-cols-2">
              <Input
                label="Kata sandi saat ini"
                type="password"
                value={password.current_password}
                onChange={(event) => setPassword((current) => ({ ...current, current_password: event.target.value }))}
                required
                containerClassName="sm:col-span-2 sm:max-w-sm"
              />
              <Input
                label="Kata sandi baru"
                type="password"
                hint="Minimal 8 karakter."
                value={password.password}
                onChange={(event) => setPassword((current) => ({ ...current, password: event.target.value }))}
                required
              />
              <Input
                label="Ulangi kata sandi baru"
                type="password"
                value={password.password_confirmation}
                onChange={(event) => setPassword((current) => ({ ...current, password_confirmation: event.target.value }))}
                required
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="secondary" icon="lock_reset" loading={passwordSaving}>
                Perbarui kata sandi
              </Button>
            </div>
          </form>

          <section className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-title-md text-on-surface">Autentikasi dua faktor (MFA)</h2>
                <p className="text-body-sm text-on-surface-variant">
                  Tambahkan lapisan keamanan dengan kode 6 digit dari aplikasi autentikator (Google Authenticator, Authy, dsb).
                </p>
              </div>
              <Badge tone={session?.user.mfa_enabled ? 'success' : 'neutral'}>
                {session?.user.mfa_enabled ? 'MFA Aktif' : 'MFA Belum Aktif'}
              </Badge>
            </div>

            {mfaError ? (
              <InlineAlert tone="danger" icon="error">
                {mfaError}
              </InlineAlert>
            ) : null}

            {mfaRecoveryCodes.length > 0 ? (
              <InlineAlert tone="warning" icon="key">
                Simpan recovery code ini di tempat aman. Kode ini hanya ditampilkan sekali:
                <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-mono-md sm:grid-cols-4">
                  {mfaRecoveryCodes.map((code) => (
                    <span key={code}>{code}</span>
                  ))}
                </div>
              </InlineAlert>
            ) : null}

            {session?.user.mfa_enabled ? (
              <div className="grid gap-gutter-md sm:grid-cols-2">
                <Input
                  label="Kata sandi saat ini"
                  type="password"
                  value={disableForm.password}
                  onChange={(event) => setDisableForm((current) => ({ ...current, password: event.target.value }))}
                  required
                />
                <Input
                  label="Kode MFA"
                  value={disableForm.otp}
                  onChange={(event) => setDisableForm((current) => ({ ...current, otp: event.target.value }))}
                  placeholder="6 digit / recovery code"
                  required
                />
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <Button variant="danger" icon="lock_open" loading={mfaLoading} onClick={() => void disableMfa()}>
                    Nonaktifkan MFA
                  </Button>
                  {session?.context === 'platform' ? (
                    <Button icon="admin_panel_settings" onClick={() => navigate('/platform')}>
                      Buka Konsol Platform
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : mfaSetup ? (
              <div className="grid gap-gutter-md sm:grid-cols-[200px_1fr]">
                <div className="flex flex-col items-center gap-2 rounded border border-outline-variant bg-white p-3">
                  <img src={mfaSetup.qr_data_uri} alt="QR MFA" className="h-44 w-44" />
                </div>
                <div className="flex flex-col gap-3">
                  <p className="text-body-sm text-on-surface-variant">
                    Pindai QR dengan aplikasi autentikator, lalu masukkan kode 6 digit. Jika tidak dapat memindai, gunakan
                    secret berikut:
                  </p>
                  <code className="rounded bg-surface-container-low px-2 py-1 font-mono text-mono-md text-on-surface break-all">
                    {mfaSetup.secret}
                  </code>
                  <Input
                    label="Kode MFA"
                    value={mfaOtp}
                    onChange={(event) => setMfaOtp(event.target.value)}
                    inputMode="numeric"
                    placeholder="6 digit kode"
                    required
                  />
                  <div className="flex gap-2">
                    <Button icon="check" loading={mfaLoading} onClick={() => void confirmMfa()}>
                      Aktifkan MFA
                    </Button>
                    <Button variant="secondary" onClick={() => setMfaSetup(null)}>
                      Batal
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <Button variant="secondary" icon="security" loading={mfaLoading} onClick={() => void startMfaSetup()}>
                Aktifkan MFA
              </Button>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
