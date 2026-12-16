import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { LetterApplication, PortalOverview } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

const LETTER_TYPES = [
  { value: 'domisili', label: 'Surat Pengantar Domisili' },
  { value: 'usaha', label: 'Surat Pengantar Usaha' },
  { value: 'tidak_mampu', label: 'Surat Keterangan Sosial' },
  { value: 'pengantar_umum', label: 'Surat Pengantar Umum' },
  { value: 'lainnya', label: 'Surat Pengantar Lainnya' },
];

export function PortalLetterApplicationPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ letter_type: 'domisili', letter_template_id: '', recipient: '', purpose: '' });
  const [error, setError] = useState('');

  const overviewQuery = useQuery<PortalOverview>({
    queryKey: ['portal-overview'],
    queryFn: async () => {
      const response = await api.get<PortalOverview>('/portal/overview');

      return response.data;
    },
  });

  const templates = useMemo(() => overviewQuery.data?.templates?.data ?? [], [overviewQuery.data]);

  const applicationMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<{ message: string }>('/portal/applications', {
        ...form,
        letter_template_id: form.letter_template_id || null,
        recipient: form.recipient || null,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setForm({ letter_type: 'domisili', letter_template_id: '', recipient: '', purpose: '' });
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['portal-overview'] });
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  async function downloadLetter(application: LetterApplication, format: 'pdf' | 'docx') {
    if (!application.letter) {
      return;
    }

    try {
      await downloadFile(
        `/portal/letters/${application.letter.id}/${format}`,
        `surat-${application.letter.letter_number}.${format}`,
      );
      toast.showToast(`Surat ${format.toUpperCase()} sedang diunduh.`, 'info');
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    }
  }

  if (overviewQuery.isLoading) {
    return <LoadingState label="Memuat formulir pengajuan surat…" />;
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return <ErrorState message={apiErrorMessage(overviewQuery.error)} onRetry={() => void overviewQuery.refetch()} />;
  }

  const overview = overviewQuery.data;

  return (
    <>
      <PageHeader
        backTo="/app/portal"
        backLabel="Kembali ke Portal Warga"
        eyebrow="Portal warga"
        title="Buat Pengajuan Surat Pengantar"
        description="Isi keperluan surat. Pengajuan akan diperiksa dan disetujui atau ditolak oleh Ketua/Admin RT."
      />

      {error ? <InlineAlert tone="danger" icon="error">{error}</InlineAlert> : null}

      <div className="grid gap-gutter-lg lg:grid-cols-[1.1fr_0.9fr]">
        <section className="surface-card p-gutter-lg">
          <h2 className="mb-1 text-title-md text-on-surface">Formulir pengajuan</h2>
          <p className="mb-4 text-body-sm text-on-surface-variant">
            Pemohon: <strong>{overview.resident.full_name}</strong> · KK {overview.resident.kk_number ?? '-'} ·{' '}
            {overview.resident.address ?? '-'}
          </p>
          <form
            className="flex flex-col gap-gutter-md"
            onSubmit={(event) => {
              event.preventDefault();
              setError('');
              applicationMutation.mutate();
            }}
          >
            <Select
              label="Jenis surat"
              value={form.letter_type}
              onChange={(event) => setForm((current) => ({ ...current, letter_type: event.target.value }))}
              options={LETTER_TYPES}
              required
            />
            <Select
              label="Format / template surat"
              value={form.letter_template_id}
              onChange={(event) => setForm((current) => ({ ...current, letter_template_id: event.target.value }))}
              placeholder="Gunakan format bawaan"
              options={templates.map((template) => ({
                value: template.id,
                label: `${template.name} · ${template.category_label}`,
              }))}
              hint="Template disiapkan oleh pengurus RT."
            />
            <Input
              label="Ditujukan kepada (opsional)"
              value={form.recipient}
              onChange={(event) => setForm((current) => ({ ...current, recipient: event.target.value }))}
              placeholder="Instansi / pihak tujuan surat"
            />
            <Textarea
              label="Keperluan surat"
              value={form.purpose}
              onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))}
              required
              rows={5}
              placeholder="Jelaskan keperluan surat secara singkat dan jelas."
            />
            <Button type="submit" icon="description" loading={applicationMutation.isPending}>
              Kirim pengajuan surat
            </Button>
          </form>
        </section>

        <section className="surface-card overflow-hidden">
          <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="text-title-md text-on-surface">Pengajuan terakhir</h2>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant">
            {overview.applications.data.length === 0 ? (
              <p className="px-gutter-lg py-8 text-center text-body-sm text-on-surface-variant">Belum ada pengajuan surat.</p>
            ) : (
              overview.applications.data.map((application) => (
                <div key={application.id} className="flex flex-col gap-2 px-gutter-lg py-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-on-surface">{application.type_label}</span>
                    <Badge tone={application.status === 'approved' ? 'success' : application.status === 'rejected' ? 'danger' : 'warning'}>
                      {application.status_label}
                    </Badge>
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{application.purpose}</p>
                  <span className="text-body-sm text-outline">{formatDateTime(application.created_at)}</span>
                  {application.admin_notes ? (
                    <p className="rounded bg-surface-container-low p-2 text-body-sm text-on-surface-variant">
                      Catatan RT: {application.admin_notes}
                    </p>
                  ) : null}
                  {application.status === 'approved' && application.letter ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="secondary" icon="picture_as_pdf" onClick={() => void downloadLetter(application, 'pdf')}>
                        PDF
                      </Button>
                      <Button size="sm" variant="secondary" icon="description" onClick={() => void downloadLetter(application, 'docx')}>
                        Word
                      </Button>
                      <span className="text-body-sm text-on-surface-variant">{application.letter.letter_number}</span>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
          <div className="border-t border-outline-variant px-gutter-lg py-gutter-md">
            <Link to="/app/portal" className="text-label-lg text-primary hover:underline">
              Kembali ke Portal Warga
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}