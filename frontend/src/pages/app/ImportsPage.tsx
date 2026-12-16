import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import type { ImportPreview } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { InlineAlert } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface CommitResult {
  imported: number;
  skipped: number;
  errors: string[];
  warnings?: string[];
  message: string;
  import?: {
    id: string;
    status: string;
    total_rows?: number;
    processed_rows?: number;
    progress_percent?: number;
    summary?: { imported?: number; skipped?: number } | null;
  };
}

type ImportKind = 'residents' | 'households';

export function ImportsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<ImportKind>('residents');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [progressText, setProgressText] = useState('');
  const label = kind === 'residents' ? 'Data Warga' : 'Kartu Keluarga';

  const previewMutation = useMutation({
    mutationFn: async (selectedFile: File) => {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const response = await api.post<ImportPreview>(`/imports/${kind}/preview`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      return response.data;
    },
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
      setError('');
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  const commitMutation = useMutation({
    mutationFn: async (selectedFile: File) => {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const response = await api.post<CommitResult>(`/imports/${kind}/commit`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      return response.data;
    },
    onSuccess: (data) => {
      setResult(data);
      setPreview(null);
      setFile(null);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
      void queryClient.invalidateQueries({ queryKey: ['households'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (data.import && ['queued', 'processing'].includes(data.import.status)) {
        setPollingId(data.import.id);
        setProgressText('Menyiapkan antrean impor...');
        toast.showToast('Berkas masuk antrean impor. Status akan diperbarui otomatis.', 'info');
      } else {
        toast.showToast(data.message, data.imported > 0 ? 'success' : 'warning');
      }
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  useEffect(() => {
    if (!pollingId) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const response = await api.get<{ import: NonNullable<CommitResult['import']> & { errors?: string[]; warnings?: string[]; message?: string } }>(
          `/imports/status/${pollingId}`,
        );
        const current = response.data.import;

        if (['completed', 'failed'].includes(current.status)) {
          window.clearInterval(timer);
          setPollingId(null);
          setProgressText('');
          setResult({
            imported: current.summary?.imported ?? 0,
            skipped: current.summary?.skipped ?? 0,
            errors: current.errors ?? [],
            warnings: current.warnings ?? [],
            message: current.message ?? 'Impor selesai.',
            import: current,
          });
          toast.showToast(current.message ?? 'Impor selesai.', current.status === 'completed' ? 'success' : 'error');
          void queryClient.invalidateQueries({ queryKey: ['residents'] });
          void queryClient.invalidateQueries({ queryKey: ['households'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        } else {
          setProgressText(`Memproses ${current.processed_rows ?? 0}/${current.total_rows ?? 0} baris (${current.progress_percent ?? 0}%)`);
        }
      } catch (exception) {
        window.clearInterval(timer);
        setPollingId(null);
        setError(apiErrorMessage(exception));
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [pollingId, queryClient, toast]);

  useEffect(() => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setError('');
    setPollingId(null);
    setProgressText('');
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }, [kind]);

  function handleFile(selected: File | null) {
    setFile(selected);
    setPreview(null);
    setResult(null);
    setError('');

    if (selected) {
      previewMutation.mutate(selected);
    }
  }

  async function downloadTemplate(format: 'csv' | 'xlsx' = 'csv') {
    setDownloading(true);

    try {
      await downloadFile(`/imports/${kind}/template?format=${format}`, `template-impor-${kind === 'residents' ? 'warga' : 'kk'}.${format}`);
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Data kependudukan"
        title={`Impor ${label}`}
        description="Impor diproses melalui antrean. Sistem memvalidasi setiap baris, memeriksa kuota paket, menampilkan peringatan duplikasi NIK, dan tidak menggabungkan data konflik secara otomatis."
        actions={
          <>
            <Button variant="secondary" icon="download" loading={downloading} onClick={() => void downloadTemplate('csv')}>
              Template CSV
            </Button>
            <Button variant="secondary" icon="download" loading={downloading} onClick={() => void downloadTemplate('xlsx')}>
              Template XLSX
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap gap-2">
        {(['residents', 'households'] as ImportKind[]).map((item) => (
          <Button key={item} size="sm" variant={kind === item ? 'primary' : 'secondary'} onClick={() => setKind(item)}>
            {item === 'residents' ? 'Impor Data Warga' : 'Impor Kartu Keluarga'}
          </Button>
        ))}
      </div>

      <InlineAlert tone="neutral" icon="info">
        {kind === 'residents' ? (
          <>
            Kolom minimal: <strong>nik, nama_lengkap, jenis_kelamin, nomor_kk</strong>. Untuk KK baru, kolom alamat, RT, dan
            RW wajib diisi. NIK dan nomor KK harus 16 digit. KK yang sudah terdaftar tidak digabung otomatis.
          </>
        ) : (
          <>
            Kolom minimal: <strong>nomor_kk, alamat, rt, rw</strong>. Nomor KK harus 16 digit dan belum terdaftar di RT ini.
          </>
        )}
      </InlineAlert>

      <div className="grid gap-gutter-lg lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-gutter-md">
          <section className="surface-card p-gutter-lg">
            <h2 className="text-title-md text-on-surface">1. Pilih berkas {label}</h2>
            <p className="mb-4 text-body-sm text-on-surface-variant">
              Format CSV atau XLSX. Pratinjau wajib dilakukan sebelum menyimpan. Commit akan menjalankan job antrean.
            </p>
            <label
              htmlFor="import-file"
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-outline-variant bg-surface-container-low px-gutter-lg py-10 text-center transition-colors hover:bg-surface-container"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-lowest text-primary">
                <Icon name="upload_file" className="text-[1.6rem]" />
              </span>
              <span className="text-label-lg text-on-surface">{file ? file.name : 'Klik untuk memilih berkas CSV'}</span>
              <span className="text-body-sm text-on-surface-variant">Maksimal 10 MB · .csv / .txt / .xlsx</span>
              <input
                ref={inputRef}
                id="import-file"
                type="file"
                accept=".csv,.txt,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="sr-only"
                onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
              />
            </label>

            {error ? (
              <div className="mt-4">
                <InlineAlert tone="danger" icon="error">
                  {error}
                </InlineAlert>
              </div>
            ) : null}
          </section>

          {preview ? (
            <section className="surface-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-lg py-gutter-md">
                <div>
                  <h2 className="text-title-md text-on-surface">2. Pratinjau hasil validasi</h2>
                  <p className="text-body-sm text-on-surface-variant">NIK dan nomor KK ditampilkan tersamarkan pada pratinjau.</p>
                </div>
                <div className="flex gap-1.5">
                  <Badge tone="success">{preview.summary.valid} valid</Badge>
                  <Badge tone={preview.summary.invalid > 0 ? 'danger' : 'neutral'}>{preview.summary.invalid} bermasalah</Badge>
                </div>
              </div>
              <div className="max-h-[420px] overflow-auto">
                <table className="table-base">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th>Baris</th>
                      <th>Nama / Alamat</th>
                      <th>{kind === 'residents' ? 'NIK' : 'RT / RW'}</th>
                      <th>{kind === 'residents' ? 'Nomor KK' : 'Desa'}</th>
                      <th>{kind === 'residents' ? 'Hubungan' : 'Status'}</th>
                      <th>Validasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.line}>
                        <td className="text-on-surface-variant">{row.line}</td>
                        <td className="font-medium text-on-surface">
                          {row.data.nama_lengkap || row.data.alamat || '—'}
                        </td>
                        <td className="font-mono text-mono-md text-on-surface-variant">
                          {kind === 'residents' ? row.data.nik : `${row.data.rt ?? '—'} / ${row.data.rw ?? '—'}`}
                        </td>
                        <td className="font-mono text-mono-md text-on-surface-variant">
                          {kind === 'residents' ? row.data.nomor_kk : row.data.desa || '—'}
                        </td>
                        <td className="text-on-surface-variant">
                          {kind === 'residents' ? (row.data.hubungan_keluarga ?? '').replaceAll('_', ' ') : row.data.status || '—'}
                        </td>
                        <td>
                          {row.errors.length === 0 ? (
                            <div className="flex flex-col gap-1">
                              <Badge tone="success">Siap diimpor</Badge>
                              {row.warnings && row.warnings.length > 0 ? (
                                <span className="text-body-sm text-warning">{row.warnings.join(' ')}</span>
                              ) : null}
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <Badge tone="danger">{row.errors.length} masalah</Badge>
                              <span className="text-body-sm text-error">{row.errors.join(' ')}</span>
                              {row.warnings && row.warnings.length > 0 ? (
                                <span className="text-body-sm text-warning">{row.warnings.join(' ')}</span>
                              ) : null}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col items-start justify-between gap-gutter-sm border-t border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md sm:flex-row sm:items-center">
                <p className="flex-1 text-body-sm text-on-surface-variant">
                  {pollingId ? (progressText || 'Impor sedang diproses di antrean...') : 'Baris bermasalah akan dilewati. NIK duplikat disimpan dengan peringatan; KK yang sudah ada tidak digabung otomatis.'}
                </p>
                <Button
                  icon="publish"
                  loading={commitMutation.isPending || Boolean(pollingId)}
                  disabled={preview.summary.valid === 0 || Boolean(pollingId)}
                  onClick={() => {
                    if (file) {
                      commitMutation.mutate(file);
                    }
                  }}
                >
                  Impor {preview.summary.valid} baris valid
                </Button>
              </div>
            </section>
          ) : null}

          {result ? (
            <section className="surface-card p-gutter-lg">
              <div className="flex items-start gap-gutter-sm">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-success-container text-on-success-container">
                  <Icon name="task_alt" className="text-[1.3rem]" />
                </span>
                <div className="flex flex-col gap-1">
                  <h2 className="text-title-md text-on-surface">Hasil impor</h2>
                  <p className="text-body-sm text-on-surface-variant">{result.message}</p>
                  {result.warnings && result.warnings.length > 0 ? (
                    <ul className="mt-2 list-inside list-disc text-body-sm text-warning">
                      {result.warnings.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  ) : null}
                  {result.import?.status === 'queued' || result.import?.status === 'processing' ? (
                    <p className="text-body-sm text-on-surface-variant">Status: {result.import.status}</p>
                  ) : null}
                  {result.errors.length > 0 ? (
                    <ul className="mt-2 list-inside list-disc text-body-sm text-error">
                      {result.errors.map((message) => (
                        <li key={message}>{message}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-gutter-md">
          <article className="surface-card p-gutter-lg">
            <h2 className="mb-2 text-title-md text-on-surface">Aturan validasi</h2>
            <ul className="flex flex-col gap-2 text-body-sm text-on-surface-variant">
              {[
                'NIK harus 16 digit; duplikasi NIK ditampilkan sebagai peringatan dan tidak digabung otomatis.',
                'Nomor KK harus 16 digit. KK yang sudah terdaftar tidak digabung otomatis.',
                'KK baru membutuhkan alamat, RT, dan RW.',
                'Jenis kelamin diisi L atau P.',
                'Kuota KK dan warga paket RT diperiksa selama proses impor.',
                'Impor dijalankan sebagai job antrean dan diproses di latar belakang.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <Icon name="check" className="mt-0.5 shrink-0 text-[0.95rem] text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </article>

          <article className="surface-card p-gutter-lg">
            <h2 className="mb-2 text-title-md text-on-surface">Format tanggal</h2>
            <p className="text-body-sm text-on-surface-variant">
              Gunakan format <span className="font-mono text-mono-md">YYYY-MM-DD</span> atau{' '}
              <span className="font-mono text-mono-md">DD/MM/YYYY</span> pada kolom tanggal lahir. Kosongkan jika tidak
              diketahui.
            </p>
          </article>

          <InlineAlert tone="warning" icon="shield">
            Berkas impor memuat NIK lengkap. Simpan hanya di perangkat tepercaya dan hapus setelah proses selesai.
          </InlineAlert>
        </aside>
      </div>
    </>
  );
}
