export type Tone = 'neutral' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger';

export const RELATIONSHIPS = [
  { value: 'kepala_keluarga', label: 'Kepala keluarga' },
  { value: 'istri_suami', label: 'Istri / suami' },
  { value: 'anak', label: 'Anak' },
  { value: 'menantu', label: 'Menantu' },
  { value: 'cucu', label: 'Cucu' },
  { value: 'orang_tua', label: 'Orang tua' },
  { value: 'famili_lain', label: 'Famili lain' },
  { value: 'lainnya', label: 'Lainnya' },
] as const;

export const RELATIONSHIP_LABELS: Record<string, string> = Object.fromEntries(
  RELATIONSHIPS.map((item) => [item.value, item.label]),
);

export const GENDERS = [
  { value: 'L', label: 'Laki-laki' },
  { value: 'P', label: 'Perempuan' },
] as const;

export const MARITAL_STATUSES = [
  { value: 'belum_kawin', label: 'Belum kawin' },
  { value: 'kawin', label: 'Kawin' },
  { value: 'cerai_hidup', label: 'Cerai hidup' },
  { value: 'cerai_mati', label: 'Cerai mati' },
] as const;

export const RELIGIONS = [
  'Islam',
  'Kristen',
  'Katolik',
  'Hindu',
  'Buddha',
  'Konghucu',
  'Kepercayaan lainnya',
];

export const EDUCATIONS = [
  'Belum sekolah',
  'TK',
  'SD',
  'SMP',
  'SMA/SMK',
  'D3',
  'S1',
  'S2',
  'S3',
];

export const HOUSEHOLD_STATUSES = [
  { value: 'active', label: 'Aktif' },
  { value: 'moved', label: 'Pindah' },
  { value: 'inactive', label: 'Tidak aktif' },
  { value: 'needs_verification', label: 'Perlu verifikasi' },
] as const;

export const RESIDENT_STATUSES = [
  { value: 'active', label: 'Aktif' },
  { value: 'moved', label: 'Pindah' },
  { value: 'deceased', label: 'Meninggal' },
  { value: 'needs_verification', label: 'Perlu verifikasi' },
] as const;

export const VERIFICATION_STATUSES = [
  { value: 'unverified', label: 'Belum diverifikasi' },
  { value: 'verified_internal', label: 'Terverifikasi internal' },
  { value: 'needs_update', label: 'Perlu pembaruan' },
] as const;

export const PARTICIPATION_STATUSES = [
  { value: 'unknown', label: 'Belum diketahui' },
  { value: 'registered', label: 'Terdaftar' },
  { value: 'not_registered', label: 'Tidak terdaftar' },
  { value: 'previously_registered', label: 'Pernah terdaftar' },
  { value: 'needs_verification', label: 'Perlu verifikasi' },
] as const;

export const LIFE_STATUSES = [
  { value: 'alive', label: 'Hidup' },
  { value: 'deceased', label: 'Meninggal' },
] as const;

export const DOMICILE_STATUSES = [
  { value: 'tetap', label: 'Menetap di RT' },
  { value: 'kontrak', label: 'Domisili sementara' },
  { value: 'lainnya', label: 'Lainnya' },
] as const;

export const HOUSING_STATUSES = [
  { value: 'milik', label: 'Milik sendiri' },
  { value: 'sewa', label: 'Sewa' },
  { value: 'kontrak', label: 'Kontrak' },
  { value: 'lainnya', label: 'Lainnya' },
] as const;

export const BILLING_UNITS = [
  { value: 'household', label: 'Per KK' },
  { value: 'resident', label: 'Per warga' },
] as const;

export const BILLING_FREQUENCIES = [
  { value: 'monthly', label: 'Bulanan' },
  { value: 'yearly', label: 'Tahunan' },
  { value: 'once', label: 'Sekali' },
  { value: 'custom', label: 'Periode khusus' },
] as const;

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Tunai' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'other', label: 'Lainnya' },
] as const;

export const TENANT_ROLES = [
  { value: 'admin', label: 'Admin RT' },
  { value: 'treasurer', label: 'Bendahara' },
  { value: 'data_officer', label: 'Petugas pendataan' },
  { value: 'viewer', label: 'Viewer / pengurus' },
] as const;

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Pemilik / Ketua RT',
  admin: 'Admin RT',
  treasurer: 'Bendahara',
  data_officer: 'Petugas pendataan',
  viewer: 'Viewer / pengurus',
  resident: 'Warga',
};

export const STATUS_TONES: Record<string, Tone> = {
  active: 'success',
  paid: 'success',
  valid: 'success',
  verified_internal: 'success',
  registered: 'success',
  partial: 'warning',
  past_due: 'warning',
  unpaid: 'danger',
  needs_verification: 'warning',
  needs_update: 'warning',
  unverified: 'neutral',
  cancelled: 'danger',
  suspended: 'danger',
  moved: 'neutral',
  inactive: 'neutral',
  deceased: 'neutral',
  trial: 'primary',
  pending: 'warning',
  pending_payment: 'warning',
  expired: 'neutral',
  revoked: 'danger',
  not_registered: 'neutral',
  previously_registered: 'secondary',
  unknown: 'neutral',
};

export const PERMISSION_LABELS: Record<string, string> = {
  'dashboard.view': 'Dashboard',
  'households.view': 'Lihat KK',
  'households.manage': 'Kelola KK',
  'residents.view': 'Lihat warga',
  'residents.manage': 'Kelola warga',
  'status_histories.manage': 'Riwayat status',
  'contributions.view': 'Lihat iuran',
  'contributions.manage': 'Kelola iuran',
  'social.view': 'Lihat data sosial',
  'social.manage': 'Kelola data sosial',
  'users.view': 'Lihat pengguna',
  'users.manage': 'Kelola pengguna',
  'settings.view': 'Lihat pengaturan',
  'settings.manage': 'Kelola pengaturan',
  'subscription.view': 'Lihat paket',
  'subscription.manage': 'Kelola paket',
  'audit.view': 'Audit aktivitas',
  'reports.population': 'Laporan kependudukan',
  'reports.finance': 'Laporan iuran',
  'reports.social': 'Laporan sosial',
  'exports.population': 'Ekspor kependudukan',
  'exports.finance': 'Ekspor iuran',
  'exports.social': 'Ekspor sosial',
  'sensitive.view': 'Lihat NIK/KK penuh',
};
