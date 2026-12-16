import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button } from '../components/ui/Button';
import { Checkbox, Input } from '../components/ui/Input';
import { InlineAlert, LoadingState } from '../components/ui/Feedback';

interface InvitationInfo {
  email: string;
  tenant_name: string | null;
  role_labels: string[];
  expires_at: string;
}

export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const { login } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const invitationQuery = useQuery<InvitationInfo>({
    queryKey: ['invitation', token],
    queryFn: async () => {
      const response = await api.get<{ invitation: InvitationInfo }>(`/auth/invitations/${token}`);

      return response.data.invitation;
    },
    enabled: Boolean(token),
    retry: false,
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (password !== confirmation) {
      setError('Konfirmasi kata sandi belum sama.');
      return;
    }

    if (!privacyAccepted) {
      setError('Anda harus menyetujui kebijakan privasi dan penggunaan data.');
      return;
    }

    setLoading(true);

    try {
      const response = await api.post<{ email: string; message: string }>(`/auth/invitations/${token}/accept`, {
        password,
        password_confirmation: confirmation,
        privacy_accepted: privacyAccepted,
      });
      const session = await login({ email: response.data.email, password });
      navigate(session.membership?.role === 'resident' ? '/app/portal' : '/app', { replace: true });
    } catch (exception) {
      setError(apiErrorMessage(exception));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-gutter-md py-gutter-xl">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-gutter-lg block text-center font-headline text-headline-lg-mobile text-on-surface">
          WargaRT
        </Link>

        {!token ? (
          <InlineAlert tone="danger" icon="error">Tautan undangan tidak memiliki token.</InlineAlert>
        ) : invitationQuery.isLoading ? (
          <LoadingState label="Memeriksa undangan…" />
        ) : invitationQuery.isError || !invitationQuery.data ? (
          <InlineAlert tone="danger" icon="error">{apiErrorMessage(invitationQuery.error)}</InlineAlert>
        ) : (
          <form onSubmit={submit} className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
            <div>
              <h1 className="text-title-lg text-on-surface">Terima Undangan Pengurus RT</h1>
              <p className="mt-1 text-body-sm text-on-surface-variant">
                Anda diundang bergabung dengan <strong>{invitationQuery.data.tenant_name}</strong> sebagai{' '}
                {invitationQuery.data.role_labels.join(', ')}.
              </p>
            </div>
            <InlineAlert tone="neutral" icon="mail">
              Email undangan: <strong>{invitationQuery.data.email}</strong>
            </InlineAlert>
            {error ? <InlineAlert tone="danger" icon="error">{error}</InlineAlert> : null}
            <Input
              label="Buat kata sandi"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              hint="Minimal 8 karakter."
              required
            />
            <Input
              label="Ulangi kata sandi"
              type="password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
            />
            <Checkbox
              label="Saya menyetujui kebijakan privasi dan penggunaan data WargaRT"
              hint="Persetujuan dicatat bersama versi kebijakan, waktu, dan alamat IP."
              checked={privacyAccepted}
              onChange={(event) => setPrivacyAccepted(event.target.checked)}
            />
            <p className="text-body-sm text-on-surface-variant">
              Baca <Link to="/privacy" target="_blank" className="font-semibold text-primary hover:underline">Kebijakan Privasi</Link>{' '}
              sebelum mengaktifkan akun.
            </p>
            <Button type="submit" icon="check_circle" loading={loading}>
              Aktifkan akun
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}