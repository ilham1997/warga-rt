import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import type { LetterTemplate, Paginated } from '../../types';
import {
  DEFAULT_TEMPLATE,
  TEMPLATE_CATEGORIES,
  TEMPLATE_TOKENS,
  renderTemplate,
  sampleTemplateValues,
  sanitizeTemplateHtml,
} from '../../lib/letterTemplate';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox, Input, Select } from '../../components/ui/Input';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

interface TemplateForm {
  name: string;
  category: string;
  content: string;
  is_active: boolean;
}

const emptyForm: TemplateForm = {
  name: '',
  category: 'domisili',
  content: DEFAULT_TEMPLATE,
  is_active: true,
};

export function LetterTemplatesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<LetterTemplate | null>(null);
  const [form, setForm] = useState<TemplateForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<LetterTemplate | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const canManage = hasPermission('letter_templates.manage');

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<LetterTemplate>>({
    queryKey: ['letter-templates'],
    queryFn: async () => {
      const response = await api.get<Paginated<LetterTemplate>>('/letter-templates', {
        params: { per_page: 50 },
      });

      return response.data;
    },
  });

  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.innerHTML = form.content;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorOpen, editing?.id]);

  const preview = useMemo(
    () =>
      renderTemplate(
        sanitizeTemplateHtml(form.content || '<p>Belum ada isi template.</p>'),
        sampleTemplateValues({ qrcode: '<span style="display:inline-block;border:1px dashed #94a3b8;padding:12px;font-size:10px">QR verifikasi</span>' }),
      ),
    [form.content],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        category: form.category,
        content: form.content,
        is_active: form.is_active,
      };

      if (editing) {
        const response = await api.put<{ message: string }>(`/letter-templates/${editing.id}`, payload);

        return response.data;
      }

      const response = await api.post<{ message: string }>('/letter-templates', payload);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message);
      setEditorOpen(false);
      setEditing(null);
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: ['letter-templates'] });
    },
    onError: (exception) => setFormError(apiErrorMessage(exception)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (template: LetterTemplate) => {
      const response = await api.delete<{ message: string }>(`/letter-templates/${template.id}`);

      return response.data;
    },
    onSuccess: (result) => {
      toast.showToast(result.message, 'info');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['letter-templates'] });
    },
    onError: (exception) => toast.showToast(apiErrorMessage(exception), 'error'),
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setEditorOpen(true);
  }

  function openEdit(template: LetterTemplate) {
    setEditing(template);
    setForm({
      name: template.name,
      category: template.category,
      content: template.content,
      is_active: template.is_active,
    });
    setFormError('');
    setEditorOpen(true);
  }

  function runCommand(command: string, value?: string) {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    const html = editorRef.current?.innerHTML;
    setForm((current) => ({ ...current, content: html ?? current.content }));
  }

  function insertToken(token: string) {
    editorRef.current?.focus();
    document.execCommand('insertText', false, token);
    const html = editorRef.current?.innerHTML;
    setForm((current) => ({ ...current, content: html ?? current.content }));
  }

  return (
    <>
      <PageHeader
        eyebrow="Administrasi"
        title="Master Template Surat"
        description="Susun format surat dengan editor WYSIWYG, gunakan placeholder data warga, dan lihat pratinjau realtime sebelum menyimpan."
        actions={
          canManage ? (
            <Button icon="add" onClick={openCreate}>
              Buat template
            </Button>
          ) : null
        }
      />

      <InlineAlert tone="neutral" icon="info">
        Template yang aktif dapat dipilih saat membuat surat atau saat warga mengajukan surat dari portal. Placeholder
        akan diganti otomatis dengan data pemohon saat surat dibuat.
      </InlineAlert>

      <section className="surface-card overflow-hidden">
        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState
            icon="article"
            title="Belum ada master template"
            description="Buat template pertama untuk menyeragamkan format surat pengantar RT."
            action={canManage ? <Button icon="add" onClick={openCreate}>Buat template</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Nama template</th>
                  <th>Kategori</th>
                  <th className="hidden sm:table-cell">Dibuat</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((template) => (
                  <tr key={template.id}>
                    <td>
                      <div className="flex flex-col">
                        <span className="font-medium text-on-surface">{template.name}</span>
                        <span className="text-body-sm text-on-surface-variant">Placeholder siap pakai</span>
                      </div>
                    </td>
                    <td>
                      <Badge tone="primary">
                        {TEMPLATE_CATEGORIES.find((item) => item.value === template.category)?.label ?? template.category}
                      </Badge>
                    </td>
                    <td className="hidden text-on-surface-variant sm:table-cell">{formatDate(template.created_at)}</td>
                    <td>
                      <Badge tone={template.is_active ? 'success' : 'neutral'}>{template.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {canManage ? (
                          <>
                            <IconButton icon="edit" label="Ubah template" onClick={() => openEdit(template)} />
                            <IconButton icon="delete" label="Hapus template" onClick={() => setDeleteTarget(template)} />
                          </>
                        ) : (
                          <span className="text-body-sm text-outline">Hanya lihat</span>
                        )}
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
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Ubah Master Template' : 'Buat Master Template'}
        description="Gunakan toolbar untuk memformat teks, lalu klik placeholder untuk menyisipkan data otomatis."
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditorOpen(false)}>
              Batal
            </Button>
            <Button
              icon="save"
              loading={saveMutation.isPending}
              onClick={() => {
                setFormError('');
                setForm((current) => ({ ...current, content: editorRef.current?.innerHTML ?? current.content }));
                saveMutation.mutate();
              }}
            >
              Simpan template
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {formError ? <InlineAlert tone="danger" icon="error">{formError}</InlineAlert> : null}

          <div className="grid gap-gutter-md sm:grid-cols-2">
            <Input
              label="Nama template"
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              required
              placeholder="Contoh: Surat Domisili Standar"
            />
            <Select
              label="Kategori format"
              value={form.category}
              onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
              required
              options={TEMPLATE_CATEGORIES}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {TEMPLATE_TOKENS.map((item) => (
              <button
                key={item.token}
                type="button"
                className="rounded border border-outline-variant bg-surface-container-low px-2 py-1 font-mono text-[11px] text-on-surface-variant hover:border-primary hover:text-primary"
                onClick={() => insertToken(item.token)}
                title={`Sisipkan ${item.label}`}
              >
                {item.token}
              </button>
            ))}
          </div>

          <div className="grid gap-gutter-md xl:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="text-label-sm text-on-surface-variant">Editor WYSIWYG</span>
              <div className="flex flex-wrap gap-1 rounded-t border border-b-0 border-outline-variant bg-surface-container-low p-1.5">
                {[
                  ['bold', 'format_bold', 'Tebal'],
                  ['italic', 'format_italic', 'Miring'],
                  ['underline', 'format_underlined', 'Garis bawah'],
                  ['insertUnorderedList', 'format_list_bulleted', 'Daftar'],
                  ['insertOrderedList', 'format_list_numbered', 'Daftar bernomor'],
                  ['justifyLeft', 'format_align_left', 'Kiri'],
                  ['justifyCenter', 'format_align_center', 'Tengah'],
                  ['justifyRight', 'format_align_right', 'Kanan'],
                  ['removeFormat', 'format_clear', 'Hapus format'],
                ].map(([command, icon, label]) => (
                  <IconButton
                    key={command}
                    icon={icon}
                    label={label}
                    onClick={() => runCommand(command)}
                    className="!border-transparent"
                  />
                ))}
              </div>
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={(event) => {
                  const html = event.currentTarget.innerHTML;
                  setForm((current) => ({ ...current, content: html }));
                }}
                className="prose-editor min-h-[360px] overflow-y-auto rounded-b border border-outline-variant bg-surface-container-lowest p-gutter-md text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/10"
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-label-sm text-on-surface-variant">Pratinjau realtime</span>
              <div className="min-h-[360px] overflow-y-auto rounded border border-outline-variant bg-white p-gutter-lg shadow-sm">
                <div
                  className="letter-preview text-body-sm text-slate-900"
                  dangerouslySetInnerHTML={{ __html: preview }}
                />
              </div>
            </div>
          </div>

          <Checkbox
            label="Aktifkan template"
            hint="Template aktif muncul pada pilihan pembuatan surat."
            checked={form.is_active}
            onChange={(event) => setForm((current) => ({ ...current, is_active: event.target.checked }))}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus template?"
        description={`Template "${deleteTarget?.name ?? ''}" akan dihapus. Surat yang sudah dibuat tetap tersimpan.`}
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
