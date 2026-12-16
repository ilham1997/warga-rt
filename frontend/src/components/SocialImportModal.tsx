import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../lib/api';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Badge } from './ui/Badge';
import { InlineAlert } from './ui/Feedback';
import { useToast } from './ui/Toast';

type ImportKind = 'desil' | 'pkh';

interface PreviewRow {
  line: number;
  data: Record<string, string>;
  errors: string[];
}

interface PreviewResponse {
  summary: { total: number; valid: number; invalid: number };
  rows: PreviewRow[];
}

interface CommitResponse {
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
    errors?: string[];
    warnings?: string[];
    message?: string;
  };
}

export function SocialImportModal({
  kind,
  open,
  onClose,
  onImported,
}: {
  kind: ImportKind;
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [result, setResult] = useState<CommitResponse | null>(null);
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');

  const label = kind === 'desil' ? 'Data Desil' : 'Data PKH';

  const buildForm = () => {
    if (!file) {
      throw new Error('Pilih berkas CSV terlebih dahulu.');
    }

    const formData = new FormData();
    formData.append('file', file);

    return formData;
  };

  const previewMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<PreviewResponse>(`/imports/${kind}/preview`, buildForm());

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
    mutationFn: async () => {
      const response = await api.post<CommitResponse>(`/imports/${kind}/commit`, buildForm());

      return response.data;
    },
    onSuccess: (data) => {
      setResult(data);
      setPreview(null);
      setFile(null);
      if (data.import && ['queued', 'processing'].includes(data.import.status)) {
        setPollingId(data.import.id);
        setProgressText('Menyiapkan antrean impor...');
        toast.showToast('Berkas masuk antrean impor. Status akan diperbarui otomatis.', 'info');
      } else {
        toast.showToast(data.message, data.imported > 0 ? 'success' : 'warning');
      }
      onImported();
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  useEffect(() => {
    if (!pollingId) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const response = await api.get<{ import: NonNullable<CommitResponse['import']> }>(`/imports/status/${pollingId}`);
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
          onImported();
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
  }, [pollingId, onImported, toast]);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setPollingId(null);
    setError('');
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={`Impor ${label}`}
      description={`Unggah CSV sesuai template ${label.toLowerCase()}. Data baru disimpan sebagai riwayat dan dicocokkan berdasarkan nomor KK/NIK.`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => void downloadFile(`/imports/${kind}/template`, `template-${kind}.csv`)}>
            Unduh template
          </Button>
          <Button
            icon="database-import"
            loading={commitMutation.isPending || Boolean(pollingId)}
            disabled={!preview || preview.summary.valid === 0 || commitMutation.isPending || Boolean(pollingId)}
            onClick={() => commitMutation.mutate()}
          >
            Impor {preview?.summary.valid ?? 0} baris
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-gutter-md">
        {error ? <InlineAlert tone="danger" icon="error">{error}</InlineAlert> : null}

        <label className="flex cursor-pointer flex-col items-center gap-2 rounded border border-dashed border-outline-variant bg-surface-container-low px-gutter-lg py-8 text-center hover:border-primary">
          <span className="text-body-md text-on-surface">{file ? file.name : 'Pilih berkas CSV'}</span>
          <span className="text-body-sm text-on-surface-variant">Maksimal 10 MB · gunakan template resmi</span>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="sr-only"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setResult(null);
              setError('');
            }}
          />
        </label>

        {file ? (
          <Button
            icon="table_view"
            variant="secondary"
            loading={previewMutation.isPending}
            onClick={() => previewMutation.mutate()}
          >
            Pratinjau validasi
          </Button>
        ) : null}

        {preview ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="success">{preview.summary.valid} valid</Badge>
              <Badge tone={preview.summary.invalid > 0 ? 'danger' : 'neutral'}>{preview.summary.invalid} bermasalah</Badge>
            </div>
            <div className="max-h-[300px] overflow-auto rounded border border-outline-variant">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Baris</th>
                    <th>KK / NIK</th>
                    <th>Data</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.line}>
                      <td>{row.line}</td>
                      <td className="font-mono text-mono-md text-on-surface-variant">
                        {row.data.nomor_kk} {row.data.nik ? ` / ${row.data.nik}` : ''}
                      </td>
                      <td className="text-on-surface">{row.data.keterangan ?? '-'}</td>
                      <td>
                        {row.errors.length === 0 ? (
                          <Badge tone="success">Siap</Badge>
                        ) : (
                          <span className="text-body-sm text-error">{row.errors.join(' ')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {result ? (
          <InlineAlert tone={result.imported > 0 ? 'success' : 'warning'} icon="check_circle">
            {result.message}
            {result.warnings && result.warnings.length > 0 ? ` ${result.warnings.join(' ')}` : ''}
          </InlineAlert>
        ) : null}
        {pollingId ? (
          <p className="text-body-sm text-on-surface-variant">{progressText || 'Impor sedang diproses di antrean...'}</p>
        ) : null}

        <InlineAlert tone="warning" icon="lock">
          Berkas impor memuat data warga. Simpan hanya di perangkat tepercaya dan hapus setelah proses selesai.
        </InlineAlert>
      </div>
    </Modal>
  );
}
