import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import type { LetterRequest, LetterTemplate, Paginated, ResidentOption } from '../../types';
import { renderTemplate, sampleTemplateValues, sanitizeTemplateHtml } from '../../lib/letterTemplate';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

const LETTER_TYPES = [
  { value: 'domisili', label: 'Surat Pengantar Domisili' },
  { value: 'usaha', label: 'Surat Pengantar Usaha' },
  { value: 'tidak_mampu', label: 'Surat Pengantar Keterangan Sosial' },
  { value: 'pengantar_umum', label: 'Surat Pengantar Umum' },
  { value: 'lainnya', label: 'Surat Pengantar Lainnya' },
] as const;

const todayIso = new Date().toISOString().slice(0, 10);

const emptyForm = {
  resident_id: '',
  letter_type: 'domisili',
  letter_template_id: '',
  recipient: '',
  purpose: '',
  letter_date: todayIso,
  nama_usaha: '',
  alamat_usaha: '',
  nama_sekolah: '',
  tujuan_instansi: '',
  keterangan: '',
};

type LetterForm = typeof emptyForm;

export function LettersPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [letterType, setLetterType] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<LetterForm>(emptyForm);
  const [formError, setFormError] = useState('');

  const canManage = hasPermission('letters.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<LetterRequest>>({
    queryKey: ['letters', page, deferredSearch, letterType],
    queryFn: async () => {
      const response = await api.get<Paginated<LetterRequest>>('/letters', {
        params: {
          page,
          q: deferredSearch || undefined,
          letter_type: letterType || undefined,
          per_page: 15,
        },
      });

      return response.data;
    },
  });

  const residentOptionsQuery = useQuery<ResidentOption[]>({
    queryKey: ['letter-resident-options'],
    queryFn: async () => {
      const response = await api.get<{ data: ResidentOption[] }>('/residents/options', {
        params: { limit: 100 },
      });

      return response.data.data;
    },
    enabled: formOpen,
    staleTime: 60_000,
  });

  const templatesQuery = useQuery<LetterTemplate[]>({
    queryKey: ['letter-templates', 'active'],
    queryFn: async () => {
      const response = await api.get<Paginated<LetterTemplate>>('/letter-templates', {
        params: { active_only: 1, per_page: 100 },
      });

      return response.data.data;
    },
    enabled: formOpen,
    staleTime: 60_000,
  });

  const selectedResident = useMemo(
    () => residentOptionsQuery.data?.find((resident) => resident.id === form.resident_id),
    [form.resident_id, residentOptionsQuery.data],
  );

  const selectedTemplate = useMemo(
    () => templatesQuery.data?.find((template) => template.id === form.letter_template_id),
    [form.letter_template_id, templatesQuery.data],
  );

  const templatePreview = useMemo(() => {
    if (!selectedTemplate) {
      return '';
    }

    const values = sampleTemplateValues({
      nama: selectedResident?.full_name ?? 'Nama warga',
      nik: selectedResident?.nik_full ?? selectedResident?.nik ?? 'NIK warga',
      kk: selectedResident?.kk_number ?? 'Nomor KK',
      alamat: selectedResident?.address ?? 'Alamat warga',
      keperluan: form.purpose || 'Keperluan surat',
      tujuan: form.recipient || 'Tujuan surat',
      qrcode: '<span style="display:inline-block;border:1px dashed #94a3b8;padding:8px;font-size:10px">QR verifikasi</span>',
    });

    return renderTemplate(sanitizeTemplateHtml(selectedTemplate.content), values);
  }, [form.purpose, form.recipient, selectedResident, selectedTemplate]);

  const saveMutation = useMutation({
    mutationFn: async (payload: LetterForm) => {
      const details: Record<string, string> = {};

      if (payload.nama_usaha) details.nama_usaha = payload.nama_usaha;
      if (payload.alamat_usaha) details.alamat_usaha = payload.alamat_usaha;
      if (payload.nama_sekolah) details.nama_sekolah = payload.nama_sekolah;
      if (payload.tujuan_instansi) details.tujuan_instansi = payload.tujuan_instansi;
      if (payload.keterangan) details.keterangan = payload.keterangan;

      const response = await api.post<{ letter: LetterRequest; message: string }>('/letters', {
        resident_id: payload.resident_id,
        letter_type: payload.letter_type,
        letter_template_id: payload.letter_template_id || null,
        recipient: payload.recipient || null,
        purpose: payload.purpose,
        letter_date: payload.letter_date,
        details: Object.keys(details).length > 0 ? details : null,
      });

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setFormOpen(false);
      setForm(emptyForm);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['letters'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  function openCreate() {
    setForm({ ...emptyForm, letter_date: todayIso });
    setFormError('');
    setFormOpen(true);
  }

  async function handleDownload(letter: LetterRequest, format: 'pdf' | 'docx') {
    try {
      await downloadFile(`/letters/${letter.id}/${format}`, `surat-${letter.letter_number}.${format}`);
      toast.showToast(`Surat ${format.toUpperCase()} sedang diunduh.`, 'info');
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    }
  }

  const setField =
    (field: keyof LetterForm) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      setForm((current) => ({ ...current, [field]: event.target.value }));
    };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    saveMutation.mutate(form);
  };

  return (
    <>
      <PageHeader
        eyebrow="Administrasi"
        title="Surat Pengantar"
        description="Buat surat pengantar RT berdasarkan kebutuhan warga. Unduh sebagai Word untuk diedit atau PDF untuk dicetak."
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('letter_templates.view') ? (
              <Link to="/app/letter-templates">
                <Button variant="secondary" icon="article">
                  Master template
                </Button>
              </Link>
            ) : null}
            {canManage ? (
              <Button icon="add" onClick={openCreate}>
                Buat surat
              </Button>
            ) : null}
          </div>
        }
      />

      <InlineAlert tone="warning" icon="lock">
        Surat pengantar memuat NIK dan nomor KK lengkap. Menu ini hanya tersedia untuk Ketua RT dan berkas yang diunduh
        harus disimpan secara aman.
      </InlineAlert>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-col gap-gutter-sm sm:flex-row sm:items-center">
            <div className="w-full sm:max-w-sm">
              <Input
                icon="search"
                placeholder="Cari nomor surat, nama warga, atau keperluan."
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                aria-label="Cari surat"
              />
            </div>
            <div className="w-full sm:w-56">
              <Select
                value={letterType}
                onChange={(event) => {
                  setLetterType(event.target.value);
                  setPage(1);
                }}
                placeholder="Semua jenis surat"
                options={LETTER_TYPES.map((type) => ({ value: type.value, label: type.label }))}
                aria-label="Filter jenis surat"
              />
            </div>
          </div>
          <span className="text-body-sm text-on-surface-variant">{data?.total ?? 0} surat tercatat</span>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="description"
            title="Belum ada surat pengantar"
            description="Buat surat pertama untuk keperluan domisili, usaha, atau pengantar umum warga."
            action={canManage ? <Button icon="add" onClick={openCreate}>Buat surat</Button> : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Nomor / tanggal</th>
                    <th>Jenis surat</th>
                    <th>Warga</th>
                    <th className="hidden lg:table-cell">Keperluan</th>
                    <th className="hidden md:table-cell">Dibuat oleh</th>
                    <th className="text-right">Unduh</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((letter) => (
                    <tr key={letter.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-mono text-mono-md text-on-surface">{letter.letter_number}</span>
                          <span className="text-body-sm text-on-surface-variant">{formatDate(letter.letter_date)}</span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={letter.letter_type === 'domisili' ? 'primary' : letter.letter_type === 'usaha' ? 'secondary' : 'neutral'}>
                          {letter.type_label}
                        </Badge>
                      </td>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{letter.resident?.full_name ?? '-'}</span>
                          <span className="text-body-sm text-on-surface-variant">{letter.household?.address ?? '-'}</span>
                        </div>
                      </td>
                      <td className="hidden max-w-[280px] lg:table-cell">
                        <span className="line-clamp-2 text-on-surface-variant">{letter.purpose}</span>
                      </td>
                      <td className="hidden text-on-surface-variant md:table-cell">{letter.created_by ?? '-'}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="secondary" icon="picture_as_pdf" onClick={() => void handleDownload(letter, 'pdf')}>
                            PDF
                          </Button>
                          <Button size="sm" variant="secondary" icon="description" onClick={() => void handleDownload(letter, 'docx')}>
                            Word
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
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
        title="Buat Surat Pengantar"
        description="Pilih warga pemohon dan jenis surat. Nomor surat dibuat otomatis berdasarkan urutan dan tahun."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="letter-form" icon="draft" loading={saveMutation.isPending}>
              Buat & simpan
            </Button>
          </>
        }
      >
        <form id="letter-form" onSubmit={submit} className="flex flex-col gap-gutter-lg">
          {formError ? <InlineAlert tone="danger" icon="error">{formError}</InlineAlert> : null}

          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Select
              label="Warga pemohon"
              value={form.resident_id}
              onChange={setField('resident_id')}
              required
              placeholder={residentOptionsQuery.isLoading ? 'Memuat warga…' : 'Pilih warga'}
              options={(residentOptionsQuery.data ?? []).map((resident) => ({
                value: resident.id,
                label: `${resident.full_name} — ${resident.nik}`,
              }))}
              hint="Data warga aktif yang sudah terhubung ke KK."
            />
            <Select label="Jenis surat" value={form.letter_type} onChange={setField('letter_type')} required>
              {LETTER_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </Select>
            <Select
              label="Master template"
              value={form.letter_template_id}
              onChange={setField('letter_template_id')}
              placeholder="Gunakan format bawaan"
              options={(templatesQuery.data ?? []).map((template) => ({
                value: template.id,
                label: `${template.name} (${template.category_label})`,
              }))}
              hint="Pilih template yang sudah dibuat pada menu Master Template."
              containerClassName="sm:col-span-2"
            />
          </div>

          {selectedResident ? (
            <div className="rounded border border-outline-variant bg-surface-container-low p-3 text-body-sm">
              <p className="font-medium text-on-surface">{selectedResident.full_name}</p>
              <p className="text-on-surface-variant">
                KK {selectedResident.kk_number ?? '-'} · {selectedResident.address ?? '-'}
              </p>
            </div>
          ) : null}

          {selectedTemplate ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-sm text-on-surface-variant">Pratinjau template</span>
                <Badge tone="primary">{selectedTemplate.category_label}</Badge>
              </div>
              <div className="max-h-[300px] overflow-y-auto rounded border border-outline-variant bg-white p-gutter-md">
                <div className="letter-preview text-body-sm text-slate-900" dangerouslySetInnerHTML={{ __html: templatePreview }} />
              </div>
            </div>
          ) : null}

          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Input
              label="Ditujukan kepada"
              value={form.recipient}
              onChange={setField('recipient')}
              placeholder="Contoh: Kepala Kelurahan Cipadung"
            />
            <DateInput
              label="Tanggal surat"
              value={form.letter_date}
              onChange={(value) => setForm((current) => ({ ...current, letter_date: value }))}
              required
            />
          </div>

          <Textarea
            label="Keperluan surat"
            value={form.purpose}
            onChange={setField('purpose')}
            required
            placeholder="Jelaskan keperluan warga secara singkat, misalnya pengurusan administrasi kependudukan."
            hint="Teks ini akan tampil pada bagian keperluan surat."
          />

          {form.letter_type === 'usaha' ? (
            <div className="grid gap-gutter-md sm:grid-cols-2">
              <Input label="Nama usaha" value={form.nama_usaha} onChange={setField('nama_usaha')} placeholder="Nama usaha / toko" />
              <Input label="Alamat usaha" value={form.alamat_usaha} onChange={setField('alamat_usaha')} placeholder="Alamat lokasi usaha" />
            </div>
          ) : null}

          {form.letter_type === 'tidak_mampu' ? (
            <Textarea
              label="Keterangan tambahan"
              value={form.keterangan}
              onChange={setField('keterangan')}
              placeholder="Keterangan kondisi sosial yang relevan."
            />
          ) : null}

          {form.letter_type === 'pengantar_umum' ? (
            <Input
              label="Tujuan instansi"
              value={form.tujuan_instansi}
              onChange={setField('tujuan_instansi')}
              placeholder="Contoh: Bank / sekolah / instansi tujuan"
            />
          ) : null}

          {form.letter_type === 'lainnya' ? (
            <Textarea
              label="Keterangan / rincian kebutuhan"
              value={form.keterangan}
              onChange={setField('keterangan')}
              placeholder="Tambahkan rincian yang perlu dicantumkan pada surat."
            />
          ) : null}

          {form.letter_type === 'domisili' ? (
            <Textarea
              label="Keterangan tambahan (opsional)"
              value={form.keterangan}
              onChange={setField('keterangan')}
              placeholder="Catatan tambahan bila diperlukan."
            />
          ) : null}
        </form>
      </Modal>
    </>
  );
}
