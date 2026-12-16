import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { Paginated, User } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { formatDate } from '../../lib/format';

const roleOptions = [
  { value: 'superadmin', label: 'Superadmin platform' },
  { value: 'support', label: 'Admin platform / support' },
];

export function PlatformUsersPage() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', platform_role: 'support', platform_active: 'true' });
  const [formError, setFormError] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<User>>({
    queryKey: ['platform-users', page],
    queryFn: async () => {
      const response = await api.get<Paginated<User>>('/platform/users', { params: { page, per_page: 20 } });

      return response.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        platform_role: form.platform_role,
        platform_active: form.platform_active === 'true',
        password: form.password || null,
      };

      if (editing) {
        const response = await api.put<{ message: string }>(`/platform/users/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ message: string }>('/platform/users', {
        ...payload,
        email: form.email,
        password: form.password,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['platform-users'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Pengguna Platform"
        description="Kelola akun superadmin dan admin platform/support. Role support hanya dapat melihat data operasional tanpa mengubah konfigurasi atau transaksi."
        actions={
          <Button
            icon="person_add"
            onClick={() => {
              setEditing(null);
              setForm({ name: '', email: '', password: '', platform_role: 'support', platform_active: 'true' });
              setFormError('');
              setFormOpen(true);
            }}
          >
            Tambah pengguna
          </Button>
        }
      />

      <section className="surface-card overflow-hidden">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon="admin_panel_settings" title="Belum ada akun platform" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Pengguna</th>
                    <th>Role platform</th>
                    <th>Status</th>
                    <th className="hidden sm:table-cell">Dibuat</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">
                            {user.name} {user.id === session?.user.id ? '· Anda' : ''}
                          </span>
                          <span className="text-body-sm text-on-surface-variant">{user.email}</span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={user.platform_role === 'superadmin' ? 'secondary' : 'neutral'}>
                          {user.platform_role_label ?? 'Superadmin platform'}
                        </Badge>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge tone={user.platform_active !== false ? 'success' : 'danger'}>
                            {user.platform_active !== false ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                          {user.mfa_enabled ? <Badge tone="primary">MFA aktif</Badge> : null}
                        </div>
                      </td>
                      <td className="hidden text-on-surface-variant sm:table-cell">{formatDate(user.created_at)}</td>
                      <td>
                        <div className="flex justify-end">
                          <IconButton
                            icon="edit"
                            label="Ubah pengguna platform"
                            onClick={() => {
                              setEditing(user);
                              setForm({
                                name: user.name,
                                email: user.email,
                                password: '',
                                platform_role: user.platform_role ?? 'superadmin',
                                platform_active: user.platform_active !== false ? 'true' : 'false',
                              });
                              setFormError('');
                              setFormOpen(true);
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.current_page} lastPage={data.last_page} total={data.total} from={data.from} to={data.to} onPageChange={setPage} />
          </>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Ubah pengguna platform' : 'Tambah pengguna platform'}
        description="Superadmin memiliki akses penuh. Role support hanya untuk bantuan operasional dan tidak dapat mengubah paket, order, atau pengaturan."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button icon="save" loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              Simpan
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {formError ? <InlineAlert tone="danger" icon="error">{formError}</InlineAlert> : null}
          <Input label="Nama lengkap" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
          <Input
            label="Email"
            type="email"
            value={form.email}
            onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
            disabled={Boolean(editing)}
            required
          />
          <Input
            label={editing ? 'Kata sandi baru (opsional)' : 'Kata sandi'}
            type="password"
            value={form.password}
            onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
            required={!editing}
            hint={editing ? 'Kosongkan jika tidak ingin mengganti kata sandi.' : 'Minimal 8 karakter.'}
          />
          <Select
            label="Role platform"
            value={form.platform_role}
            onChange={(event) => setForm((current) => ({ ...current, platform_role: event.target.value }))}
            options={roleOptions}
            required
          />
          <Select
            label="Status akun"
            value={form.platform_active}
            onChange={(event) => setForm((current) => ({ ...current, platform_active: event.target.value }))}
            options={[
              { value: 'true', label: 'Aktif' },
              { value: 'false', label: 'Nonaktif' },
            ]}
            required
          />
        </div>
      </Modal>
    </>
  );
}