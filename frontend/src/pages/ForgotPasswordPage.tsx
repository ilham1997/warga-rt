import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, apiErrorMessage } from '../lib/api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { InlineAlert } from '../components/ui/Feedback';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const response = await api.post<{ message: string }>('/auth/forgot-password', { email });
      setMessage(response.data.message);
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
          Kembali ke masuk
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-gutter-lg py-gutter-xl">
        <div className="w-full max-w-md">
          <div className="mb-6 flex flex-col gap-1.5">
            <h1 className="font-headline text-headline-lg-mobile text-on-surface">Lupa kata sandi?</h1>
            <p className="text-body-md text-on-surface-variant">
              Masukkan email akun Anda. Jika terdaftar, kami mengirim tautan untuk mengatur ulang kata sandi.
            </p>
          </div>

          {message ? (
            <div className="mb-4">
              <InlineAlert tone="success" icon="mark_email_read">
                {message} Periksa email dan folder spam. Tautan memiliki masa berlaku terbatas.
              </InlineAlert>
            </div>
          ) : null}

          {error ? (
            <div className="mb-4">
              <InlineAlert tone="danger" icon="error">
                {error}
              </InlineAlert>
            </div>
          ) : null}

          <form onSubmit={submit} className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
            <Input
              label="Email akun"
              type="email"
              icon="mail"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <Button type="submit" size="lg" loading={loading} iconRight="send">
              Kirim tautan reset
            </Button>
          </form>

          <p className="mt-4 text-center text-body-sm text-on-surface-variant">
            Pada lingkungan demo, email dikirim ke log Laravel (<span className="font-mono text-mono-md">storage/logs/laravel.log</span>).
          </p>
        </div>
      </main>
    </div>
  );
}
