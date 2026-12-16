import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { EmbeddedBillsPanel } from './BillsPage';
import { ContributionTypesPage } from './ContributionTypesPage';
import { PaymentsPage } from './PaymentsPage';
import { AuditPage } from './AuditPage';

type FinanceTab = 'bills' | 'types' | 'history';

export function FinancePage() {
  const { hasPermission, session } = useAuth();
  const [tab, setTab] = useState<FinanceTab>('bills');
  const canAudit = hasPermission('audit.view');
  const expiredOwnerMode =
    session?.entitlement?.source === null &&
    (session?.membership?.role === 'owner' || (session?.membership?.roles ?? []).includes('owner') || hasPermission('sensitive.view'));

  const tabs = [
    { id: 'bills', label: 'Tagihan & Tunggakan', icon: 'receipt_long', allowed: hasPermission('contributions.view') },
    { id: 'types', label: 'Jenis Iuran', icon: 'category', allowed: hasPermission('contributions.view') },
    { id: 'history', label: 'Riwayat Transaksi & Audit', icon: 'fact_check', allowed: hasPermission('contributions.view') },
  ].filter((item) => item.allowed);

  return (
    <>
      <PageHeader
        eyebrow="Iuran & Keuangan"
        title="Iuran & Keuangan Warga"
        description="Kelola tagihan, tunggakan, jenis iuran, riwayat pembayaran, dan audit transaksi dalam satu ruang kerja."
      />

      {expiredOwnerMode ? (
        <div className="rounded border border-outline-variant bg-secondary-container/40 px-gutter-md py-3 text-body-sm text-on-secondary-container">
          Masa aktif berakhir. Data dan laporan tetap dapat dibaca serta diekspor sebagai pemilik RT; perubahan data
          dibatasi sampai paket diperpanjang.
        </div>
      ) : null}

      <Tabs tabs={tabs} value={tab} onChange={(value) => setTab(value as FinanceTab)} variant="underline" />

      {tab === 'bills' ? <EmbeddedBillsPanel /> : null}
      {tab === 'types' ? <ContributionTypesPage embedded /> : null}
      {tab === 'history' ? (
        <div className="flex flex-col gap-gutter-xl">
          <PaymentsPage embedded />
          {canAudit ? (
            <section className="flex flex-col gap-gutter-md">
              <div>
                <h2 className="text-title-md text-on-surface">Audit Transaksi & Aktivitas</h2>
                <p className="text-body-sm text-on-surface-variant">
                  Jejak perubahan tagihan, pembayaran, dan ekspor data keuangan.
                </p>
              </div>
              <AuditPage embedded eyebrow="Iuran & Keuangan" title="Audit Transaksi" />
            </section>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
