import { useDeferredValue, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { AuditLog, Paginated } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { DateInput } from '../../components/ui/DateInput';
import { Modal } from '../../components/ui/Modal';
import { LocationMap } from '../../components/ui/LocationMap';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/Feedback';

const ACTION_TONES: Record<string, 'primary' | 'success' | 'warning' | 'danger' | 'secondary' | 'neutral'> = {
  created: 'success',
  updated: 'primary',
  deleted: 'danger',
  deactivated: 'warning',
  cancelled: 'danger',
  recorded: 'success',
  generated: 'primary',
  exported: 'secondary',
  import: 'secondary',
  login: 'neutral',
  logout: 'neutral',
};

function formatCoordinate(value: number | null | undefined): string {
  return value === null || value === undefined || Number.isNaN(Number(value)) ? '—' : Number(value).toFixed(6);
}

function actionTone(action: string) {
  const key = Object.keys(ACTION_TONES).find((candidate) => action.includes(candidate));

  return key ? ACTION_TONES[key] : 'neutral';
}

interface AuditPageProps {
  endpoint?: string;
  showTenant?: boolean;
  title?: string;
  description?: string;
  eyebrow?: string;
  embedded?: boolean;
}

export function AuditPage({
  endpoint = '/audit-logs',
  showTenant = false,
  title = 'Audit Aktivitas',
  description = 'Jejak perubahan data penting, ekspor, dan aktivitas akun. Nilai NIK/KK dan kredensial tidak ditulis ke audit.',
  eyebrow = 'Pengaturan',
  embedded = false,
}: AuditPageProps) {
  const [action, setAction] = useState('');
  const deferredAction = useDeferredValue(action);
  const [entity, setEntity] = useState('');
  const deferredEntity = useDeferredValue(entity);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AuditLog | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery<Paginated<AuditLog>>({
    queryKey: ['audit-logs', endpoint, page, deferredAction, deferredEntity, dateFrom, dateTo],
    queryFn: async () => {
      const response = await api.get<Paginated<AuditLog>>(endpoint, {
        params: {
          page,
          action: deferredAction || undefined,
          entity_type: deferredEntity || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          per_page: 20,
        },
      });

      return response.data;
    },
  });

  return (
    <>
      {!embedded ? <PageHeader eyebrow={eyebrow} title={title} description={description} /> : null}

      <section className="surface-card overflow-hidden">
        <div className="flex flex-col gap-gutter-sm border-b border-outline-variant p-gutter-md xl:flex-row xl:items-end">
          <div className="w-full xl:max-w-xs">
            <Input
              icon="search"
              label="Aksi"
              placeholder="Contoh: resident.updated"
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="w-full xl:max-w-xs">
            <Input
              label="Entitas"
              placeholder="Contoh: Household / Resident"
              value={entity}
              onChange={(event) => {
                setEntity(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <DateInput
            label="Dari tanggal"
            value={dateFrom}
            onChange={(value) => {
              setDateFrom(value);
              setPage(1);
            }}
            containerClassName="w-full xl:w-40"
          />
          <DateInput
            label="Sampai"
            value={dateTo}
            onChange={(value) => {
              setDateTo(value);
              setPage(1);
            }}
            containerClassName="w-full xl:w-40"
          />
          <Button
            variant="ghost"
            icon="restart_alt"
            className="xl:mb-0.5"
            onClick={() => {
              setAction('');
              setEntity('');
              setDateFrom('');
              setDateTo('');
              setPage(1);
            }}
          >
            Reset
          </Button>
        </div>

        {isLoading ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />
        ) : !data || data.data.length === 0 ? (
          <EmptyState icon="history" title="Belum ada aktivitas tercatat" description="Audit akan terisi saat pengguna mengubah data penting atau mengekspor laporan." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Pengguna</th>
                    {showTenant ? <th>Tenant</th> : null}
                    <th>Aksi</th>
                    <th>Entitas</th>
                    <th className="hidden lg:table-cell">Latitude / Longitude</th>
                    <th className="hidden md:table-cell">Metadata</th>
                    <th className="text-right">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap text-on-surface-variant">{formatDateTime(log.created_at)}</td>
                      <td className="text-on-surface">{log.user?.name ?? 'Sistem'}</td>
                      {showTenant ? <td className="text-on-surface-variant">{log.tenant?.name ?? '—'}</td> : null}
                      <td>
                        <Badge tone={actionTone(log.action)}>{log.action}</Badge>
                      </td>
                      <td className="text-on-surface-variant">
                        {log.entity_type || '—'}
                        {log.entity_id ? (
                          <span className="block font-mono text-[10px] text-outline">{log.entity_id.slice(0, 12)}…</span>
                        ) : null}
                      </td>
                      <td className="hidden font-mono text-mono-md tabular-nums text-on-surface-variant lg:table-cell">
                        {log.latitude !== null && log.longitude !== null
                          ? `${formatCoordinate(log.latitude)}, ${formatCoordinate(log.longitude)}`
                          : '—'}
                      </td>
                      <td className="hidden max-w-[240px] md:table-cell">
                        <span className="line-clamp-2 font-mono text-[11px] text-on-surface-variant">
                          {log.metadata ? JSON.stringify(log.metadata) : '—'}
                        </span>
                      </td>
                      <td className="text-right">
                        <IconButton icon="visibility" label="Lihat metadata" onClick={() => setDetail(log)} />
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
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Detail audit"
        description={detail ? `${detail.action} · ${formatDateTime(detail.created_at)}` : undefined}
        size="md"
        footer={<Button variant="secondary" onClick={() => setDetail(null)}>Tutup</Button>}
      >
        {detail ? (
          <div className="flex flex-col gap-gutter-md">
            <div className="grid gap-gutter-md sm:grid-cols-2">
              {[
                ['Pengguna', detail.user?.name ?? 'Sistem'],
                ['Aksi', detail.action],
                ['Entitas', detail.entity_type],
                ['ID entitas', detail.entity_id ?? '—'],
                ['IP', detail.ip_address ?? '—'],
                ['Latitude', formatCoordinate(detail.latitude)],
                ['Longitude', formatCoordinate(detail.longitude)],
                ['Waktu', formatDateTime(detail.created_at)],
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <span className="text-label-sm text-on-surface-variant">{label}</span>
                  <span className="break-all text-body-sm text-on-surface">{value}</span>
                </div>
              ))}
            </div>
            {detail.latitude !== null && detail.longitude !== null ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-label-sm text-on-surface-variant">Pin lokasi akses</span>
                <LocationMap latitude={detail.latitude} longitude={detail.longitude} />
                <span className="font-mono text-label-sm text-on-surface-variant">
                  {formatCoordinate(detail.latitude)}, {formatCoordinate(detail.longitude)}
                </span>
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <span className="text-label-sm text-on-surface-variant">Metadata</span>
              <pre className="scrollbar-thin max-h-64 overflow-auto rounded border border-outline-variant bg-surface-container-low p-3 font-mono text-[11px] text-on-surface">
                {JSON.stringify(detail.metadata ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

