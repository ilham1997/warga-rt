import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import type { Paginated, Quota, TenantMembership } from '../../types';
import { ROLE_LABELS, TENANT_ROLES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox, Input, Select } from '../../components/ui/Input';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/StatCard';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface UsersResponse extends Paginated<TenantMembership> {
  quotas: Record<string, Quota>;
}

export function UsersPage() {
  const { hasPermission, session } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TenantMembership | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'admin',
    roles: ['admin'] as string[],
    status: 'active',
    social_access: false,
  });
  const [deactivateTarget, setDeactivateTarget] = useState<TenantMembership | null>(null);
  const [credentials, setCredentials] = useState<{ email: string; name: string; invitation_url: string } | null>(null);

  const canManage = hasPermission('users.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<UsersResponse>({
    queryKey: ['tenant-users', page],
    queryFn: async () => {
      const response = await api.get<UsersResponse>('/tenant/users', { params: { page, per_page: 20 } });

      return response.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        const response = await api.put<{ message: string }>(`/tenant/users/${editing.id}`, {
          name: form.name,
          role: form.role,
          roles: form.roles,
          status: form.status,
          social_access: form.social_access,
          password: form.password || null,
        });

        return { ...response.data, email: form.email, name: form.name, invitation_url: null };
      }

      const response = await api.post<{
        message: string;
        invitation_url: string;
        expires_at: string;
      }>('/tenant/users', {
        name: form.name,
        email: form.email,
        password: form.password || null,
        role: form.role,
        roles: form.roles,
        social_access: form.social_access,
      });

      return { ...response.data, email: form.email, name: form.name };
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setFormError('');
      if (!editing && result.invitation_url) {
        setCredentials({ email: result.email, invitation_url: result.invitation_url, name: result.name });
      }
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant-users'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deactivateMutation = useMutation({
    mutationFn: async (membership: TenantMembership) => {
      const response = await api.delete<{ message: string }>(`/tenant/users/${membership.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeactivateTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant-users'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setForm({ name: '', email: '', password: '', role: 'admin', roles: ['admin'], status: 'active', social_access: false });
    setFormOpen(true);
  };

  const openEdit = (membership: TenantMembership) => {
    setEditing(membership);
    setFormError('');
    setForm({
      name: membership.user.name,
      email: membership.user.email,
      password: '',
      role: membership.role,
      roles: membership.roles ?? [membership.role],
      status: membership.status,
      social_access: membership.social_access,
    });
    setFormOpen(true);
  };

  const quota = data?.quotas?.users;

  return (
    <>
      <PageHeader
        eyebrow="Pengguna & hak akses"
        title="Akun Pengurus RT"
        description="Kelola akun petugas dan pembatasan peran. Akses data desil/PKH harus diberikan terpisah dari akses kependudukan umum."
        actions={
          canManage ? (
            <Button icon="person_add" onClick={openCreate}>
              Tambah pengguna
            </Button>
          ) : null
        }
      />

      {quota && quota.limit !== null ? (
        <InlineAlert tone={quota.used >= quota.limit ? 'warning' : 'neutral'} icon="group">
          Kuota pengguna paket: {quota.used} dari {quota.limit} akun digunakan. Batas dapat ditingkatkan melalui paket.
        </InlineAlert>
      ) : null}

      <section className="surface-card overflow-hidden">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon="manage_accounts" title="Belum ada pengguna" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Pengguna</th>
                    <th>Peran</th>
                    <th>Akses sosial</th>
                    <th>Status</th>
                    <th className="hidden sm:table-cell">Bergabung</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((membership) => {
                    const isOwner = membership.role === 'owner';
                    const isSelf = membership.user.id === session?.user.id;

                    return (
                      <tr key={membership.id}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={membership.user.name} size="sm" tone={isOwner ? 'secondary' : 'primary'} />
                            <div className="flex flex-col">
                              <span className="flex items-center gap-1.5 font-medium text-on-surface">
                                {membership.user.name}
                                {isSelf ? <Badge tone="neutral">Anda</Badge> : null}
                              </span>
                              <span className="text-body-sm text-on-surface-variant">{membership.user.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="text-on-surface-variant">{ROLE_LABELS[membership.role] ?? membership.role}</td>
                        <td>
                          <Badge tone={membership.social_access || isOwner ? 'success' : 'neutral'}>
                            {membership.social_access || isOwner ? 'Diberikan' : 'Tidak'}
                          </Badge>
                        </td>
                        <td>
                          <Badge tone={membership.status === 'active' ? 'success' : 'neutral'}>
                            {membership.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="hidden text-on-surface-variant sm:table-cell">{formatDate(membership.joined_at)}</td>
                        <td>
                          <div className="flex items-center justify-end gap-1">
                            {canManage && !isOwner ? (
                              <>
                                <IconButton icon="edit" label="Ubah pengguna" onClick={() => openEdit(membership)} />
                                {!isSelf && membership.status === 'active' ? (
                                  <IconButton icon="person_off" label="Nonaktifkan pengguna" onClick={() => setDeactivateTarget(membership)} />
                                ) : null}
                              </>
                            ) : (
                              <span className="text-body-sm text-outline">{isOwner ? 'Akun pemilik' : '—'}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.current_page}
              lastPage={data.last_page}
              total={data.total}
              from={data.from}
              to={data.to}
              onPageChange={setPage}
            />
          </>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Ubah pengguna' : 'Tambah pengguna RT'}
        description="Satu akun terhubung ke satu tenant pada versi ini. Kata sandi baru akan menggantikan sesi lama pengguna."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button loading={saveMutation.isPending} icon="save" onClick={() => saveMutation.mutate()}>
              Simpan
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}
          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Input
              label="Nama lengkap"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              required
            />
            <Input
              label="Email"
              type="email"
              icon="mail"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              disabled={Boolean(editing)}
              hint={editing ? 'Email tidak dapat diubah dari menu ini.' : 'Jika email sudah terdaftar, akun akan dihubungkan ke RT.'}
              required
            />
            <Select
              label="Peran"
              value={form.role}
              onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))}
            >
              {TENANT_ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </Select>
            <div className="flex flex-col gap-2">
              <span className="text-label-sm text-on-surface-variant">Peran tambahan (multi-role)</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {TENANT_ROLES.map((role) => (
                  <Checkbox
                    key={role.value}
                    label={role.label}
                    checked={form.roles.includes(role.value)}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        roles: event.target.checked
                          ? Array.from(new Set([...current.roles, role.value]))
                          : current.roles.filter((item) => item !== role.value),
                      }))
                    }
                  />
                ))}
              </div>
            </div>
            {editing ? (
              <Select
                label="Status akun"
                value={form.status}
                onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}
              >
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </Select>
            ) : null}
            <Input
              label={editing ? 'Kata sandi baru (opsional)' : 'Kata sandi (opsional)'}
              type="password"
              hint={editing ? 'Kosongkan jika tidak diubah.' : 'Kosongkan untuk membuat kata sandi sementara otomatis.'}
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              containerClassName={editing ? '' : 'sm:col-span-2 sm:max-w-sm'}
            />
          </div>

          <div className="rounded border border-outline-variant bg-surface-container-low p-gutter-md">
            <Checkbox
              label="Beri akses data desil & PKH"
              hint="Akses sosial dipisahkan dari data kependudukan. Hanya berikan kepada petugas yang memang bertugas."
              checked={form.social_access}
              onChange={(event) => setForm((current) => ({ ...current, social_access: event.target.checked }))}
            />
          </div>

          <InlineAlert tone="neutral" icon="policy">
            Petugas pendataan dapat mengelola KK/warga sesuai izin, tetapi tidak otomatis memperoleh akses data sosial,
            laporan keuangan, atau pengaturan tenant.
          </InlineAlert>
        </div>
      </Modal>

      <Modal
        open={Boolean(credentials)}
        onClose={() => setCredentials(null)}
        title="Undangan pengguna dibuat"
        size="sm"
        footer={<Button onClick={() => setCredentials(null)}>Mengerti</Button>}
      >
        <div className="flex flex-col gap-gutter-md">
          <InlineAlert tone="success" icon="mark_email_read">
            Undangan telah dikirim ke email pengguna. Pengguna membuat kata sandi sendiri melalui tautan undangan yang
            berlaku 7 hari.
          </InlineAlert>
          <div className="flex flex-col gap-2 rounded border border-outline-variant bg-surface-container-low p-gutter-md text-body-md">
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-variant">Nama</span>
              <span className="font-medium text-on-surface">{credentials?.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-variant">Email</span>
              <span className="font-mono text-mono-md text-on-surface">{credentials?.email}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-on-surface-variant">Tautan undangan</span>
              <a
                href={credentials?.invitation_url}
                target="_blank"
                rel="noreferrer"
                className="max-w-[230px] truncate font-mono text-[11px] text-primary hover:underline"
              >
                {credentials?.invitation_url}
              </a>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Nonaktifkan pengguna?"
        description={`${deactivateTarget?.user.name ?? ''} tidak akan bisa masuk ke ruang kerja RT ini. Akun dan riwayat audit tetap tersimpan.`}
        confirmLabel="Nonaktifkan"
        loading={deactivateMutation.isPending}
        onCancel={() => setDeactivateTarget(null)}
        onConfirm={() => {
          if (deactivateTarget) {
            deactivateMutation.mutate(deactivateTarget);
          }
        }}
      />
    </>
  );
}


