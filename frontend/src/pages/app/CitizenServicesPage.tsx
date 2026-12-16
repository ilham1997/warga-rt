import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import type { CitizenSubmission, LetterApplication, Paginated } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';

type Tab = 'letters' | 'submissions';

export function CitizenServicesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(hasPermission('letter_applications.view') ? 'letters' : 'submissions');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [decisionTarget, setDecisionTarget] = useState<LetterApplication | null>(null);
  const [decisionMode, setDecisionMode] = useState<'approve' | 'reject'>('approve');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [submissionTarget, setSubmissionTarget] = useState<CitizenSubmission | null>(null);
  const [submissionForm, setSubmissionForm] = useState({ status: 'in_progress', response: '' });
  const [error, setError] = useState('');

  const applicationsQuery = useQuery<Paginated<LetterApplication>>({
    queryKey: ['letter-applications', page, statusFilter],
    queryFn: async () => {
      const response = await api.get<Paginated<LetterApplication>>('/letter-applications', {
        params: { page, status: statusFilter || undefined, per_page: 15 },
      });

      return response.data;
    },
    enabled: tab === 'letters' && hasPermission('letter_applications.view'),
  });

  const submissionsQuery = useQuery<Paginated<CitizenSubmission>>({
    queryKey: ['citizen-submissions', page, statusFilter],
    queryFn: async () => {
      const response = await api.get<Paginated<CitizenSubmission>>('/citizen-submissions', {
        params: { page, status: statusFilter || undefined, per_page: 15 },
      });

      return response.data;
    },
    enabled: tab === 'submissions' && hasPermission('citizen_submissions.view'),
  });

  const decisionMutation = useMutation({
    mutationFn: async () => {
      if (!decisionTarget) {
        throw new Error('Pengajuan tidak ditemukan.');
      }

      const response = await api.post<{ message: string }>(
        `/letter-applications/${decisionTarget.id}/${decisionMode}`,
        { admin_notes: decisionNotes || null },
      );

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setDecisionTarget(null);
      setDecisionNotes('');
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['letter-applications'] });
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  const submissionMutation = useMutation({
    mutationFn: async () => {
      if (!submissionTarget) {
        throw new Error('Pesan tidak ditemukan.');
      }

      const response = await api.put<{ message: string }>(`/citizen-submissions/${submissionTarget.id}`, submissionForm);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setSubmissionTarget(null);
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['citizen-submissions'] });
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  function openDecision(application: LetterApplication, mode: 'approve' | 'reject') {
    setDecisionTarget(application);
    setDecisionMode(mode);
    setDecisionNotes('');
    setError('');
  }

  function openSubmission(submission: CitizenSubmission) {
    setSubmissionTarget(submission);
    setSubmissionForm({ status: submission.status === 'new' ? 'in_progress' : submission.status, response: submission.response ?? '' });
    setError('');
  }

  const activeQuery = tab === 'letters' ? applicationsQuery : submissionsQuery;

  return (
    <>
      <PageHeader
        eyebrow="Pusat warga"
        title="Pengajuan & Aduan Warga"
        description="Tinjau pengajuan surat, kritik/saran, aduan, dan panic button dari akun warga. Semua tindakan tercatat pada audit."
      />

      <div className="flex flex-wrap items-center gap-2">
        {hasPermission('letter_applications.view') ? (
          <Button variant={tab === 'letters' ? 'primary' : 'secondary'} icon="description" onClick={() => { setTab('letters'); setPage(1); setStatusFilter(''); }}>
            Pengajuan surat
          </Button>
        ) : null}
        {hasPermission('citizen_submissions.view') ? (
          <Button variant={tab === 'submissions' ? 'primary' : 'secondary'} icon="forum" onClick={() => { setTab('submissions'); setPage(1); setStatusFilter(''); }}>
            Pesan warga
          </Button>
        ) : null}
        <div className="ml-auto w-full sm:w-56">
          <Select
            value={statusFilter}
            onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
            placeholder="Semua status"
            options={
              tab === 'letters'
                ? [{ value: 'pending', label: 'Menunggu' }, { value: 'approved', label: 'Disetujui' }, { value: 'rejected', label: 'Ditolak' }]
                : [{ value: 'new', label: 'Baru' }, { value: 'in_progress', label: 'Diproses' }, { value: 'resolved', label: 'Selesai' }, { value: 'closed', label: 'Ditutup' }]
            }
          />
        </div>
      </div>

      {activeQuery.isLoading ? (
        <LoadingState />
      ) : activeQuery.isError ? (
        <ErrorState message={apiErrorMessage(activeQuery.error)} onRetry={() => void activeQuery.refetch()} />
      ) : tab === 'letters' ? (
        !applicationsQuery.data || applicationsQuery.data.data.length === 0 ? (
          <EmptyState icon="description" title="Belum ada pengajuan surat" />
        ) : (
          <section className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Warga</th>
                    <th>Jenis</th>
                    <th className="hidden md:table-cell">Keperluan</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {applicationsQuery.data.data.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{application.resident?.full_name ?? '-'}</span>
                          <span className="text-body-sm text-on-surface-variant">{application.household?.address ?? '-'}</span>
                          <span className="text-body-sm text-outline">{formatDateTime(application.created_at)}</span>
                        </div>
                      </td>
                      <td className="text-on-surface-variant">{application.type_label}</td>
                      <td className="hidden max-w-[320px] md:table-cell text-on-surface-variant">{application.purpose}</td>
                      <td>
                        <Badge tone={application.status === 'approved' ? 'success' : application.status === 'rejected' ? 'danger' : 'warning'}>
                          {application.status_label}
                        </Badge>
                      </td>
                      <td>
                        {application.status === 'pending' && hasPermission('letter_applications.manage') ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="success" icon="check" onClick={() => openDecision(application, 'approve')}>
                              Setujui
                            </Button>
                            <Button size="sm" variant="danger" icon="close" onClick={() => openDecision(application, 'reject')}>
                              Tolak
                            </Button>
                          </div>
                        ) : (
                          <span className="block text-right text-body-sm text-outline">Sudah diproses</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={applicationsQuery.data.current_page} lastPage={applicationsQuery.data.last_page} total={applicationsQuery.data.total} from={applicationsQuery.data.from} to={applicationsQuery.data.to} onPageChange={setPage} />
          </section>
        )
      ) : !submissionsQuery.data || submissionsQuery.data.data.length === 0 ? (
        <EmptyState icon="forum" title="Belum ada pesan warga" />
      ) : (
        <section className="surface-card overflow-hidden">
          <div className="flex flex-col divide-y divide-outline-variant">
            {submissionsQuery.data.data.map((submission) => (
              <div key={submission.id} className="flex flex-col gap-2 p-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {submission.priority === 'urgent' ? <Icon name="emergency" className="text-error" /> : null}
                    <span className="font-medium text-on-surface">{submission.subject}</span>
                    <Badge tone={submission.priority === 'urgent' ? 'danger' : 'neutral'}>{submission.type_label}</Badge>
                  </div>
                  <Badge tone={submission.status === 'resolved' || submission.status === 'closed' ? 'success' : submission.priority === 'urgent' ? 'danger' : 'warning'}>
                    {submission.status_label}
                  </Badge>
                </div>
                <p className="text-body-sm text-on-surface-variant">{submission.message}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-body-sm text-outline">
                    {submission.resident?.full_name ?? '-'} · {submission.resident?.phone ?? '-'} · {formatDateTime(submission.created_at)}
                  </span>
                  {hasPermission('citizen_submissions.manage') ? (
                    <Button size="sm" variant="secondary" icon="reply" onClick={() => openSubmission(submission)}>
                      Tindak lanjut
                    </Button>
                  ) : null}
                </div>
                {submission.response ? (
                  <p className="rounded bg-surface-container-low p-2 text-body-sm text-on-surface-variant">Tanggapan: {submission.response}</p>
                ) : null}
              </div>
            ))}
          </div>
          <Pagination page={submissionsQuery.data.current_page} lastPage={submissionsQuery.data.last_page} total={submissionsQuery.data.total} from={submissionsQuery.data.from} to={submissionsQuery.data.to} onPageChange={setPage} />
        </section>
      )}

      <Modal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={decisionMode === 'approve' ? 'Setujui pengajuan surat?' : 'Tolak pengajuan surat?'}
        description={decisionTarget ? `${decisionTarget.resident?.full_name ?? ''} · ${decisionTarget.type_label}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDecisionTarget(null)}>Batal</Button>
            <Button variant={decisionMode === 'approve' ? 'success' : 'danger'} loading={decisionMutation.isPending} onClick={() => decisionMutation.mutate()}>
              {decisionMode === 'approve' ? 'Setujui & buat surat' : 'Tolak pengajuan'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {error ? <InlineAlert tone="danger" icon="error">{error}</InlineAlert> : null}
          <p className="text-body-sm text-on-surface-variant">{decisionTarget?.purpose}</p>
          <Textarea
            label={decisionMode === 'reject' ? 'Alasan penolakan' : 'Catatan untuk warga (opsional)'}
            value={decisionNotes}
            onChange={(event) => setDecisionNotes(event.target.value)}
            required={decisionMode === 'reject'}
            rows={3}
          />
          {decisionMode === 'approve' ? (
            <InlineAlert tone="success" icon="description">
              Surat akan dibuat otomatis menggunakan nomor surat baru dan dapat diunduh warga setelah disetujui.
            </InlineAlert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(submissionTarget)}
        onClose={() => setSubmissionTarget(null)}
        title="Tindak lanjut pesan warga"
        description={submissionTarget?.subject}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSubmissionTarget(null)}>Batal</Button>
            <Button icon="send" loading={submissionMutation.isPending} onClick={() => submissionMutation.mutate()}>
              Simpan tindak lanjut
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {error ? <InlineAlert tone="danger" icon="error">{error}</InlineAlert> : null}
          <Select
            label="Status"
            value={submissionForm.status}
            onChange={(event) => setSubmissionForm((current) => ({ ...current, status: event.target.value }))}
            options={[
              { value: 'new', label: 'Baru' },
              { value: 'in_progress', label: 'Diproses' },
              { value: 'resolved', label: 'Selesai' },
              { value: 'closed', label: 'Ditutup' },
            ]}
          />
          <Textarea
            label="Tanggapan"
            value={submissionForm.response}
            onChange={(event) => setSubmissionForm((current) => ({ ...current, response: event.target.value }))}
            rows={4}
            placeholder="Tuliskan tindakan atau jawaban untuk warga."
          />
        </div>
      </Modal>
    </>
  );
}
