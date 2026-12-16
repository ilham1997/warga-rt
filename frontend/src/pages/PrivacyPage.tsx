import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';

export function PrivacyPage() {
  return (
    <main className="min-h-screen bg-surface px-gutter-lg py-gutter-xl">
      <div className="mx-auto flex max-w-3xl flex-col gap-gutter-lg">
        <PageHeader
          backTo="/"
          backLabel="Kembali ke beranda"
          eyebrow="Pelindungan data pribadi"
          title="Kebijakan Privasi & Penggunaan Data"
          description="WargaRT adalah sistem pendataan internal RT, bukan sistem resmi Dukcapil dan bukan penentu kelayakan bantuan sosial."
        />

        <article className="surface-card flex flex-col gap-4 p-gutter-lg text-body-md text-on-surface-variant">
          <section>
            <h2 className="mb-1 text-title-md text-on-surface">Tujuan pemrosesan</h2>
            <p>
              Data warga, Kartu Keluarga, iuran, desil, dan PKH diproses hanya untuk administrasi internal RT: pendataan
              penduduk, pencatatan iuran, pencatatan data sosial, pembuatan surat pengantar, serta pelaporan internal.
              Data tidak digunakan untuk iklan atau profiling komersial.
            </p>
          </section>
          <section>
            <h2 className="mb-1 text-title-md text-on-surface">Data yang dikumpulkan</h2>
            <p>
              Nama, NIK, nomor KK, alamat, tanggal lahir, hubungan keluarga, pekerjaan, nomor telepon, status sosial, dan
              data lain yang diperlukan untuk pendataan RT. NIK dan nomor KK disimpan terenkripsi serta ditampilkan
              tersamarkan kepada peran yang tidak berwenang.
            </p>
          </section>
          <section>
            <h2 className="mb-1 text-title-md text-on-surface">Akses dan keamanan</h2>
            <p>
              Akses dibatasi berdasarkan peran (Ketua RT, Admin RT, Bendahara, Petugas Pendataan, Viewer, dan Warga).
              Aktivitas perubahan dan ekspor data sensitif dicatat dalam audit. MFA tersedia untuk akun pengurus dan
              platform. Bukti pembayaran disimpan privat dan diunduh melalui autentikasi.
            </p>
          </section>
          <section>
            <h2 className="mb-1 text-title-md text-on-surface">Retensi dan koreksi data</h2>
            <p>
              Data disimpan selama diperlukan untuk administrasi RT dan kewajiban hukum yang berlaku. Warga dapat meminta
              koreksi data atau informasi mengenai datanya melalui pengurus RT. Penghapusan permanen dilakukan setelah
              masa retensi berakhir atau berdasarkan permintaan yang sah, dengan tetap memperhatikan kewajiban arsip.
            </p>
          </section>
          <section>
            <h2 className="mb-1 text-title-md text-on-surface">Insiden data pribadi</h2>
            <p>
              Jika terjadi dugaan kebocoran atau akses tidak sah, pengurus RT wajib segera membatasi akses, mencatat
              kejadian, memberi tahu pihak terkait, dan melakukan perbaikan. Hubungi pengurus RT atau pengelola aplikasi
              melalui kontak resmi yang tercantum pada profil RT.
            </p>
          </section>
          <p className="text-body-sm text-outline">
            Kebijakan ini mengacu pada prinsip UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi. Dokumen ini bukan
            nasihat hukum; lakukan peninjauan hukum sebelum peluncuran luas.
          </p>
          <Link to="/register" className="text-label-lg text-primary hover:underline">
            Kembali ke pendaftaran
          </Link>
        </article>
      </div>
    </main>
  );
}