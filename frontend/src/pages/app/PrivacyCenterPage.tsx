import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { Button } from '../../components/ui/Button';
import { Checkbox, Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { Badge } from '../../components/ui/Badge';
import { InlineAlert, LoadingState, ErrorState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface PrivacyRequest {
  id: string;
  type: string;
  status: string;
  description: string;
  resolution_notes: string | null;
  resolved_at: string | null;
  due_at: string | null;
  identity_verified_at: string | null;
  created_at: string;
  requester?: { name: string; email: string } | null;
  handler?: { name: string } | null;
}

interface PrivacyIncident {
  id: string;
  title: string;
  severity: string;
  status: string;
  description: string;
  remediation_notes: string | null;
  occurred_at: string | null;
  resolved_at: string | null;
  notified_at?: string | null;
  created_at: string;
  reporter?: { name: string; email: string } | null;
}

interface Compliance {
  privacy_legal_reviewed_at: string | null;
  privacy_dpa_reference: string | null;
  privacy_review_notes: string | null;
  has_legal_document?: boolean;
  privacy_legal_document_name?: string | null;
}

const REQUEST_TYPES: Record<string, string> = {
  access: 'Akses data',
  correction: 'Koreksi data',
  deletion: 'Penghapusan data',
  objection: 'Keberatan pemrosesan',
  withdrawal: 'Penarikan persetujuan',
};

const REQUEST_STATUSES: Record<string, string> = {
  open: 'Terbuka',
  in_progress: 'Diproses',
  completed: 'Selesai',
  rejected: 'Ditolak',
};

const SEVERITIES: Record<string, string> = {
  low: 'Rendah',
  medium: 'Sedang',
  high: 'Tinggi',
  critical: 'Kritis',
};

const INCIDENT_STATUSES: Record<string, string> = {
  open: 'Terbuka',
  investigating: 'Investigasi',
  contained: 'Terbatas',
  resolved: 'Selesai',
};

export function PrivacyCenterPage() {
  const { hasPermission, session } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('settings.manage');
  const [tab, setTab] = useState<'requests' | 'incidents' | 'compliance'>('requests');
  const [requestForm, setRequestForm] = useState({ type: 'correction', description: '' });
  const [requestStatuses, setRequestStatuses] = useState<Record<string, string>>({});
  const [requestNotes, setRequestNotes] = useState<Record<string, string>>({});
  const [requestVerified, setRequestVerified] = useState<Record<string, boolean>>({});
  const [incidentStatuses, setIncidentStatuses] = useState<Record<string, string>>({});
  const [incidentNotes, setIncidentNotes] = useState<Record<string, string>>({});
  const [incidentForm, setIncidentForm] = useState({ title: '', severity: 'medium', description: '', occurred_at: '' });
  const [complianceForm, setComplianceForm] = useState({ privacy_legal_reviewed_at: '', privacy_dpa_reference: '', privacy_review_notes: '' });
  const [legalDocument, setLegalDocument] = useState<File | null>(null);
  const [error, setError] = useState('');

  const requestsQuery = useQuery<{ data: PrivacyRequest[] }>({
    queryKey: ['privacy-requests'],
    queryFn: async () => (await api.get('/privacy/requests')).data,
  });
  const incidentsQuery = useQuery<{ data: PrivacyIncident[] }>({
    queryKey: ['privacy-incidents'],
    queryFn: async () => (await api.get('/privacy/incidents')).data,
    enabled: canManage,
  });
  const complianceQuery = useQuery<{ compliance: Compliance }>({
    queryKey: ['privacy-compliance'],
    queryFn: async () => {
      const data = (await api.get<{ compliance: Compliance }>('/privacy/compliance')).data;
      setComplianceForm({
        privacy_legal_reviewed_at: data.compliance.privacy_legal_reviewed_at?.slice(0, 10) ?? '',
        privacy_dpa_reference: data.compliance.privacy_dpa_reference ?? '',
        privacy_review_notes: data.compliance.privacy_review_notes ?? '',
      });

      return data;
    },
  });

  const createRequest = useMutation({
    mutationFn: async () => (await api.post('/privacy/requests', requestForm)).data,
    onSuccess: (result) => {
      toast.showToast(result.message);
      setRequestForm({ type: 'correction', description: '' });
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['privacy-requests'] });
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  const updateRequest = useMutation({
    mutationFn: async ({ id, status, notes, identityVerified }: { id: string; status: string; notes: string; identityVerified?: boolean }) =>
      (await api.put(`/privacy/requests/${id}`, {
        status,
        resolution_notes: notes || null,
        ...(identityVerified !== undefined ? { identity_verified: identityVerified } : {}),
      })).data,
    onSuccess: (result) => {
      toast.showToast(result.message);
      void queryClient.invalidateQueries({ queryKey: ['privacy-requests'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const createIncident = useMutation({
    mutationFn: async () =>
      (await api.post('/privacy/incidents', {
        title: incidentForm.title,
        severity: incidentForm.severity,
        description: incidentForm.description,
        occurred_at: incidentForm.occurred_at || null,
      })).data,
    onSuccess: (result) => {
      toast.showToast(result.message);
      setIncidentForm({ title: '', severity: 'medium', description: '', occurred_at: '' });
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['privacy-incidents'] });
    },
    onError: (exception) => setError(apiErrorMessage(exception)),
  });

  const updateIncident = useMutation({
    mutationFn: async ({ id, status, notes }: { id: string; status: string; notes: string }) =>
      (await api.put(`/privacy/incidents/${id}`, { status, remediation_notes: notes || null })).data,
    onSuccess: (result) => {
      toast.showToast(result.message);
      void queryClient.invalidateQueries({ queryKey: ['privacy-incidents'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const saveCompliance = useMutation({
    mutationFn: async () =>
      (await api.put('/privacy/compliance', {
        privacy_legal_reviewed_at: complianceForm.privacy_legal_reviewed_at || null,
        privacy_dpa_reference: complianceForm.privacy_dpa_reference || null,
        privacy_review_notes: complianceForm.privacy_review_notes || null,
      })).data,
    onSuccess: (result) => {
      toast.showToast(result.message);
      void queryClient.invalidateQueries({ queryKey: ['privacy-compliance'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const uploadDocument = useMutation({
    mutationFn: async () => {
      if (!legalDocument) {
        throw new Error('Pilih dokumen hukum/DPA terlebih dahulu.');
      }
      const formData = new FormData();
      formData.append('document', legalDocument);
      return (await api.post('/privacy/compliance/document', formData)).data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setLegalDocument(null);
      void queryClient.invalidateQueries({ queryKey: ['privacy-compliance'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  const rawRequests = requestsQuery.data as { data?: PrivacyRequest[] | { data?: PrivacyRequest[] } } | undefined;
  const rawIncidents = incidentsQuery.data as { data?: PrivacyIncident[] | { data?: PrivacyIncident[] } } | undefined;
  const requests = Array.isArray(rawRequests?.data)
    ? rawRequests.data
    : Array.isArray(rawRequests?.data?.data)
      ? rawRequests.data.data
      : [];
  const incidents = Array.isArray(rawIncidents?.data)
    ? rawIncidents.data
    : Array.isArray(rawIncidents?.data?.data)
      ? rawIncidents.data.data
      : [];

  return (
    <>
      <PageHeader
        eyebrow="Privasi"
        title="Privasi & Insiden"
        description="Catat permintaan hak subjek data, laporan dugaan insiden kebocoran, dan bukti peninjauan hukum/DPA RT."
        actions={
          <Link to="/privacy" target="_blank">
            <Button variant="secondary" icon="policy">Kebijakan privasi</Button>
          </Link>
        }
      />

      <Tabs
        tabs={[
          { id: 'requests', label: 'Permintaan data', icon: 'assignment_ind' },
          ...(canManage ? [{ id: 'incidents', label: 'Register insiden', icon: 'report_problem' }] : []),
          { id: 'compliance', label: 'Hukum & DPA', icon: 'gavel' },
        ]}
        value={tab}
        onChange={(value) => setTab(value as typeof tab)}
        variant="underline"
      />

      {error ? <InlineAlert tone="danger" icon="error">{error}</InlineAlert> : null}

      {tab === 'requests' ? (
        <div className="grid gap-gutter-lg lg:grid-cols-[360px_1fr]">
          <form
            className="surface-card flex flex-col gap-gutter-md p-gutter-lg"
            onSubmit={(event) => {
              event.preventDefault();
              createRequest.mutate();
            }}
          >
            <div>
              <h2 className="text-title-md text-on-surface">Ajukan permintaan</h2>
              <p className="text-body-sm text-on-surface-variant">
                Permintaan warga atau pengguna dicatat dan ditindaklanjuti pengurus RT.
              </p>
            </div>
            <Select
              label="Jenis permintaan"
              value={requestForm.type}
              onChange={(event) => setRequestForm((current) => ({ ...current, type: event.target.value }))}
              options={Object.entries(REQUEST_TYPES).map(([value, label]) => ({ value, label }))}
            />
            <Textarea
              label="Keterangan"
              rows={4}
              required
              value={requestForm.description}
              onChange={(event) => setRequestForm((current) => ({ ...current, description: event.target.value }))}
              placeholder="Jelaskan data yang ingin diakses/dikoreksi/dihapus."
            />
            <Button type="submit" icon="send" loading={createRequest.isPending}>Kirim permintaan</Button>
          </form>

          <div className="flex flex-col gap-gutter-md">
            {requestsQuery.isLoading ? <LoadingState /> : requestsQuery.isError ? <ErrorState message={apiErrorMessage(requestsQuery.error)} /> : requests.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">Belum ada permintaan privasi.</p>
            ) : requests.map((item) => (
              <article key={item.id} className="surface-card flex flex-col gap-gutter-sm p-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-title-md text-on-surface">{REQUEST_TYPES[item.type] ?? item.type}</p>
                    <p className="text-body-sm text-on-surface-variant">
                      {item.requester?.name ?? session?.user.name} · {formatDateTime(item.created_at)}
                    </p>
                  </div>
                  <Badge tone={item.status === 'completed' ? 'success' : item.status === 'rejected' ? 'danger' : 'warning'}>
                    {REQUEST_STATUSES[item.status] ?? item.status}
                  </Badge>
                </div>
                <p className="text-body-sm text-on-surface">{item.description}</p>
                {item.due_at ? (
                  <p className={`text-body-sm ${new Date(item.due_at) < new Date() && !['completed', 'rejected'].includes(item.status) ? 'font-semibold text-error' : 'text-on-surface-variant'}`}>
                    Tenggat: {formatDateTime(item.due_at)}
                    {new Date(item.due_at) < new Date() && !['completed', 'rejected'].includes(item.status) ? ' (terlambat)' : ''}
                  </p>
                ) : null}
                {item.identity_verified_at ? (
                  <p className="text-body-sm text-success">Identitas terverifikasi: {formatDateTime(item.identity_verified_at)}</p>
                ) : null}
                {item.resolution_notes ? (
                  <p className="text-body-sm text-on-surface-variant">Tindak lanjut: {item.resolution_notes}</p>
                ) : null}
                {canManage ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <Select
                        label="Status"
                        value={requestStatuses[item.id] ?? item.status}
                        onChange={(event) => setRequestStatuses((current) => ({ ...current, [item.id]: event.target.value }))}
                        options={Object.entries(REQUEST_STATUSES).map(([value, label]) => ({ value, label }))}
                        containerClassName="w-40"
                      />
                      <Input
                        label="Catatan penyelesaian"
                        value={requestNotes[item.id] ?? item.resolution_notes ?? ''}
                        onChange={(event) => setRequestNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                        containerClassName="min-w-[200px] flex-1"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={updateRequest.isPending}
                        onClick={() =>
                          updateRequest.mutate({
                            id: item.id,
                            status: requestStatuses[item.id] ?? item.status,
                            notes: requestNotes[item.id] ?? item.resolution_notes ?? '',
                            identityVerified: requestVerified[item.id] ?? Boolean(item.identity_verified_at),
                          })
                        }
                      >
                        Simpan
                      </Button>
                    </div>
                    <Checkbox
                      label="Identitas pemohon terverifikasi"
                      checked={requestVerified[item.id] ?? Boolean(item.identity_verified_at)}
                      onChange={(event) =>
                        setRequestVerified((current) => ({ ...current, [item.id]: event.target.checked }))
                      }
                    />
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'incidents' && canManage ? (
        <div className="grid gap-gutter-lg lg:grid-cols-[360px_1fr]">
          <form
            className="surface-card flex flex-col gap-gutter-md p-gutter-lg"
            onSubmit={(event) => {
              event.preventDefault();
              createIncident.mutate();
            }}
          >
            <div>
              <h2 className="text-title-md text-on-surface">Laporkan dugaan insiden</h2>
              <p className="text-body-sm text-on-surface-variant">Catat kebocoran, akses tidak sah, atau kehilangan data.</p>
            </div>
            <Input label="Judul insiden" required value={incidentForm.title} onChange={(event) => setIncidentForm((current) => ({ ...current, title: event.target.value }))} />
            <Select label="Tingkat keparahan" value={incidentForm.severity} onChange={(event) => setIncidentForm((current) => ({ ...current, severity: event.target.value }))} options={Object.entries(SEVERITIES).map(([value, label]) => ({ value, label }))} />
            <DateInput label="Tanggal kejadian" value={incidentForm.occurred_at} onChange={(value) => setIncidentForm((current) => ({ ...current, occurred_at: value }))} />
            <Textarea label="Deskripsi" rows={4} required value={incidentForm.description} onChange={(event) => setIncidentForm((current) => ({ ...current, description: event.target.value }))} />
            <Button type="submit" icon="report" loading={createIncident.isPending}>Catat insiden</Button>
          </form>

          <div className="flex flex-col gap-gutter-md">
            {incidentsQuery.isLoading ? <LoadingState /> : incidents.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">Belum ada insiden tercatat.</p>
            ) : incidents.map((incident) => (
              <article key={incident.id} className="surface-card flex flex-col gap-gutter-sm p-gutter-lg">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-title-md text-on-surface">{incident.title}</p>
                    <p className="text-body-sm text-on-surface-variant">
                      {SEVERITIES[incident.severity] ?? incident.severity} · {formatDateTime(incident.created_at)}
                    </p>
                  </div>
                  <Badge tone={incident.status === 'resolved' ? 'success' : incident.severity === 'critical' || incident.severity === 'high' ? 'danger' : 'warning'}>
                    {INCIDENT_STATUSES[incident.status] ?? incident.status}
                  </Badge>
                </div>
                <p className="text-body-sm text-on-surface">{incident.description}</p>
                {incident.notified_at ? (
                  <p className="text-body-sm text-success">Notifikasi terkirim: {formatDateTime(incident.notified_at)}</p>
                ) : null}
                {incident.remediation_notes ? <p className="text-body-sm text-on-surface-variant">Remediasi: {incident.remediation_notes}</p> : null}
                <div className="flex flex-wrap items-end gap-2">
                  <Select
                    label="Status"
                    value={incidentStatuses[incident.id] ?? incident.status}
                    onChange={(event) => setIncidentStatuses((current) => ({ ...current, [incident.id]: event.target.value }))}
                    options={Object.entries(INCIDENT_STATUSES).map(([value, label]) => ({ value, label }))}
                    containerClassName="w-40"
                  />
                  <Input
                    label="Catatan remediasi"
                    value={incidentNotes[incident.id] ?? incident.remediation_notes ?? ''}
                    onChange={(event) => setIncidentNotes((current) => ({ ...current, [incident.id]: event.target.value }))}
                    containerClassName="min-w-[200px] flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={updateIncident.isPending}
                    onClick={() =>
                      updateIncident.mutate({
                        id: incident.id,
                        status: incidentStatuses[incident.id] ?? incident.status,
                        notes: incidentNotes[incident.id] ?? incident.remediation_notes ?? '',
                      })
                    }
                  >
                    Simpan
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'compliance' ? (
        <form
          className="surface-card flex max-w-2xl flex-col gap-gutter-md p-gutter-lg"
          onSubmit={(event) => {
            event.preventDefault();
            saveCompliance.mutate();
          }}
        >
          <div>
            <h2 className="text-title-md text-on-surface">Bukti peninjauan hukum & DPA</h2>
            <p className="text-body-sm text-on-surface-variant">
              Catat tanggal tinjauan hukum dan referensi perjanjian pemrosesan data (DPA) RT. Data ini menjadi bukti kepatuhan internal.
            </p>
          </div>
          {complianceQuery.isLoading ? <LoadingState /> : (
            <>
              <DateInput
                label="Tanggal peninjauan hukum"
                value={complianceForm.privacy_legal_reviewed_at}
                onChange={(value) => setComplianceForm((current) => ({ ...current, privacy_legal_reviewed_at: value }))}
                disabled={!canManage}
              />
              <Input
                label="Referensi DPA / kontrak"
                value={complianceForm.privacy_dpa_reference}
                onChange={(event) => setComplianceForm((current) => ({ ...current, privacy_dpa_reference: event.target.value }))}
                disabled={!canManage}
                placeholder="Nomor kontrak/DPA"
              />
              <Textarea
                label="Catatan tinjauan"
                rows={3}
                value={complianceForm.privacy_review_notes}
                onChange={(event) => setComplianceForm((current) => ({ ...current, privacy_review_notes: event.target.value }))}
                disabled={!canManage}
              />
              {canManage ? (
                <>
                  <div className="flex flex-col gap-2">
                    <span className="text-label-sm text-on-surface-variant">Dokumen bukti hukum/DPA (PDF/gambar, maks. 5 MB)</span>
                    {complianceQuery.data?.compliance.has_legal_document ? (
                      <div className="flex flex-wrap items-center gap-2 text-body-sm text-on-surface-variant">
                        <span>{complianceQuery.data.compliance.privacy_legal_document_name ?? 'Dokumen tersimpan'}</span>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="download"
                          onClick={() => void downloadFile('/privacy/compliance/document', complianceQuery.data?.compliance.privacy_legal_document_name ?? 'dokumen-hukum-dpa')}
                        >
                          Unduh dokumen
                        </Button>
                      </div>
                    ) : (
                      <span className="text-body-sm text-outline">Belum ada dokumen diunggah.</span>
                    )}
                    <input
                      type="file"
                      accept="application/pdf,image/png,image/jpeg,image/webp"
                      onChange={(event) => setLegalDocument(event.target.files?.[0] ?? null)}
                      className="text-body-sm"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      icon="upload"
                      loading={uploadDocument.isPending}
                      onClick={() => uploadDocument.mutate()}
                    >
                      Unggah dokumen hukum/DPA
                    </Button>
                  </div>
                  <Button type="submit" icon="save" loading={saveCompliance.isPending}>Simpan bukti kepatuhan</Button>
                </>
              ) : (
                <InlineAlert tone="neutral" icon="lock">Hanya pemilik/admin RT yang dapat mengubah catatan kepatuhan.</InlineAlert>
              )}
            </>
          )}
        </form>
      ) : null}
    </>
  );
}
