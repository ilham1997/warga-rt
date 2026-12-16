import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../lib/api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { InlineAlert } from '../components/ui/Feedback';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') ?? '';
  const emailParam = searchParams.get('email') ?? '';
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (password !== confirmation) {
      setError('Konfirmasi kata sandi belum sama.');
      return;
    }

    setLoading(true);

    try {
      const response = await api.post<{ message: string }>('/auth/reset-password', {
        token,
        email: emailParam,
        password,
        password_confirmation: confirmation,
      });
      setSuccess(response.data.message);
      window.setTimeout(() => navigate('/login', { replace: true }), 1800);
    } catch (exception) {
      setError(apiErrorMessage(exception));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="flex items-center justify-between px-gutter-lg py-gutter-md">
        <Link to="/" className="inline-flex items-center gap-gutter-sm text-on-surface">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded bg-primary text-on-primary">
            <span className="material-symbols-outlined text-[1.1rem]">home_work</span>
          </span>
          <span className="font-title text-title-md">WargaRT</span>
        </Link>
        <Link to="/login" className="text-label-lg text-primary hover:underline">
          Masuk
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-gutter-lg py-gutter-xl">
        <div className="w-full max-w-md">
          <div className="mb-6 flex flex-col gap-1.5">
            <h1 className="font-headline text-headline-lg-mobile text-on-surface">Atur ulang kata sandi</h1>
            <p className="text-body-md text-on-surface-variant">
              Buat kata sandi baru untuk akun <strong className="text-on-surface">{emailParam || 'Anda'}</strong>.
            </p>
          </div>

          {!token || !emailParam ? (
            <InlineAlert tone="danger" icon="link_off">
              Tautan tidak lengkap. Buka kembali tautan dari email atau minta tautan baru dari halaman lupa kata sandi.
            </InlineAlert>
          ) : success ? (
            <InlineAlert tone="success" icon="check_circle">
              {success} Mengalihkan ke halaman masuk…
            </InlineAlert>
          ) : (
            <form onSubmit={submit} className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
              {error ? (
                <InlineAlert tone="danger" icon="error">
                  {error}
                </InlineAlert>
              ) : null}
              <Input
                label="Kata sandi baru"
                type="password"
                icon="lock"
                autoComplete="new-password"
                hint="Minimal 8 karakter."
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <Input
                label="Ulangi kata sandi baru"
                type="password"
                icon="lock"
                autoComplete="new-password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                required
              />
              <Button type="submit" size="lg" loading={loading} icon="lock_reset">
                Simpan kata sandi baru
              </Button>
            </form>
          )}

          <p className="mt-4 text-center text-body-sm text-on-surface-variant">
            <Link to="/forgot-password" className="text-primary hover:underline">
              Minta tautan reset baru
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
