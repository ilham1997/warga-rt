import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, apiErrorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatCurrency, formatDateTime, formatNumber, formatPeriod } from '../../lib/format';
import type { DashboardData } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard, ProgressBar } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { LoadingState, ErrorState, InlineAlert } from '../../components/ui/Feedback';
import { Badge } from '../../components/ui/Badge';
import { formatDate } from '../../lib/format';

export function DashboardPage() {
  const { session } = useAuth();

  const { data, isLoading, isError, error, refetch } = useQuery<DashboardData>({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const response = await api.get<{ data: DashboardData }>('/dashboard');

      return response.data.data;
    },
  });

  const today = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  if (isLoading) {
    return <LoadingState label="Menyiapkan dashboard RT…" />;
  }

  if (isError || !data) {
    return <ErrorState message={apiErrorMessage(error)} onRetry={() => void refetch()} />;
  }

  const collectionPercent = data.contributions.billed > 0 ? (data.contributions.paid / data.contributions.billed) * 100 : 0;
  const maxTrend = Math.max(...data.trend.map((item) => Math.max(item.billed, item.paid)), 1);
  const totalAge = data.residents.age_groups.children + data.residents.age_groups.productive + data.residents.age_groups.elderly;

  return (
    <>
      <PageHeader
        eyebrow={today}
        title={`Selamat datang, ${session?.user.name?.split(' ')[0] ?? 'Pengurus'}.`}
        description={`Ringkasan ${data.period ? formatPeriod(data.period) : 'periode berjalan'} untuk ${session?.tenant?.name ?? 'RT Anda'}. Data sensitif ditampilkan sesuai peran Anda.`}
        actions={
          <>
            <Button variant="secondary" icon="refresh" onClick={() => void refetch()}>
              Perbarui
            </Button>
            <Link to="/app/bills">
              <Button icon="payments">Catat pembayaran</Button>
            </Link>
          </>
        }
      />

      <section className="grid gap-gutter-md sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Warga aktif"
          value={formatNumber(data.residents.active)}
          hint={`${formatNumber(data.residents.male)} laki-laki · ${formatNumber(data.residents.female)} perempuan`}
          icon="groups"
          tone="primary"
        />
        <StatCard
          label="KK aktif"
          value={formatNumber(data.households.active)}
          hint={`${data.households.needs_verification} KK perlu verifikasi`}
          icon="family_restroom"
          tone="secondary"
        />
        <StatCard
          label="Iuran terkumpul"
          value={formatCurrency(data.contributions.paid)}
          hint={`Dari target ${formatCurrency(data.contributions.billed)} (${Math.round(collectionPercent)}%)`}
          icon="account_balance_wallet"
          tone="success"
          footer={<ProgressBar value={collectionPercent} tone="success" className="mt-1" />}
        />
        <StatCard
          label="Total tunggakan"
          value={formatCurrency(data.contributions.arrears)}
          hint={`${data.contributions.unpaid_count} belum bayar · ${data.contributions.partial_count} sebagian`}
          icon="warning"
          tone="danger"
        />
      </section>

      <section className="grid gap-gutter-md lg:grid-cols-[1.5fr_1fr]">
        <article className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
          <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-title-md text-on-surface">Arus iuran 6 bulan</h2>
              <p className="text-body-sm text-on-surface-variant">Perbandingan tagihan dan pembayaran sah.</p>
            </div>
            <div className="flex items-center gap-3 text-label-sm text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-primary" /> Tagihan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-success" /> Dibayar
              </span>
            </div>
          </div>

          <div className="flex h-52 items-end justify-between gap-2 border-b border-outline-variant pb-0 sm:gap-4">
            {data.trend.map((month) => (
              <div key={month.period} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-40 w-full items-end justify-center gap-1">
                  <div
                    className="w-1/3 min-w-[8px] rounded-t bg-primary/80 transition-all hover:bg-primary"
                    style={{ height: `${Math.max(3, (month.billed / maxTrend) * 100)}%` }}
                    title={`Tagihan ${formatCurrency(month.billed)}`}
                  />
                  <div
                    className="w-1/3 min-w-[8px] rounded-t bg-success/80 transition-all hover:bg-success"
                    style={{ height: `${Math.max(3, (month.paid / maxTrend) * 100)}%` }}
                    title={`Dibayar ${formatCurrency(month.paid)}`}
                  />
                </div>
                <span className="text-label-sm font-normal text-on-surface-variant">{month.label}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-gutter-md border-t border-outline-variant pt-gutter-md sm:grid-cols-3">
            <div>
              <p className="text-label-sm text-on-surface-variant">Tagihan periode ini</p>
              <p className="font-body text-title-lg tabular-nums text-on-surface">{formatCurrency(data.contributions.billed)}</p>
            </div>
            <div>
              <p className="text-label-sm text-on-surface-variant">Sisa tagihan</p>
              <p className="font-body text-title-lg tabular-nums text-secondary">{formatCurrency(data.contributions.outstanding)}</p>
            </div>
            <div>
              <p className="text-label-sm text-on-surface-variant">Tagihan lunas</p>
              <p className="font-body text-title-lg tabular-nums text-success">
                {data.contributions.paid_count}
                <span className="text-body-sm font-normal text-on-surface-variant"> / {data.contributions.bills_count}</span>
              </p>
            </div>
          </div>
        </article>

        <div className="flex flex-col gap-gutter-md">
          <article className="surface-card p-gutter-lg">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-title-md text-on-surface">Komposisi warga</h2>
              <Icon name="diversity_3" className="text-[1.3rem] text-primary" />
            </div>
            <div className="flex flex-col gap-gutter-sm">
              <div>
                <div className="mb-1 flex items-center justify-between text-body-sm">
                  <span className="text-on-surface-variant">Laki-laki</span>
                  <span className="font-semibold tabular-nums text-on-surface">{formatNumber(data.residents.male)}</span>
                </div>
                <ProgressBar value={data.residents.active ? (data.residents.male / data.residents.active) * 100 : 0} tone="primary" />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-body-sm">
                  <span className="text-on-surface-variant">Perempuan</span>
                  <span className="font-semibold tabular-nums text-on-surface">{formatNumber(data.residents.female)}</span>
                </div>
                <ProgressBar value={data.residents.active ? (data.residents.female / data.residents.active) * 100 : 0} tone="secondary" />
              </div>
            </div>
            <div className="mt-gutter-md grid grid-cols-3 gap-2 border-t border-outline-variant pt-gutter-md">
              {[
                ['Anak <18', data.residents.age_groups.children, totalAge],
                ['Produktif', data.residents.age_groups.productive, totalAge],
                ['Lansia 60+', data.residents.age_groups.elderly, totalAge],
              ].map(([label, value, total]) => (
                <div key={String(label)} className="flex flex-col">
                  <span className="text-label-sm text-on-surface-variant">{label}</span>
                  <span className="font-body text-title-md tabular-nums text-on-surface">{formatNumber(Number(value))}</span>
                  <span className="text-[11px] text-outline">
                    {total ? Math.round((Number(value) / Number(total)) * 100) : 0}% dari usia terdata
                  </span>
                </div>
              ))}
            </div>
          </article>

          <article className="surface-card p-gutter-lg">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-title-md text-on-surface">Perlu perhatian</h2>
              <Icon name="flag" className="text-[1.3rem] text-secondary" />
            </div>
            <div className="flex flex-col divide-y divide-outline-variant">
              <Link to="/app/households?status=needs_verification" className="flex items-center justify-between gap-2 py-2.5 text-body-sm hover:text-primary">
                <span className="flex items-center gap-2 text-on-surface-variant">
                  <Icon name="family_restroom" className="text-[1.1rem]" /> KK perlu verifikasi
                </span>
                <Badge tone={data.households.needs_verification > 0 ? 'warning' : 'success'}>
                  {data.households.needs_verification}
                </Badge>
              </Link>
              <Link to="/app/residents?status=needs_verification" className="flex items-center justify-between gap-2 py-2.5 text-body-sm hover:text-primary">
                <span className="flex items-center gap-2 text-on-surface-variant">
                  <Icon name="person_search" className="text-[1.1rem]" /> Warga perlu verifikasi
                </span>
                <Badge tone={data.residents.needs_verification > 0 ? 'warning' : 'success'}>
                  {data.residents.needs_verification}
                </Badge>
              </Link>
              <Link to="/app/arrears" className="flex items-center justify-between gap-2 py-2.5 text-body-sm hover:text-primary">
                <span className="flex items-center gap-2 text-on-surface-variant">
                  <Icon name="receipt_long" className="text-[1.1rem]" /> Tagihan belum lunas
                </span>
                <Badge tone={data.contributions.unpaid_count + data.contributions.partial_count > 0 ? 'danger' : 'success'}>
                  {data.contributions.unpaid_count + data.contributions.partial_count}
                </Badge>
              </Link>
            </div>
            <div className="mt-gutter-sm grid grid-cols-2 gap-2">
              <Link to="/app/households">
                <Button variant="secondary" size="sm" className="w-full">
                  Data KK
                </Button>
              </Link>
              <Link to="/app/residents">
                <Button variant="secondary" size="sm" className="w-full">
                  Data warga
                </Button>
              </Link>
            </div>
          </article>
        </div>
      </section>

      <section className="grid gap-gutter-md lg:grid-cols-[1.4fr_1fr]">
        <article className="surface-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-outline-variant px-gutter-lg py-gutter-md">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-title-md text-on-surface">Pembayaran terbaru</h2>
              <p className="text-body-sm text-on-surface-variant">Pembayaran sah yang terakhir dicatat.</p>
            </div>
            <Link to="/app/payments" className="inline-flex items-center gap-1 text-label-sm text-primary hover:underline">
              Lihat semua <Icon name="arrow_forward" className="text-[1rem]" />
            </Link>
          </div>
          {data.recent_payments.length === 0 ? (
            <p className="px-gutter-lg py-10 text-center text-body-sm text-on-surface-variant">Belum ada pembayaran tercatat.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Kepala keluarga</th>
                    <th className="hidden sm:table-cell">Iuran</th>
                    <th>Nominal</th>
                    <th className="hidden sm:table-cell">Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        <div className="flex flex-col">
                          <span className="font-medium text-on-surface">{payment.head_name ?? '—'}</span>
                          <span className="text-body-sm text-on-surface-variant">{payment.household ?? '—'}</span>
                        </div>
                      </td>
                      <td className="hidden text-on-surface-variant sm:table-cell">{payment.contribution_type ?? '—'}</td>
                      <td className="font-medium tabular-nums text-success">{formatCurrency(payment.amount)}</td>
                      <td className="hidden text-on-surface-variant sm:table-cell">{formatDateTime(payment.paid_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="surface-card flex flex-col gap-gutter-md p-gutter-lg">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-title-md text-on-surface">Data sosial</h2>
              <p className="text-body-sm text-on-surface-variant">Ringkasan terbatas sesuai izin.</p>
            </div>
            <Icon name="volunteer_activism" className="text-[1.3rem] text-secondary" />
          </div>

          {data.social ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded border border-outline-variant bg-surface-container-lowest p-3">
                  <p className="text-label-sm text-on-surface-variant">KK terdata desil</p>
                  <p className="font-body text-title-lg tabular-nums text-on-surface">{data.social.assessed_households}</p>
                </div>
                <div className="rounded border border-outline-variant bg-surface-container-lowest p-3">
                  <p className="text-label-sm text-on-surface-variant">PKH terdaftar</p>
                  <p className="font-body text-title-lg tabular-nums text-on-surface">{data.social.pkh_registered}</p>
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-body-sm">
                  <span className="text-on-surface-variant">Perlu pembaruan data desil</span>
                  <Badge tone={data.social.needs_update > 0 ? 'warning' : 'success'}>{data.social.needs_update}</Badge>
                </div>
                <div className="mb-1.5 flex items-center justify-between text-body-sm">
                  <span className="text-on-surface-variant">PKH perlu verifikasi</span>
                  <Badge tone={data.social.pkh_needs_verification > 0 ? 'warning' : 'success'}>
                    {data.social.pkh_needs_verification}
                  </Badge>
                </div>
              </div>
              <div className="mt-auto flex gap-2">
                <Link to="/app/desil" className="flex-1">
                  <Button variant="secondary" size="sm" className="w-full">
                    Data desil
                  </Button>
                </Link>
                <Link to="/app/pkh" className="flex-1">
                  <Button variant="secondary" size="sm" className="w-full">
                    Data PKH
                  </Button>
                </Link>
              </div>
            </>
          ) : (
            <InlineAlert tone="neutral" icon="lock">
              Modul desil dan PKH tidak termasuk izin akun Anda. Hubungi pemilik/admin RT jika akses dibutuhkan.
            </InlineAlert>
          )}

          <p className="text-[11px] leading-relaxed text-outline">
            Data desil dan PKH adalah catatan pendataan internal. Bukan penetapan resmi penerima bantuan sosial.
          </p>
        </article>
      </section>

      <p className="flex items-center justify-end gap-1 text-[11px] text-outline">
        <Icon name="schedule" className="text-[0.85rem]" /> Terakhir diambil {formatDate(data.generated_at)}
      </p>
    </>
  );
}

