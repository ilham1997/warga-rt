import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import type { AppRelease } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input, Textarea } from '../../components/ui/Input';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PlatformAppReleasesPage() {
  const { session } = useAuth();
  const isSuperadmin = (session?.user.platform_role ?? 'superadmin') === 'superadmin';
  const queryClient = useQueryClient();
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [version, setVersion] = useState('');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppRelease | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<AppRelease[]>({
    queryKey: ['platform-app-releases'],
    queryFn: async () => {
      const response = await api.get<{ data: AppRelease[] }>('/platform/app-releases');

      return response.data.data;
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('version', version.trim());
      formData.append('release_notes', releaseNotes);
      if (file) {
        formData.append('file', file);
      }

      const response = await api.post<{ message: string }>('/platform/app-releases', formData);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setFormError('');
      setVersion('');
      setReleaseNotes('');
      setFile(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-app-releases'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (release: AppRelease) => {
      const response = await api.delete<{ message: string }>(`/platform/app-releases/${release.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['platform-app-releases'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  async function handleDownload(release: AppRelease) {
    setDownloadingId(release.id);

    try {
      await downloadFile(`/platform/app-releases/${release.id}/download`, `wargart-v${release.version}.apk`);
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Platform"
        title="Aplikasi Mobile"
        description="Unggah berkas APK Android dan kelola riwayat rilis aplikasi. Pengguna RT dapat melihat dan mengunduh versi terbaru dari menu Aplikasi setelah masuk ke ruang kerja."
        actions={
          isSuperadmin ? (
            <Button
              icon="upload_file"
              onClick={() => {
                setFormError('');
                setVersion('');
                setReleaseNotes('');
                setFile(null);
                setFormOpen(true);
              }}
            >
              Unggah APK
            </Button>
          ) : null
        }
      />

      <InlineAlert tone="neutral" icon="android">
        <span className="flex flex-col gap-1">
          <span>Build APK Android dari folder <code className="font-mono">mobile</code> menggunakan Capacitor:</span>
          <code className="w-fit rounded bg-surface-container-low px-2 py-1 font-mono text-[11px] text-on-surface">
            cd mobile &amp;&amp; npm run cap:sync
          </code>
          <span>Lalu build dari Android Studio atau jalankan <code className="font-mono">gradlew.bat assembleDebug</code>. Lihat panduan lengkap di <code className="font-mono">mobile/BUILD_APK.md</code>.</span>
        </span>
      </InlineAlert>

      <section className="surface-card overflow-hidden">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.length === 0 ? (
          <EmptyState
            icon="android"
            title="Belum ada rilis aplikasi"
            description="Unggah APK pertama agar menu Aplikasi tersedia untuk pengguna RT."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Versi</th>
                  <th>Berkas</th>
                  <th className="hidden md:table-cell">Catatan rilis</th>
                  <th>Tanggal rilis</th>
                  <th className="hidden lg:table-cell">Diunggah oleh</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.map((release, index) => (
                  <tr key={release.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-mono-md font-semibold text-on-surface">v{release.version}</span>
                        {index === 0 ? <Badge tone="success">Terbaru</Badge> : null}
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col text-body-sm">
                        <span className="text-on-surface">{release.original_filename}</span>
                        <span className="text-body-sm text-on-surface-variant">{formatBytes(release.file_size)}</span>
                      </div>
                    </td>
                    <td className="hidden max-w-[300px] md:table-cell">
                      <p className="line-clamp-2 text-body-sm text-on-surface-variant">{release.release_notes || '—'}</p>
                    </td>
                    <td className="whitespace-nowrap text-on-surface-variant">{formatDateTime(release.published_at)}</td>
                    <td className="hidden text-on-surface-variant lg:table-cell">{release.uploaded_by?.name ?? '—'}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <IconButton
                          icon="download"
                          label="Unduh APK"
                          disabled={downloadingId === release.id}
                          onClick={() => void handleDownload(release)}
                        />
                        {isSuperadmin ? (
                          <IconButton icon="delete" label="Hapus rilis" onClick={() => setDeleteTarget(release)} />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Unggah APK baru"
        description="Berkas APK disimpan privat dan hanya dapat diunduh oleh pengguna yang sudah masuk."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              form="app-release-form"
              icon="upload"
              loading={uploadMutation.isPending}
              disabled={!version.trim() || !file}
            >
              Unggah aplikasi
            </Button>
          </>
        }
      >
        <form
          id="app-release-form"
          className="flex flex-col gap-gutter-md"
          onSubmit={(event) => {
            event.preventDefault();
            setFormError('');
            uploadMutation.mutate();
          }}
        >
          {formError ? (
            <InlineAlert tone="danger" icon="error">
              {formError}
            </InlineAlert>
          ) : null}

          <Input
            label="Versi aplikasi"
            value={version}
            onChange={(event) => setVersion(event.target.value)}
            placeholder="Contoh: 1.0.0"
            required
            hint="Gunakan versi yang sama dengan expo.version pada aplikasi mobile."
          />

          <div className="flex flex-col gap-2">
            <span className="text-label-sm text-on-surface-variant">Berkas APK</span>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded border border-dashed border-outline-variant bg-surface-container-low px-gutter-lg py-6 text-center transition-colors hover:border-primary">
              <Icon name="android" className="text-[1.75rem] text-primary" />
              <span className="text-body-md text-on-surface">{file ? file.name : 'Pilih berkas .apk'}</span>
              <span className="text-body-sm text-on-surface-variant">
                {file ? formatBytes(file.size) : 'Maksimal 200 MB. Pastikan berkas ditandatangani sebelum diunggah.'}
              </span>
              <input
                type="file"
                accept=".apk,application/vnd.android.package-archive"
                className="sr-only"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <Textarea
            label="Catatan rilis / update"
            value={releaseNotes}
            onChange={(event) => setReleaseNotes(event.target.value)}
            rows={4}
            placeholder="Tuliskan fitur baru, perbaikan bug, atau perubahan penting pada versi ini."
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus rilis aplikasi?"
        description={`Rilis v${deleteTarget?.version ?? ''} beserta berkas APK-nya akan dihapus permanen.`}
        confirmLabel="Hapus"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget);
          }
        }}
      />
    </>
  );
}
