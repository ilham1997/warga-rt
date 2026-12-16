import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, apiErrorMessage } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import { Icon } from '../components/ui/Icon';
import { ErrorState, LoadingState } from '../components/ui/Feedback';

interface VerificationData {
  valid: boolean;
  letter: {
    letter_number: string;
    letter_type: string;
    type_label: string;
    letter_date: string;
    signed_at: string;
    signed_by: string | null;
    resident_name: string | null;
    purpose: string;
    tenant: {
      name: string;
      village: string;
      district: string;
      city: string;
      province: string;
      rt_number: string;
      rw_number: string;
    } | null;
  };
}

export function LetterVerificationPage() {
  const { token } = useParams<{ token: string }>();
  const query = useQuery<VerificationData>({
    queryKey: ['letter-verification', token],
    queryFn: async () => {
      const response = await api.get<VerificationData>(`/letters/verify/${token}`);

      return response.data;
    },
    enabled: Boolean(token),
    retry: false,
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-gutter-md py-gutter-xl">
      <div className="w-full max-w-xl">
        <Link to="/" className="mb-gutter-lg flex items-center justify-center gap-2 text-on-surface">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded bg-primary text-on-primary">
            <Icon name="verified_user" className="text-[1.3rem]" />
          </span>
          <span className="font-title text-title-lg">Verifikasi Surat WargaRT</span>
        </Link>

        {query.isLoading ? (
          <LoadingState label="Memeriksa keaslian surat…" />
        ) : query.isError || !query.data ? (
          <div className="surface-card p-gutter-lg">
            <ErrorState message={apiErrorMessage(query.error)} onRetry={() => void query.refetch()} />
            <p className="mt-4 text-center text-body-sm text-on-surface-variant">
              Tautan verifikasi tidak ditemukan atau surat sudah tidak berlaku.
            </p>
          </div>
        ) : (
          <div className="surface-card overflow-hidden">
            <div className={`p-gutter-lg text-center ${query.data.valid ? 'bg-success-container' : 'bg-error-container'}`}>
              <Icon
                name={query.data.valid ? 'verified' : 'error'}
                className={`mx-auto text-[2.5rem] ${query.data.valid ? 'text-success' : 'text-error'}`}
              />
              <h1 className={`mt-2 font-headline text-headline-lg-mobile ${query.data.valid ? 'text-success' : 'text-error'}`}>
                {query.data.valid ? 'Dokumen Sah' : 'Dokumen Tidak Valid'}
              </h1>
              <p className="mt-1 text-body-sm text-on-surface-variant">
                {query.data.valid
                  ? 'Dokumen ini terdaftar dan ditandatangani secara digital oleh pengurus RT.'
                  : 'Dokumen tidak dapat diverifikasi sebagai surat yang sah.'}
              </p>
            </div>

            <div className="flex flex-col gap-gutter-md p-gutter-lg">
              <div className="grid gap-gutter-md sm:grid-cols-2">
                <Detail label="Nomor surat" value={query.data.letter.letter_number} mono />
                <Detail label="Jenis surat" value={query.data.letter.type_label} />
                <Detail label="Tanggal surat" value={formatDate(query.data.letter.letter_date)} />
                <Detail label="Disahkan pada" value={formatDateTime(query.data.letter.signed_at)} />
                <Detail label="Disahkan oleh" value={query.data.letter.signed_by ?? '-'} />
                <Detail label="Warga pemohon" value={query.data.letter.resident_name ?? '-'} />
              </div>

              {query.data.letter.tenant ? (
                <div className="rounded border border-outline-variant bg-surface-container-low p-3 text-body-sm">
                  <p className="font-medium text-on-surface">{query.data.letter.tenant.name}</p>
                  <p className="text-on-surface-variant">
                    RT {query.data.letter.tenant.rt_number} / RW {query.data.letter.tenant.rw_number} ·{' '}
                    {query.data.letter.tenant.village}, {query.data.letter.tenant.district},{' '}
                    {query.data.letter.tenant.city}, {query.data.letter.tenant.province}
                  </p>
                </div>
              ) : null}

              <div>
                <p className="text-label-sm text-on-surface-variant">Keperluan surat</p>
                <p className="mt-1 text-body-md text-on-surface">{query.data.letter.purpose}</p>
              </div>

              <p className="rounded border border-outline-variant bg-surface-container-low p-3 text-body-sm text-on-surface-variant">
                Halaman ini merupakan konfirmasi keaslian digital. Dokumen dinyatakan sah pada tanggal pengesahan dan
                oleh pejabat RT yang tercantum di atas.
              </p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-label-sm text-on-surface-variant">{label}</span>
      <span className={`text-body-md text-on-surface ${mono ? 'font-mono text-mono-md' : ''}`}>{value}</span>
    </div>
  );
}
