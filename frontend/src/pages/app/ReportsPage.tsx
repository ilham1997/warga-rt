import { useDeferredValue, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, apiErrorMessage, downloadFile } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatCurrency, formatDate, formatNumber } from '../../lib/format';
import type { FinanceReport, HouseholdsReportResponse, Paginated, PopulationReport, Resident, SocialReport } from '../../types';
import { PARTICIPATION_STATUSES, RELATIONSHIP_LABELS, STATUS_TONES } from '../../lib/constants';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Tabs } from '../../components/ui/Tabs';
import { Badge } from '../../components/ui/Badge';
import { Pagination } from '../../components/ui/Pagination';
import { Icon } from '../../components/ui/Icon';
import { ProgressBar } from '../../components/ui/StatCard';
import { EmptyState, ErrorState, InlineAlert, LoadingState } from '../../components/ui/Feedback';
import { useToast } from '../../components/ui/Toast';

type ReportTab = 'population' | 'households' | 'residents' | 'finance' | 'social';

const defaultFrom = `${new Date().getFullYear()}-01`;
const defaultTo = new Date().toISOString().slice(0, 7);

export function ReportsPage() {
  const { hasPermission, session } = useAuth();
  const toast = useToast();
  const advancedReports = session?.entitlement?.features?.advanced_reports === 'true';
  const expiredOwnerMode =
    session?.entitlement?.source === null &&
    (session?.membership?.role === 'owner' || (session?.membership?.roles ?? []).includes('owner') || hasPermission('sensitive.view'));
  const canAdvancedReports = advancedReports || expiredOwnerMode;
  const [searchParams, setSearchParams] = useSearchParams();

  const tabs = useMemo(
    () =>
      [
        { id: 'population', label: 'Kependudukan', icon: 'groups', allowed: hasPermission('reports.population') },
        { id: 'households', label: 'Per KK', icon: 'family_restroom', allowed: canAdvancedReports && hasPermission('reports.population') },
        { id: 'residents', label: 'Daftar Warga', icon: 'groups', allowed: hasPermission('reports.population') },
        { id: 'finance', label: 'Iuran & keuangan', icon: 'payments', allowed: canAdvancedReports && hasPermission('reports.finance') },
        { id: 'social', label: 'Sosial (terbatas)', icon: 'volunteer_activism', allowed: canAdvancedReports && hasPermission('reports.social') },
      ].filter((item) => item.allowed),
    [hasPermission, canAdvancedReports],
  );

  const requestedTab = searchParams.get('tab');
  const allowedRequestedTab = tabs.some((item) => item.id === requestedTab) ? (requestedTab as ReportTab) : null;
  const fallbackTab: ReportTab = hasPermission('reports.population')
    ? 'population'
    : canAdvancedReports && hasPermission('reports.finance')
      ? 'finance'
      : canAdvancedReports && hasPermission('reports.social')
        ? 'social'
        : 'population';
  const [tabOverride, setTabOverride] = useState<ReportTab | null>(null);
  const tab = allowedRequestedTab ?? tabOverride ?? fallbackTab;

  const changeTab = (value: string) => {
    setTabOverride(value as ReportTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', value);
    setSearchParams(nextParams, { replace: true });
  };

  const [range, setRange] = useState({ from: defaultFrom, to: defaultTo });
  const [draftRange, setDraftRange] = useState({ from: defaultFrom, to: defaultTo });
  const [householdSearch, setHouseholdSearch] = useState('');
  const deferredHouseholdSearch = useDeferredValue(householdSearch);
  const [householdPage, setHouseholdPage] = useState(1);
  const [residentSearch, setResidentSearch] = useState('');
  const deferredResidentSearch = useDeferredValue(residentSearch);
  const [residentPage, setResidentPage] = useState(1);

  const populationQuery = useQuery<PopulationReport>({
    queryKey: ['reports', 'population'],
    queryFn: async () => {
      const response = await api.get<PopulationReport>('/reports/population');

      return response.data;
    },
    enabled: tab === 'population' && hasPermission('reports.population'),
  });

  const householdsQuery = useQuery<HouseholdsReportResponse>({
    queryKey: ['reports', 'households', householdPage, deferredHouseholdSearch],
    queryFn: async () => {
      const response = await api.get<HouseholdsReportResponse>('/reports/households', {
        params: {
          page: householdPage,
          q: deferredHouseholdSearch || undefined,
          per_page: 10,
        },
      });

      return response.data;
    },
    enabled: tab === 'households' && hasPermission('reports.population'),
  });

  const residentsQuery = useQuery<Paginated<Resident>>({
    queryKey: ['reports', 'residents', residentPage, deferredResidentSearch],
    queryFn: async () => {
      const response = await api.get<Paginated<Resident>>('/residents', {
        params: { page: residentPage, q: deferredResidentSearch || undefined, per_page: 25 },
      });

      return response.data;
    },
    enabled: tab === 'residents' && hasPermission('reports.population'),
  });

  const financeQuery = useQuery<FinanceReport>({
    queryKey: ['reports', 'finance', range],
    queryFn: async () => {
      const response = await api.get<FinanceReport>('/reports/finance', {
        params: { period_from: range.from, period_to: range.to },
      });

      return response.data;
    },
    enabled: tab === 'finance' && hasPermission('reports.finance'),
  });

  const socialQuery = useQuery<SocialReport>({
    queryKey: ['reports', 'social'],
    queryFn: async () => {
      const response = await api.get<SocialReport>('/reports/social');

      return response.data;
    },
    enabled: tab === 'social' && hasPermission('reports.social'),
  });

  async function handleDownload(path: string, filename: string) {
    try {
      await downloadFile(path, filename);
      toast.showToast('Berkas ekspor sedang diunduh. Aktivitas ekspor tercatat di audit.', 'info');
    } catch (exception) {
      toast.showToast(apiErrorMessage(exception), 'error');
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Laporan"
        title="Rekap & Ekspor"
        description="Rekap kependudukan, keuangan iuran, dan data sosial. Ekspor hanya tersedia sesuai izin dan tercatat dalam audit aktivitas."
      />

      <Tabs tabs={tabs} value={tab} onChange={changeTab} variant="underline" />

      {expiredOwnerMode ? (
        <InlineAlert tone="warning" icon="shield">
          Masa aktif langganan telah berakhir. Sebagai pemilik RT, Anda tetap dapat melihat dan mengekspor data sesuai
          kebijakan; operasi tulis dibatasi sampai paket diperpanjang.
        </InlineAlert>
      ) : null}

      {tab === 'population' ? (
        populationQuery.isLoading ? (
          <LoadingState />
        ) : populationQuery.isError || !populationQuery.data ? (
          <ErrorState message={apiErrorMessage(populationQuery.error)} onRetry={() => void populationQuery.refetch()} />
        ) : (
          <PopulationReportView
            report={populationQuery.data}
            canExportHouseholds={hasPermission('exports.population')}
            canExportResidents={hasPermission('exports.population')}
            onDownload={handleDownload}
          />
        )
      ) : null}

      {tab === 'households' ? (
        <div className="flex flex-col gap-gutter-lg">
          <section className="surface-card flex flex-col gap-gutter-sm p-gutter-md sm:flex-row sm:items-end">
            <Input
              label="Cari keluarga"
              icon="search"
              placeholder="Nama kepala keluarga, alamat, atau 4 digit terakhir KK."
              value={householdSearch}
              onChange={(event) => {
                setHouseholdSearch(event.target.value);
                setHouseholdPage(1);
              }}
              containerClassName="w-full sm:max-w-md"
            />
            <p className="text-body-sm text-on-surface-variant sm:ml-auto">
              {householdsQuery.data ? `${formatNumber(householdsQuery.data.total)} KK ditemukan` : 'Memuat data KK…'}
            </p>
          </section>

          {householdsQuery.isLoading ? (
            <LoadingState />
          ) : householdsQuery.isError || !householdsQuery.data ? (
            <ErrorState message={apiErrorMessage(householdsQuery.error)} onRetry={() => void householdsQuery.refetch()} />
          ) : householdsQuery.data.data.length === 0 ? (
            <EmptyState
              icon="family_restroom"
              title="Belum ada KK yang cocok"
              description="Ubah kata kunci atau pastikan data Kartu Keluarga sudah dibuat."
            />
          ) : (
            <>
              <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ['Total KK', householdsQuery.data.stats.total_households],
                  ['KK aktif', householdsQuery.data.stats.active_households],
                  ['Warga aktif', householdsQuery.data.stats.total_residents],
                  ['Kepala keluarga', householdsQuery.data.stats.head_of_family],
                ].map(([label, value]) => (
                  <div key={String(label)} className="surface-card p-gutter-md">
                    <p className="text-label-sm text-on-surface-variant">{label}</p>
                    <p className="font-body text-title-lg tabular-nums text-on-surface">{formatNumber(Number(value))}</p>
                  </div>
                ))}
              </section>

              <div className="flex flex-col gap-gutter-md">
                {householdsQuery.data.data.map((household) => (
                  <article key={household.id} className="surface-card overflow-hidden">
                    <div className="flex flex-col justify-between gap-gutter-sm border-b border-outline-variant bg-surface-container-low p-gutter-md sm:flex-row sm:items-start">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-mono-md text-on-surface">{household.kk_number}</span>
                          <Badge tone={STATUS_TONES[household.status] ?? 'neutral'}>{household.status_label}</Badge>
                        </div>
                        <span className="font-medium text-on-surface">{household.head_name ?? 'Kepala keluarga belum ditentukan'}</span>
                        <span className="text-body-sm text-on-surface-variant">
                          {household.address} · RT {household.rt_number} / RW {household.rw_number}
                        </span>
                      </div>
                      <span className="inline-flex w-fit items-center gap-1.5 rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-label-sm text-on-surface-variant">
                        <Icon name="groups" className="text-[1rem]" />
                        {household.residents?.length ?? household.members_count ?? 0} anggota
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="table-base">
                        <thead>
                          <tr>
                            <th>Nama anggota</th>
                            <th>NIK</th>
                            <th>Hubungan</th>
                            <th className="hidden sm:table-cell">L/P</th>
                            <th className="hidden md:table-cell">Tanggal lahir</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(household.residents ?? []).map((member) => (
                            <tr key={member.id}>
                              <td className="font-medium text-on-surface">{member.full_name}</td>
                              <td className="font-mono text-mono-md tabular-nums text-on-surface-variant">{member.nik}</td>
                              <td className="text-on-surface-variant">{RELATIONSHIP_LABELS[member.relationship] ?? member.relationship}</td>
                              <td className="hidden text-on-surface-variant sm:table-cell">{member.gender}</td>
                              <td className="hidden text-on-surface-variant md:table-cell">{formatDate(member.birth_date)}</td>
                              <td>
                                <Badge tone={STATUS_TONES[member.status] ?? 'neutral'}>{member.status_label}</Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {(household.residents ?? []).length === 0 ? (
                        <p className="px-gutter-lg py-5 text-center text-body-sm text-on-surface-variant">
                          Belum ada anggota keluarga terdaftar.
                        </p>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>

              <section className="surface-card">
                <Pagination
                  page={householdsQuery.data.current_page}
                  lastPage={householdsQuery.data.last_page}
                  total={householdsQuery.data.total}
                  from={householdsQuery.data.from}
                  to={householdsQuery.data.to}
                  onPageChange={setHouseholdPage}
                />
              </section>

              <InlineAlert tone="neutral" icon="lock">
                NIK dan nomor KK hanya ditampilkan lengkap untuk pemilik RT. Peran lain menerima versi tersamarkan.
              </InlineAlert>
            </>
          )}
        </div>
      ) : null}

      {tab === 'residents' ? (
        <div className="flex flex-col gap-gutter-lg">
          <section className="surface-card flex flex-col gap-gutter-sm p-gutter-md sm:flex-row sm:items-end">
            <Input
              label="Cari warga"
              icon="search"
              placeholder="Nama, NIK, atau telepon."
              value={residentSearch}
              onChange={(event) => {
                setResidentSearch(event.target.value);
                setResidentPage(1);
              }}
              containerClassName="w-full sm:max-w-md"
            />
            <p className="text-body-sm text-on-surface-variant sm:ml-auto">
              {residentsQuery.data ? `${formatNumber(residentsQuery.data.total)} warga` : 'Memuat data warga…'}
            </p>
          </section>

          {residentsQuery.isLoading ? (
            <LoadingState />
          ) : residentsQuery.isError || !residentsQuery.data ? (
            <ErrorState message={apiErrorMessage(residentsQuery.error)} onRetry={() => void residentsQuery.refetch()} />
          ) : residentsQuery.data.data.length === 0 ? (
            <EmptyState icon="groups" title="Belum ada warga yang cocok" />
          ) : (
            <section className="surface-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Nama</th>
                      <th>NIK</th>
                      <th className="hidden sm:table-cell">No. HP</th>
                      <th className="hidden md:table-cell">KK / Alamat</th>
                      <th className="hidden sm:table-cell">Hubungan</th>
                      <th className="hidden sm:table-cell">Lahir</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {residentsQuery.data.data.map((resident) => (
                      <tr key={resident.id}>
                        <td className="font-medium text-on-surface">{resident.full_name}</td>
                        <td className="font-mono text-mono-md text-on-surface-variant">{resident.nik}</td>
                        <td className="hidden font-mono text-mono-md tabular-nums text-on-surface-variant sm:table-cell">
                          {resident.phone || '-'}
                        </td>
                        <td className="hidden max-w-[260px] md:table-cell">
                          <div className="flex flex-col">
                            <span className="text-on-surface-variant">{resident.household?.head_name ?? '-'}</span>
                            <span className="text-body-sm text-outline">{resident.household?.address ?? '-'}</span>
                          </div>
                        </td>
                        <td className="hidden text-on-surface-variant sm:table-cell">
                          {RELATIONSHIP_LABELS[resident.relationship] ?? resident.relationship}
                        </td>
                        <td className="hidden text-on-surface-variant sm:table-cell">{formatDate(resident.birth_date)}</td>
                        <td><Badge tone={STATUS_TONES[resident.status] ?? 'neutral'}>{resident.status_label}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={residentsQuery.data.current_page}
                lastPage={residentsQuery.data.last_page}
                total={residentsQuery.data.total}
                from={residentsQuery.data.from}
                to={residentsQuery.data.to}
                onPageChange={setResidentPage}
              />
            </section>
          )}
        </div>
      ) : null}

      {tab === 'finance' ? (
        <div className="flex flex-col gap-gutter-lg">
          <section className="surface-card flex flex-col gap-gutter-sm p-gutter-md sm:flex-row sm:items-end">
            <Input
              label="Periode dari"
              type="month"
              value={draftRange.from}
              onChange={(event) => setDraftRange((current) => ({ ...current, from: event.target.value }))}
              containerClassName="w-full sm:w-48"
            />
            <Input
              label="Sampai"
              type="month"
              value={draftRange.to}
              onChange={(event) => setDraftRange((current) => ({ ...current, to: event.target.value }))}
              containerClassName="w-full sm:w-48"
            />
            <Button variant="secondary" icon="filter_alt" onClick={() => setRange(draftRange)}>
              Terapkan
            </Button>
            {hasPermission('exports.finance') ? (
              <>
                <Button
                  variant="secondary"
                  icon="download"
                  className="sm:ml-auto"
                  onClick={() =>
                    void handleDownload(
                      `/exports/arrears?period=${range.to}`,
                      `tunggakan-${range.to}.csv`,
                    )
                  }
                >
                  Ekspor tunggakan CSV
                </Button>
                <Button
                  variant="secondary"
                  icon="download"
                  onClick={() =>
                    void handleDownload(
                      `/exports/arrears?period=${range.to}&format=xlsx`,
                      `tunggakan-${range.to}.xlsx`,
                    )
                  }
                >
                  XLSX
                </Button>
              </>
            ) : null}
          </section>

          {financeQuery.isLoading ? (
            <LoadingState />
          ) : financeQuery.isError || !financeQuery.data ? (
            <ErrorState message={apiErrorMessage(financeQuery.error)} onRetry={() => void financeQuery.refetch()} />
          ) : (
            <FinanceReportView report={financeQuery.data} />
          )}
        </div>
      ) : null}

      {tab === 'social' ? (
        socialQuery.isLoading ? (
          <LoadingState />
        ) : socialQuery.isError || !socialQuery.data ? (
          <ErrorState message={apiErrorMessage(socialQuery.error)} onRetry={() => void socialQuery.refetch()} />
        ) : (
          <SocialReportView
            report={socialQuery.data}
            canExport={hasPermission('exports.social')}
            onDownload={handleDownload}
          />
        )
      ) : null}
    </>
  );
}

function DistributionTable({ title, data, labelMap }: { title: string; data: Record<string, number>; labelMap?: Record<string, string> }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, value]) => sum + Number(value), 0);

  return (
    <article className="surface-card p-gutter-lg">
      <h3 className="mb-3 text-title-md text-on-surface">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">Belum ada data.</p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {entries.map(([key, value]) => (
            <div key={key}>
              <div className="mb-1 flex items-center justify-between text-body-sm">
                <span className="text-on-surface-variant">{labelMap?.[key] ?? key.replaceAll('_', ' ')}</span>
                <span className="font-semibold tabular-nums text-on-surface">
                  {formatNumber(value)}
                  <span className="ml-1 text-[11px] font-normal text-outline">
                    {total ? `${Math.round((Number(value) / total) * 100)}%` : ''}
                  </span>
                </span>
              </div>
              <ProgressBar value={total ? (Number(value) / total) * 100 : 0} tone="primary" />
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function PopulationReportView({
  report,
  canExportHouseholds,
  canExportResidents,
  onDownload,
}: {
  report: PopulationReport;
  canExportHouseholds: boolean;
  canExportResidents: boolean;
  onDownload: (path: string, filename: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total KK</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatNumber(report.households.total)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Warga aktif</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatNumber(report.residents.active)}</p>
          <p className="text-body-sm text-on-surface-variant">
            {formatNumber(report.residents.by_gender?.L ?? 0)} laki-laki · {formatNumber(report.residents.by_gender?.P ?? 0)} perempuan
          </p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Perlu verifikasi</p>
          <p className="font-body text-title-lg tabular-nums text-warning">{formatNumber(report.residents.needs_verification)}</p>
        </div>
        <div className="surface-card flex flex-col justify-between p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Ekspor laporan</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {canExportHouseholds ? (
              <>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/households', 'data-kk.csv')}>
                  KK CSV
                </Button>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/households?format=xlsx', 'data-kk.xlsx')}>
                  KK XLSX
                </Button>
              </>
            ) : null}
            {canExportResidents ? (
              <>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/residents', 'data-warga.csv')}>
                  Warga CSV
                </Button>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/residents?format=xlsx', 'data-warga.xlsx')}>
                  Warga XLSX
                </Button>
              </>
            ) : null}
            {!canExportHouseholds && !canExportResidents ? <span className="text-body-sm text-outline">Tidak tersedia untuk peran Anda.</span> : null}
          </div>
        </div>
      </section>

      <section className="grid gap-gutter-md lg:grid-cols-2">
        <DistributionTable title="Kelompok usia" data={{ Balita: report.residents.age_groups.balita, Anak: report.residents.age_groups.anak, Produktif: report.residents.age_groups.produktif, Lansia: report.residents.age_groups.lansia }} />
        <DistributionTable title="Status KK" data={report.households.by_status} labelMap={{ active: 'Aktif', moved: 'Pindah', inactive: 'Tidak aktif', needs_verification: 'Perlu verifikasi' }} />
        <DistributionTable title="Agama" data={report.residents.by_religion} />
        <DistributionTable title="Pendidikan terakhir" data={report.residents.by_education} />
        <DistributionTable title="Hubungan dalam keluarga" data={report.residents.by_relationship} labelMap={{ kepala_keluarga: 'Kepala keluarga', istri_suami: 'Istri/suami', anak: 'Anak', menantu: 'Menantu', cucu: 'Cucu', orang_tua: 'Orang tua', famili_lain: 'Famili lain', lainnya: 'Lainnya' }} />
        <DistributionTable title="Status perkawinan" data={report.residents.by_marital_status} labelMap={{ belum_kawin: 'Belum kawin', kawin: 'Kawin', cerai_hidup: 'Cerai hidup', cerai_mati: 'Cerai mati', 'Tidak dicatat': 'Tidak dicatat' }} />
      </section>

      <InlineAlert tone="neutral" icon="lock">
        Berkas ekspor berisi NIK/KK lengkap adalah data sensitif. Simpan di tempat aman, jangan bagikan melalui kanal
        umum, dan hapus bila tidak lagi diperlukan.
      </InlineAlert>
    </div>
  );
}

function FinanceReportView({ report }: { report: FinanceReport }) {
  const maxMonthly = Math.max(...report.monthly.map((item) => Math.max(item.billed, item.paid)), 1);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <section className="grid gap-gutter-sm sm:grid-cols-3">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Tagihan {report.range.from} – {report.range.to}</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatCurrency(report.totals.billed)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Pembayaran sah</p>
          <p className="font-body text-title-lg tabular-nums text-success">{formatCurrency(report.totals.paid)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Sisa tagihan</p>
          <p className="font-body text-title-lg tabular-nums text-secondary">{formatCurrency(report.totals.outstanding)}</p>
        </div>
      </section>

      <article className="surface-card p-gutter-lg">
        <h2 className="mb-1 text-title-md text-on-surface">Rekap bulanan</h2>
        <p className="mb-4 text-body-sm text-on-surface-variant">Perbandingan tagihan dan pembayaran sah per periode.</p>
        <div className="flex h-52 items-end gap-2 overflow-x-auto border-b border-outline-variant pb-0">
          {report.monthly.map((month) => (
            <div key={month.period} className="flex min-w-[56px] flex-1 flex-col items-center gap-2">
              <div className="flex h-40 w-full items-end justify-center gap-1">
                <div
                  className="w-1/3 min-w-[8px] rounded-t bg-primary/80"
                  style={{ height: `${Math.max(3, (month.billed / maxMonthly) * 100)}%` }}
                  title={`Tagihan ${formatCurrency(month.billed)}`}
                />
                <div
                  className="w-1/3 min-w-[8px] rounded-t bg-success/80"
                  style={{ height: `${Math.max(3, (month.paid / maxMonthly) * 100)}%` }}
                  title={`Dibayar ${formatCurrency(month.paid)}`}
                />
              </div>
              <span className="whitespace-nowrap text-[11px] text-on-surface-variant">{month.label}</span>
            </div>
          ))}
        </div>
      </article>

      <article className="surface-card overflow-hidden">
        <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
          <h2 className="text-title-md text-on-surface">Rekap per jenis iuran</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Jenis iuran</th>
                <th>Satuan</th>
                <th>Tagihan</th>
                <th>Dibayar</th>
                <th>Sisa</th>
              </tr>
            </thead>
            <tbody>
              {report.by_type.map((type) => (
                <tr key={type.id}>
                  <td className="font-medium text-on-surface">{type.name}</td>
                  <td className="text-on-surface-variant">
                    {type.billing_unit === 'household' ? 'Per KK' : 'Per warga'} · {type.frequency}
                  </td>
                  <td className="tabular-nums text-on-surface">{formatCurrency(type.billed)}</td>
                  <td className="tabular-nums text-success">{formatCurrency(type.paid)}</td>
                  <td className="tabular-nums text-secondary">{formatCurrency(type.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      <div className="grid gap-gutter-md lg:grid-cols-2">
        <DistributionTable title="Status tagihan" data={report.status_counts} labelMap={{ unpaid: 'Belum bayar', partial: 'Sebagian', paid: 'Lunas', cancelled: 'Dibatalkan' }} />
        <article className="surface-card p-gutter-lg">
          <h3 className="mb-3 text-title-md text-on-surface">Metode pembayaran</h3>
          <div className="flex flex-col divide-y divide-outline-variant">
            {report.payment_methods.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">Belum ada pembayaran.</p>
            ) : (
              report.payment_methods.map((method) => (
                <div key={method.method} className="flex items-center justify-between py-2 text-body-sm">
                  <span className="capitalize text-on-surface-variant">{method.method}</span>
                  <span className="text-on-surface">
                    {formatNumber(method.count)} transaksi · <span className="tabular-nums">{formatCurrency(method.total)}</span>
                  </span>
                </div>
              ))
            )}
          </div>
        </article>
      </div>
    </div>
  );
}

function SocialReportView({
  report,
  canExport,
  onDownload,
}: {
  report: SocialReport;
  canExport: boolean;
  onDownload: (path: string, filename: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-gutter-lg">
      <InlineAlert tone="warning" icon="policy">
        {report.disclaimer}
      </InlineAlert>

      <section className="grid gap-gutter-sm sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Total catatan desil</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatNumber(report.assessments.total)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">KK terdata</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatNumber(report.assessments.households)}</p>
        </div>
        <div className="surface-card p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Catatan PKH</p>
          <p className="font-body text-title-lg tabular-nums text-on-surface">{formatNumber(report.pkh.total)}</p>
        </div>
        <div className="surface-card flex flex-col justify-between p-gutter-md">
          <p className="text-label-sm text-on-surface-variant">Ekspor terbatas</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {canExport ? (
              <>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/social-assessments', 'data-desil.csv')}>
                  Desil CSV
                </Button>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/social-assessments?format=xlsx', 'data-desil.xlsx')}>
                  Desil XLSX
                </Button>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/pkh', 'data-pkh.csv')}>
                  PKH CSV
                </Button>
                <Button size="sm" variant="secondary" icon="download" onClick={() => void onDownload('/exports/pkh?format=xlsx', 'data-pkh.xlsx')}>
                  PKH XLSX
                </Button>
              </>
            ) : (
              <span className="text-body-sm text-outline">Tidak tersedia.</span>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-gutter-md lg:grid-cols-2">
        <article className="surface-card p-gutter-lg">
          <h3 className="mb-3 text-title-md text-on-surface">Distribusi desil tercatat</h3>
          {report.assessments.deciles.length === 0 ? (
            <p className="text-body-sm text-on-surface-variant">Belum ada data desil.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {report.assessments.deciles.map((item) => {
                const max = Math.max(...report.assessments.deciles.map((entry) => entry.total), 1);

                return (
                  <div key={String(item.decile)}>
                    <div className="mb-1 flex items-center justify-between text-body-sm">
                      <span className="text-on-surface-variant">Desil {item.decile ?? '—'}</span>
                      <span className="font-semibold tabular-nums text-on-surface">{item.total}</span>
                    </div>
                    <ProgressBar value={(item.total / max) * 100} tone="secondary" />
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <article className="surface-card p-gutter-lg">
          <h3 className="mb-3 text-title-md text-on-surface">Status kepesertaan PKH</h3>
          <div className="flex flex-col gap-2">
            {PARTICIPATION_STATUSES.map((status) => (
              <div key={status.value} className="flex items-center justify-between rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm">
                <Badge tone={STATUS_TONES[status.value] ?? 'neutral'}>{status.label}</Badge>
                <span className="font-semibold tabular-nums text-on-surface">{report.pkh.by_status[status.value] ?? 0}</span>
              </div>
            ))}
          </div>
        </article>
      </div>

      <article className="surface-card overflow-hidden">
        <div className="border-b border-outline-variant px-gutter-lg py-gutter-md">
          <h2 className="text-title-md text-on-surface">Catatan desil terbaru</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Keluarga / warga</th>
                <th>Desil</th>
                <th>Sumber</th>
                <th>Verifikasi</th>
                <th>Petugas</th>
              </tr>
            </thead>
            <tbody>
              {report.assessments.recent.map((assessment) => (
                <tr key={assessment.id}>
                  <td className="text-on-surface-variant">{formatDate(assessment.assessed_at)}</td>
                  <td>
                    <div className="flex flex-col">
                      <span className="font-medium text-on-surface">{assessment.head_name ?? '—'}</span>
                      {assessment.resident_name ? (
                        <span className="text-body-sm text-on-surface-variant">{assessment.resident_name}</span>
                      ) : null}
                    </div>
                  </td>
                  <td>{assessment.decile !== null ? <Badge tone="primary">Desil {assessment.decile}</Badge> : '—'}</td>
                  <td className="text-on-surface-variant">{assessment.source}</td>
                  <td>
                    <Badge tone={STATUS_TONES[assessment.verification_status] ?? 'neutral'}>
                      {assessment.verification_status.replaceAll('_', ' ')}
                    </Badge>
                  </td>
                  <td className="text-on-surface-variant">{assessment.recorded_by ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      <p className="text-[11px] text-outline">
        Periode rekap diambil pada {formatDate(report.generated_at)}. Rekap desil/PKH hanya untuk peran berizin.
      </p>
    </div>
  );
}

