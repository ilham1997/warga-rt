export const TEMPLATE_TOKENS = [
  { token: '{{nama}}', label: 'Nama warga' },
  { token: '{{nik}}', label: 'NIK' },
  { token: '{{kk}}', label: 'Nomor KK' },
  { token: '{{alamat}}', label: 'Alamat' },
  { token: '{{rt}}', label: 'RT' },
  { token: '{{rw}}', label: 'RW' },
  { token: '{{desa}}', label: 'Desa / kelurahan' },
  { token: '{{kecamatan}}', label: 'Kecamatan' },
  { token: '{{kota}}', label: 'Kota / kabupaten' },
  { token: '{{provinsi}}', label: 'Provinsi' },
  { token: '{{tempat_lahir}}', label: 'Tempat lahir' },
  { token: '{{tanggal_lahir}}', label: 'Tanggal lahir' },
  { token: '{{jenis_kelamin}}', label: 'Jenis kelamin' },
  { token: '{{hubungan}}', label: 'Hubungan keluarga' },
  { token: '{{pekerjaan}}', label: 'Pekerjaan' },
  { token: '{{agama}}', label: 'Agama' },
  { token: '{{keperluan}}', label: 'Keperluan surat' },
  { token: '{{tujuan}}', label: 'Tujuan surat' },
  { token: '{{nomor_surat}}', label: 'Nomor surat' },
  { token: '{{tanggal_surat}}', label: 'Tanggal surat' },
  { token: '{{nama_ketua}}', label: 'Nama ketua RT' },
  { token: '{{qrcode}}', label: 'QR verifikasi' },
];

export const TEMPLATE_CATEGORIES = [
  { value: 'domisili', label: 'Domisili' },
  { value: 'usaha', label: 'Usaha' },
  { value: 'sosial', label: 'Keterangan sosial' },
  { value: 'umum', label: 'Pengantar umum' },
  { value: 'lainnya', label: 'Lainnya' },
];

export interface TemplateValues {
  [key: string]: string;
}

export function sampleTemplateValues(overrides: TemplateValues = {}): TemplateValues {
  return {
    nama: 'Budi Santoso',
    nik: '3273010101010001',
    kk: '3273010201010001',
    alamat: 'Jl. Melati No. 1, RT 05 / RW 03',
    rt: '05',
    rw: '03',
    desa: 'Sukamaju',
    kecamatan: 'Jonggol',
    kota: 'Kabupaten Bogor',
    provinsi: 'Jawa Barat',
    tempat_lahir: 'Bandung',
    tanggal_lahir: '15 Januari 1985',
    jenis_kelamin: 'Laki-laki',
    hubungan: 'Kepala keluarga',
    pekerjaan: 'Karyawan',
    agama: 'Islam',
    keperluan: 'Pengurusan administrasi kependudukan.',
    tujuan: 'Kantor Kelurahan',
    nomor_surat: '001/RT05/RW03/2026',
    tanggal_surat: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }),
    nama_ketua: 'Ratna Dewi',
    qrcode: '',
    ...overrides,
  };
}

export function renderTemplate(content: string, values: TemplateValues): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{{${key}}}`, value).replaceAll(`{{ ${key} }}`, value),
    content,
  );
}

export function sanitizeTemplateHtml(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html;
  }

  const document = new DOMParser().parseFromString(html, 'text/html');
  document.querySelectorAll('script, style, iframe, object, embed, form, input, textarea, select, option').forEach((node) => node.remove());
  document.body.querySelectorAll('*').forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name.toLowerCase().startsWith('on') || attribute.value.toLowerCase().includes('javascript:')) {
        element.removeAttribute(attribute.name);
      }
    }
  });

  return document.body.innerHTML;
}

export const DEFAULT_TEMPLATE = `<h2 style="text-align:center">SURAT PENGANTAR RT</h2>
<p style="text-align:center">Nomor: {{nomor_surat}}</p>
<hr>
<p>Yang bertanda tangan di bawah ini, Ketua RT {{rt}} / RW {{rw}} {{desa}}, {{kecamatan}}, {{kota}}, menerangkan bahwa:</p>
<table style="width:100%; border-collapse:collapse">
  <tr><td style="width:30%; padding:4px">Nama</td><td style="padding:4px">{{nama}}</td></tr>
  <tr><td style="padding:4px">NIK</td><td style="padding:4px">{{nik}}</td></tr>
  <tr><td style="padding:4px">Nomor KK</td><td style="padding:4px">{{kk}}</td></tr>
  <tr><td style="padding:4px">Alamat</td><td style="padding:4px">{{alamat}}</td></tr>
  <tr><td style="padding:4px">Pekerjaan</td><td style="padding:4px">{{pekerjaan}}</td></tr>
</table>
<p>Adalah benar warga yang berdomisili di wilayah RT {{rt}} / RW {{rw}} {{desa}}.</p>
<p>Surat pengantar ini dibuat untuk keperluan:</p>
<p><strong>{{keperluan}}</strong></p>
<p>Demikian surat pengantar ini dibuat untuk dapat dipergunakan sebagaimana mestinya.</p>`;
