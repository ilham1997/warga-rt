import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import type { AppRelease } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AppDownloadPage() {
  const toast = useToast();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<AppRelease[]>({
    queryKey: ['app-releases'],
    queryFn: async () => {
      const response = await api.get<{ data: AppRelease[] }>('/app-releases');

      return response.data.data;
    },
  });

  async function handleDownload(release: AppRelease) {
    setDownloadingId(release.id);

    try {
      await downloadFile(release.download_url, `wargart-v${release.version}.apk`);
      toast.showToast(`Mengunduh aplikasi versi ${release.version}.`, 'info');
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    } finally {
      setDownloadingId(null);
    }
  }

  const latest = data?.[0];

  return (
    <>
      <PageHeader
        eyebrow="Fitur Tambahan"
        title="Aplikasi WargaRT"
        description="Unduh aplikasi Android WargaRT untuk pengurus RT. Gunakan versi terbaru dan periksa riwayat pembaruan aplikasi di bawah."
      />

      {isLoading ? (
        <LoadingState label="Memuat daftar aplikasi…" />
      ) : isError ? (
        <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
      ) : !data || data.length === 0 || !latest ? (
        <EmptyState
          icon="android"
          title="Aplikasi belum tersedia"
          description="Platform belum mengunggah berkas APK. Silakan periksa kembali nanti."
        />
      ) : (
        <>
          <section className="surface-card overflow-hidden">
            <div className="flex flex-col gap-gutter-md bg-primary p-gutter-lg text-on-primary md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-gutter-md">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Icon name="android" className="text-[2rem]" />
                </span>
                <div className="flex flex-col gap-1">
                  <span className="text-label-sm uppercase tracking-[0.14em] text-on-primary-container">Versi terbaru</span>
                  <h2 className="font-title text-title-lg">WargaRT v{latest.version}</h2>
                  <p className="text-body-sm text-on-primary-container">
                    {formatDateTime(latest.published_at)} · {formatBytes(latest.file_size)} · {latest.original_filename}
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="lg"
                icon="download"
                loading={downloadingId === latest.id}
                onClick={() => void handleDownload(latest)}
              >
                Unduh APK
              </Button>
            </div>
            <div className="flex flex-col gap-gutter-md p-gutter-lg">
              <div>
                <h3 className="mb-1 text-title-md text-on-surface">Catatan rilis</h3>
                <p className="whitespace-pre-line text-body-md text-on-surface-variant">
                  {latest.release_notes || 'Tidak ada catatan rilis untuk versi ini.'}
                </p>
              </div>
              <InlineAlert tone="neutral" icon="info">
                Aktifkan izin “Instal aplikasi tidak dikenal” di perangkat Android saat memasang APK. Pastikan perangkat
                terhubung ke alamat server WargaRT yang sama seperti pengaturan aplikasi.
              </InlineAlert>
            </div>
          </section>

          <section className="surface-card overflow-hidden">
            <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
              <h2 className="text-title-md text-on-surface">Riwayat update aplikasi</h2>
              <p className="text-body-sm text-on-surface-variant">Daftar versi yang pernah dirilis untuk aplikasi WargaRT.</p>
            </div>
            <div className="divide-y divide-outline-variant">
              {data.map((release, index) => (
                <article key={release.id} className="flex flex-col gap-gutter-sm p-gutter-lg sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-md font-semibold text-on-surface">v{release.version}</span>
                      {index === 0 ? <Badge tone="success">Terbaru</Badge> : null}
                      <span className="text-body-sm text-on-surface-variant">{formatDate(release.published_at)}</span>
                      <span className="text-body-sm text-outline">{formatBytes(release.file_size)}</span>
                    </div>
                    <p className="whitespace-pre-line text-body-sm text-on-surface-variant">
                      {release.release_notes || 'Tidak ada catatan rilis.'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="download"
                    loading={downloadingId === release.id}
                    onClick={() => void handleDownload(release)}
                  >
                    Unduh
                  </Button>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
