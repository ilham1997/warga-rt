import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import type { LetterApplication, PortalOverview } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';

const LETTER_TYPES = [
  { value: 'domisili', label: 'Surat Pengantar Domisili' },
  { value: 'usaha', label: 'Surat Pengantar Usaha' },
  { value: 'tidak_mampu', label: 'Surat Keterangan Sosial' },
  { value: 'pengantar_umum', label: 'Surat Pengantar Umum' },
  { value: 'lainnya', label: 'Surat Pengantar Lainnya' },
];

const MESSAGE_TYPES = [
  { value: 'critique', label: 'Kritik' },
  { value: 'suggestion', label: 'Saran' },
  { value: 'complaint', label: 'Aduan warga' },
  { value: 'panic', label: 'Panic button' },
];

export function PortalPage() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [messageForm, setMessageForm] = useState({ type: 'suggestion', subject: '', message: '' });
  const [letterForm, setLetterForm] = useState({ letter_type: 'domisili', letter_template_id: '', recipient: '', purpose: '' });
  const [formError, setFormError] = useState('');

  const overviewQuery = useQuery<PortalOverview>({
    queryKey: ['portal-overview'],
    queryFn: async () => {
      const response = await api.get<PortalOverview>('/portal/overview');

      return response.data;
    },
  });

  const templates = useMemo(() => overviewQuery.data?.templates?.data ?? [], [overviewQuery.data]);

  const submissionMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<{ message: string }>('/portal/submissions', messageForm);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setMessageForm({ type: 'suggestion', subject: '', message: '' });
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['portal-overview'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const applicationMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post<{ message: string }>('/portal/applications', {
        ...letterForm,
        letter_template_id: letterForm.letter_template_id || null,
        recipient: letterForm.recipient || null,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setLetterForm({ letter_type: 'domisili', letter_template_id: '', recipient: '', purpose: '' });
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['portal-overview'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  async function downloadLetter(application: LetterApplication, format: 'pdf' | 'docx') {
    if (!application.letter) {
      return;
    }

    try {
      await downloadFile(`/portal/letters/${application.letter.id}/${format}`, `surat-${application.letter.letter_number}.${format}`);
      toast.showToast(`Surat ${format.toUpperCase()} sedang diunduh.`, 'info');
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    }
  }

  if (overviewQuery.isLoading) {
    return <LoadingState label="Memuat portal warga…" />;
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return <ErrorState message={apiErrorMessage(overviewQuery.error)} onRetry={() => void overviewQuery.refetch()} />;
  }

  const overview = overviewQuery.data;

  return (
    <>
      <PageHeader
        eyebrow="Portal warga"
        title={`Halo, ${overview.resident.full_name}`}
        description="Kirim kritik, saran, aduan, panic button, atau ajukan surat pengantar langsung kepada pengurus RT."
        actions={
          <Button
            variant="danger"
            icon="emergency"
            onClick={() => {
              setMessageForm((current) => ({ ...current, type: 'panic', subject: 'Panic button' }));
              document.getElementById('portal-message')?.focus();
            }}
          >
            Panic button
          </Button>
        }
      />

      <InlineAlert tone="warning" icon="warning">
        Gunakan panic button hanya untuk keadaan darurat yang membutuhkan respons cepat pengurus RT. Untuk pertanyaan
        umum gunakan kritik, saran, atau aduan.
      </InlineAlert>

      <section className="grid gap-gutter-md sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Kartu Keluarga</p>
          <p className="font-mono text-title-md text-on-surface">{overview.resident.kk_number ?? '-'}</p>
          <p className="text-body-sm text-on-surface-variant">{overview.resident.address ?? '-'}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Pengajuan surat</p>
          <p className="font-body text-title-lg tabular-nums text-primary">{overview.counts.applications_pending}</p>
          <p className="text-body-sm text-on-surface-variant">menunggu persetujuan</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Pesan aktif</p>
          <p className="font-body text-title-lg tabular-nums text-secondary">{overview.counts.submissions_open}</p>
          <p className="text-body-sm text-on-surface-variant">belum selesai</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Akun portal</p>
          <p className="text-title-md text-on-surface">{session?.membership?.role_label ?? 'Warga'}</p>
          <p className="text-body-sm text-on-surface-variant">{session?.user.email}</p>
        </div>
      </section>

      {formError ? <InlineAlert tone="danger" icon="error">{formError}</InlineAlert> : null}

      <div className="grid gap-gutter-lg lg:grid-cols-2">
        <section className="surface-card p-gutter-lg">
          <h2 className="mb-1 text-title-md text-on-surface">Kirim pesan / panic button</h2>
          <p className="mb-4 text-body-sm text-on-surface-variant">Pengurus RT akan menindaklanjuti pesan Anda.</p>
          <form
            className="flex flex-col gap-gutter-md"
            onSubmit={(event) => {
              event.preventDefault();
              setFormError('');
              submissionMutation.mutate();
            }}
          >
            <Select
              label="Jenis pesan"
              value={messageForm.type}
              onChange={(event) => setMessageForm((current) => ({ ...current, type: event.target.value }))}
              options={MESSAGE_TYPES}
              required
            />
            <Input
              label="Subjek"
              value={messageForm.subject}
              onChange={(event) => setMessageForm((current) => ({ ...current, subject: event.target.value }))}
              placeholder="Ringkasan singkat"
            />
            <Textarea
              id="portal-message"
              label="Isi pesan"
              value={messageForm.message}
              onChange={(event) => setMessageForm((current) => ({ ...current, message: event.target.value }))}
              required
              rows={4}
              placeholder="Tuliskan pesan, lokasi, atau kondisi darurat secara jelas."
            />
            <Button
              type="submit"
              icon={messageForm.type === 'panic' ? 'emergency' : 'send'}
              variant={messageForm.type === 'panic' ? 'danger' : 'primary'}
              loading={submissionMutation.isPending}
            >
              Kirim pesan
            </Button>
          </form>
        </section>

        <section className="surface-card p-gutter-lg">
          <h2 className="mb-1 text-title-md text-on-surface">Ajukan surat pengantar</h2>
          <p className="mb-4 text-body-sm text-on-surface-variant">Pengajuan akan disetujui atau ditolak oleh Ketua/Admin RT.</p>
          <form
            className="flex flex-col gap-gutter-md"
            onSubmit={(event) => {
              event.preventDefault();
              setFormError('');
              applicationMutation.mutate();
            }}
          >
            <Select
              label="Jenis surat"
              value={letterForm.letter_type}
              onChange={(event) => setLetterForm((current) => ({ ...current, letter_type: event.target.value }))}
              options={LETTER_TYPES}
              required
            />
            <Select
              label="Template surat"
              value={letterForm.letter_template_id}
              onChange={(event) => setLetterForm((current) => ({ ...current, letter_template_id: event.target.value }))}
              placeholder="Pilih template (opsional)"
              options={templates.map((template) => ({ value: template.id, label: `${template.name} · ${template.category_label}` }))}
            />
            <Input
              label="Ditujukan kepada"
              value={letterForm.recipient}
              onChange={(event) => setLetterForm((current) => ({ ...current, recipient: event.target.value }))}
              placeholder="Instansi tujuan (opsional)"
            />
            <Textarea
              label="Keperluan"
              value={letterForm.purpose}
              onChange={(event) => setLetterForm((current) => ({ ...current, purpose: event.target.value }))}
              required
              rows={4}
              placeholder="Jelaskan keperluan surat."
            />
            <Button type="submit" icon="description" loading={applicationMutation.isPending}>
              Kirim pengajuan
            </Button>
          </form>
        </section>
      </div>

      <div className="grid gap-gutter-lg lg:grid-cols-2">
        <section className="surface-card overflow-hidden">
          <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="text-title-md text-on-surface">Riwayat pengajuan surat</h2>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant">
            {overview.applications.data.length === 0 ? (
              <p className="px-gutter-lg py-8 text-center text-body-sm text-on-surface-variant">Belum ada pengajuan.</p>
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
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" icon="picture_as_pdf" onClick={() => void downloadLetter(application, 'pdf')}>
                        PDF
                      </Button>
                      <Button size="sm" variant="secondary" icon="description" onClick={() => void downloadLetter(application, 'docx')}>
                        Word
                      </Button>
                      <span className="inline-flex items-center text-body-sm text-on-surface-variant">
                        {application.letter.letter_number}
                      </span>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="surface-card overflow-hidden">
          <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
            <h2 className="text-title-md text-on-surface">Riwayat pesan</h2>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant">
            {overview.submissions.data.length === 0 ? (
              <p className="px-gutter-lg py-8 text-center text-body-sm text-on-surface-variant">Belum ada pesan.</p>
            ) : (
              overview.submissions.data.map((submission) => (
                <div key={submission.id} className="flex flex-col gap-2 px-gutter-lg py-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-on-surface">
                      {submission.type === 'panic' ? <Icon name="emergency" className="text-error" /> : null}
                      {submission.subject}
                    </span>
                    <Badge tone={submission.priority === 'urgent' ? 'danger' : submission.status === 'resolved' ? 'success' : 'warning'}>
                      {submission.status_label}
                    </Badge>
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{submission.message}</p>
                  <span className="text-body-sm text-outline">{formatDateTime(submission.created_at)}</span>
                  {submission.response ? (
                    <p className="rounded bg-surface-container-low p-2 text-body-sm text-on-surface-variant">
                      Tanggapan RT: {submission.response}
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <p className="text-body-sm text-outline">Data ditampilkan sesuai akun warga yang terhubung pada RT ini.</p>
    </>
  );
}
