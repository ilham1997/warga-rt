<?php

namespace App\Services;

use App\Models\DataImport;
use App\Models\Household;
use App\Models\Resident;
use App\Models\ResidentMutation;
use App\Models\ResidentStatusHistory;
use App\Models\Tenant;
use App\Models\User;
use App\Support\SensitiveData;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;

class ResidentImportService
{
    public function __construct(
        private readonly SpreadsheetService $spreadsheets,
        private readonly EntitlementService $entitlements,
    ) {}

    private const HEADER_ALIASES = [
        'nik' => 'nik',
        'nama' => 'full_name',
        'nama_lengkap' => 'full_name',
        'jenis_kelamin' => 'gender',
        'gender' => 'gender',
        'nomor_kk' => 'kk_number',
        'no_kk' => 'kk_number',
        'kk' => 'kk_number',
        'alamat' => 'address',
        'alamat_kk' => 'address',
        'rt' => 'rt_number',
        'rw' => 'rw_number',
        'desa' => 'village',
        'kelurahan' => 'village',
        'kecamatan' => 'district',
        'kabupaten' => 'city',
        'kota' => 'city',
        'provinsi' => 'province',
        'kode_pos' => 'postal_code',
        'hubungan_keluarga' => 'relationship',
        'hubungan' => 'relationship',
        'tempat_lahir' => 'birth_place',
        'tanggal_lahir' => 'birth_date',
        'agama' => 'religion',
        'pendidikan' => 'education',
        'pekerjaan' => 'occupation',
        'telepon' => 'phone',
        'no_hp' => 'phone',
        'status' => 'status',
    ];

    private const HOUSEHOLD_HEADER_ALIASES = [
        'nomor_kk' => 'kk_number',
        'no_kk' => 'kk_number',
        'kk' => 'kk_number',
        'alamat' => 'address',
        'rt' => 'rt_number',
        'rw' => 'rw_number',
        'desa' => 'village',
        'kelurahan' => 'village',
        'kecamatan' => 'district',
        'kabupaten' => 'city',
        'kota' => 'city',
        'provinsi' => 'province',
        'kode_pos' => 'postal_code',
        'tanggal_kk' => 'kk_issued_at',
        'tanggal_penerbitan' => 'kk_issued_at',
        'status' => 'status',
        'catatan' => 'notes',
    ];

    /**
     * @return array<int, string>
     */
    public function residentTemplateHeaders(): array
    {
        return [
            'nik', 'nama_lengkap', 'jenis_kelamin', 'nomor_kk', 'alamat', 'rt', 'rw', 'desa',
            'kecamatan', 'kabupaten', 'provinsi', 'kode_pos', 'hubungan_keluarga', 'tempat_lahir',
            'tanggal_lahir', 'pekerjaan', 'telepon',
        ];
    }

    /**
     * @return array<int, string>
     */
    public function residentTemplateSample(): array
    {
        return [
            '1234567890123456', 'Budi Santoso', 'L', '3273010101010001', 'Jl. Melati No. 1', '05', '03',
            'Sukamaju', 'Cibiru', 'Kota Bandung', 'Jawa Barat', '40111', 'kepala_keluarga', 'Bandung',
            '1985-01-15', 'Karyawan', '081234567890',
        ];
    }

    /**
     * @return array<int, string>
     */
    public function householdTemplateHeaders(): array
    {
        return ['nomor_kk', 'alamat', 'rt', 'rw', 'desa', 'kecamatan', 'kabupaten', 'provinsi', 'kode_pos', 'tanggal_kk', 'status', 'catatan'];
    }

    /**
     * @return array<int, string>
     */
    public function householdTemplateSample(): array
    {
        return ['3273010101010001', 'Jl. Melati No. 1', '05', '03', 'Sukamaju', 'Cibiru', 'Kota Bandung', 'Jawa Barat', '40111', '2020-01-15', 'active', ''];
    }

    /**
     * @return array{rows: array<int, array{line: int, data: array<string, string>, errors: array<int, string>, warnings: array<int, string>}>, summary: array<string, int>}
     */
    public function analyzeResidents(UploadedFile $file): array
    {
        $rawRows = $this->spreadsheets->readRows($file);

        if ($rawRows === []) {
            abort(422, 'Berkas tidak dapat dibaca atau kosong.');
        }

        $header = array_shift($rawRows) ?: [];
        $map = [];

        foreach ($header as $index => $name) {
            $normalized = strtolower(trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $name)));
            $normalized = preg_replace('/[^a-z0-9]+/', '_', $normalized);
            $normalized = trim((string) $normalized, '_');

            if (isset(self::HEADER_ALIASES[$normalized])) {
                $map[self::HEADER_ALIASES[$normalized]] = $index;
            }
        }

        if (! isset($map['nik'], $map['full_name'], $map['kk_number'], $map['gender'])) {
            abort(422, 'Header file tidak dikenali. Gunakan template impor yang tersedia (kolom minimal: nik, nama_lengkap, jenis_kelamin, nomor_kk).');
        }

        $rows = [];
        $seenNik = [];
        $seenKk = [];
        $line = 1;

        foreach ($rawRows as $raw) {
            $line++;

            if (collect($raw)->filter(fn ($value) => trim((string) $value) !== '')->isEmpty()) {
                continue;
            }

            $values = [];

            foreach ($map as $key => $index) {
                $values[$key] = trim((string) ($raw[$index] ?? ''));
            }

            $data = $this->normalizeRow($values);
            [$errors, $warnings] = $this->validateRow($data, $seenNik, $seenKk);
            $rows[] = ['line' => $line, 'data' => $data, 'errors' => $errors, 'warnings' => $warnings];

            if ($data['nik'] !== '') {
                $seenNik[$data['nik']] = true;
            }

            if ($data['kk_number'] !== '') {
                $seenKk[$data['kk_number']] = true;
            }
        }

        $invalid = collect($rows)->filter(fn (array $row): bool => $row['errors'] !== [])->count();
        $warningRows = collect($rows)->filter(fn (array $row): bool => $row['warnings'] !== [])->count();

        return [
            'rows' => $rows,
            'summary' => [
                'total' => count($rows),
                'valid' => count($rows) - $invalid,
                'invalid' => $invalid,
                'warning_rows' => $warningRows,
            ],
        ];
    }

    /**
     * @return array{rows: array<int, array{line: int, data: array<string, string>, errors: array<int, string>, warnings: array<int, string>}>, summary: array<string, int>}
     */
    public function analyzeHouseholds(UploadedFile $file): array
    {
        $rawRows = $this->spreadsheets->readRows($file);

        if ($rawRows === []) {
            abort(422, 'Berkas tidak dapat dibaca atau kosong.');
        }

        $header = array_shift($rawRows) ?: [];
        $map = [];

        foreach ($header as $index => $name) {
            $normalized = strtolower(trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $name)));
            $normalized = preg_replace('/[^a-z0-9]+/', '_', $normalized);
            $normalized = trim((string) $normalized, '_');

            if (isset(self::HOUSEHOLD_HEADER_ALIASES[$normalized])) {
                $map[self::HOUSEHOLD_HEADER_ALIASES[$normalized]] = $index;
            }
        }

        if (! isset($map['kk_number'])) {
            abort(422, 'Header file tidak dikenali. Gunakan template impor KK (kolom minimal: nomor_kk, alamat, rt, rw).');
        }

        $rows = [];
        $seenKk = [];
        $line = 1;

        foreach ($rawRows as $raw) {
            $line++;

            if (collect($raw)->filter(fn ($value) => trim((string) $value) !== '')->isEmpty()) {
                continue;
            }

            $values = [];

            foreach ($map as $key => $index) {
                $values[$key] = trim((string) ($raw[$index] ?? ''));
            }

            $kk = preg_replace('/\D/', '', $values['kk_number'] ?? '') ?? '';
            $status = strtolower(trim($values['status'] ?? ''));
            $status = match ($status) {
                '', 'aktif', 'active' => 'active',
                'pindah', 'moved' => 'moved',
                'tidak_aktif', 'inactive' => 'inactive',
                'perlu_verifikasi', 'needs_verification' => 'needs_verification',
                default => $status,
            };

            $data = [
                'kk_number' => $kk,
                'address' => $values['address'] ?? '',
                'rt_number' => $values['rt_number'] ?? '',
                'rw_number' => $values['rw_number'] ?? '',
                'village' => $values['village'] ?? '',
                'district' => $values['district'] ?? '',
                'city' => $values['city'] ?? '',
                'province' => $values['province'] ?? '',
                'postal_code' => $values['postal_code'] ?? '',
                'kk_issued_at' => $this->normalizeDate($values['kk_issued_at'] ?? ''),
                'status' => $status,
                'notes' => $values['notes'] ?? '',
            ];

            $errors = [];

            if (! preg_match('/^\d{16}$/', $kk)) {
                $errors[] = 'Nomor KK harus 16 digit angka.';
            } elseif (isset($seenKk[$kk])) {
                $errors[] = 'Nomor KK duplikat di dalam berkas impor.';
            } elseif (Household::query()->where('kk_hash', SensitiveData::hash($kk))->exists()) {
                $errors[] = 'Nomor KK sudah terdaftar pada RT ini. Impor tidak menggabungkan data otomatis.';
            }

            if ($data['address'] === '') {
                $errors[] = 'Alamat wajib diisi.';
            }

            if ($data['rt_number'] === '' || $data['rw_number'] === '') {
                $errors[] = 'RT dan RW wajib diisi.';
            }

            if (! in_array($status, ['active', 'moved', 'inactive', 'needs_verification'], true)) {
                $errors[] = 'Status KK tidak dikenali.';
            }

            $rows[] = ['line' => $line, 'data' => $data, 'errors' => $errors, 'warnings' => []];

            if ($kk !== '') {
                $seenKk[$kk] = true;
            }
        }

        $invalid = collect($rows)->filter(fn (array $row): bool => $row['errors'] !== [])->count();

        return [
            'rows' => $rows,
            'summary' => [
                'total' => count($rows),
                'valid' => count($rows) - $invalid,
                'invalid' => $invalid,
                'warning_rows' => 0,
            ],
        ];
    }

    /**
     * @param  array{rows: array<int, array{line: int, data: array<string, string>, errors: array<int, string>, warnings: array<int, string>}>, summary: array<string, int>}|null  $analysis
     * @return array{summary: array<string, int>, errors: array<int, string>, warnings: array<int, string>, message: string}
     */
    public function processResidents(
        DataImport $import,
        UploadedFile $file,
        Tenant $tenant,
        ?User $actor,
        ?array $analysis = null,
        int $offset = 0,
        ?int $limit = null,
    ): array {
        $analysis ??= $this->analyzeResidents($file);
        $rows = array_slice($analysis['rows'], $offset, $limit);
        $imported = 0;
        $skipped = 0;
        $errors = [];
        $warnings = [];

        foreach ($rows as $row) {
            if ($row['errors'] !== []) {
                $skipped++;
                foreach ($row['errors'] as $error) {
                    $errors[] = 'Baris '.$row['line'].': '.$error;
                }

                continue;
            }

            $data = $row['data'];

            if (Household::query()->where('kk_hash', SensitiveData::hash($data['kk_number']))->exists()) {
                $skipped++;
                $errors[] = 'Baris '.$row['line'].': Nomor KK sudah terdaftar pada RT ini. Impor tidak menggabungkan data otomatis.';

                continue;
            }

            if (! $this->entitlements->isWithinQuota($tenant, 'residents')) {
                $skipped++;
                $errors[] = 'Baris '.$row['line'].': Kuota warga paket RT sudah penuh. Tingkatkan paket sebelum mengimpor.';

                continue;
            }

            if (! $this->entitlements->isWithinQuota($tenant, 'households')) {
                $skipped++;
                $errors[] = 'Baris '.$row['line'].': Kuota KK paket RT sudah penuh. Tingkatkan paket sebelum mengimpor.';

                continue;
            }

            foreach ($row['warnings'] as $warning) {
                $warnings[] = 'Baris '.$row['line'].': '.$warning;
            }

            $household = Household::create([
                'tenant_id' => $tenant->id,
                'kk_number' => $data['kk_number'],
                'address' => $data['address'] ?: $tenant->secretariat_address ?: '-',
                'rt_number' => $data['rt_number'] ?: $tenant->rt_number,
                'rw_number' => $data['rw_number'] ?: $tenant->rw_number,
                'village' => $data['village'] ?: $tenant->village,
                'district' => $data['district'] ?: $tenant->district,
                'city' => $data['city'] ?: $tenant->city,
                'province' => $data['province'] ?: $tenant->province,
                'village_code' => $tenant->village_code,
                'district_code' => $tenant->district_code,
                'regency_code' => $tenant->regency_code,
                'province_code' => $tenant->province_code,
                'postal_code' => $data['postal_code'] ?: $tenant->postal_code,
                'status' => 'active',
                'notes' => 'Dibuat melalui impor data warga.',
            ]);

            $resident = Resident::create([
                'tenant_id' => $tenant->id,
                'household_id' => $household->id,
                'nik' => $data['nik'],
                'full_name' => $data['full_name'],
                'gender' => $data['gender'],
                'birth_place' => $data['birth_place'] ?: null,
                'birth_date' => $data['birth_date'] ?: null,
                'relationship' => $data['relationship'],
                'is_head_of_family' => $data['relationship'] === 'kepala_keluarga'
                    && ! Resident::query()->where('household_id', $household->id)->where('is_head_of_family', true)->exists(),
                'religion' => $data['religion'] ?: null,
                'education' => $data['education'] ?: null,
                'occupation' => $data['occupation'] ?: null,
                'phone' => $data['phone'] ?: null,
                'life_status' => 'alive',
                'domicile_status' => 'tetap',
                'status' => $data['status'] ?: 'active',
            ]);

            ResidentStatusHistory::create([
                'tenant_id' => $tenant->id,
                'resident_id' => $resident->id,
                'status' => $resident->status,
                'effective_date' => now()->toDateString(),
                'reason' => 'Impor data warga',
                'recorded_by' => $actor?->id,
            ]);

            ResidentMutation::create([
                'tenant_id' => $tenant->id,
                'resident_id' => $resident->id,
                'type' => 'arrival',
                'effective_date' => now()->toDateString(),
                'previous_household_id' => null,
                'new_household_id' => $household->id,
                'reason' => 'Impor data warga',
                'recorded_by' => $actor?->id,
            ]);

            $imported++;
        }

        $invalid = collect($rows)->filter(fn (array $row): bool => $row['errors'] !== [])->count();
        $summary = [
            'total' => count($rows),
            'valid' => count($rows) - $invalid,
            'invalid' => $invalid,
            'imported' => $imported,
            'skipped' => $skipped,
            'warnings' => count($warnings),
        ];

        return [
            'summary' => $summary,
            'errors' => $errors,
            'warnings' => $warnings,
            'message' => "{$imported} warga berhasil diimpor, {$skipped} baris dilewati.",
        ];
    }

    /**
     * @param  array{rows: array<int, array{line: int, data: array<string, string>, errors: array<int, string>, warnings: array<int, string>}>, summary: array<string, int>}  $analysis
     * @return array{summary: array<string, int>, errors: array<int, string>, warnings: array<int, string>, message: string}
     */
    public function processHouseholds(array $analysis, Tenant $tenant, int $offset = 0, ?int $limit = null): array
    {
        $rows = array_slice($analysis['rows'], $offset, $limit);
        $imported = 0;
        $skipped = 0;
        $errors = [];

        foreach ($rows as $row) {
            if ($row['errors'] !== []) {
                $skipped++;
                foreach ($row['errors'] as $error) {
                    $errors[] = 'Baris '.$row['line'].': '.$error;
                }

                continue;
            }

            if (! $this->entitlements->isWithinQuota($tenant, 'households')) {
                $skipped++;
                $errors[] = 'Baris '.$row['line'].': Kuota KK paket RT sudah penuh. Tingkatkan paket sebelum mengimpor.';

                continue;
            }

            $data = $row['data'];

            Household::create([
                'tenant_id' => $tenant->id,
                'kk_number' => $data['kk_number'],
                'address' => $data['address'],
                'rt_number' => $data['rt_number'],
                'rw_number' => $data['rw_number'],
                'village' => $data['village'] ?: $tenant->village,
                'district' => $data['district'] ?: $tenant->district,
                'city' => $data['city'] ?: $tenant->city,
                'province' => $data['province'] ?: $tenant->province,
                'village_code' => $tenant->village_code,
                'district_code' => $tenant->district_code,
                'regency_code' => $tenant->regency_code,
                'province_code' => $tenant->province_code,
                'postal_code' => $data['postal_code'] ?: $tenant->postal_code,
                'kk_issued_at' => $data['kk_issued_at'] ?: null,
                'status' => $data['status'],
                'notes' => $data['notes'] ?: 'Dibuat melalui impor KK.',
            ]);

            $imported++;
        }

        $invalid = collect($rows)->filter(fn (array $row): bool => $row['errors'] !== [])->count();
        $summary = [
            'total' => count($rows),
            'valid' => count($rows) - $invalid,
            'invalid' => $invalid,
            'imported' => $imported,
            'skipped' => $skipped,
            'warnings' => 0,
        ];

        return [
            'summary' => $summary,
            'errors' => $errors,
            'warnings' => [],
            'message' => "{$imported} KK berhasil diimpor, {$skipped} baris dilewati.",
        ];
    }

    /**
     * @param  array<string, string>  $values
     * @return array<string, string>
     */
    private function normalizeRow(array $values): array
    {
        $gender = strtolower($values['gender'] ?? '');
        $gender = match (true) {
            in_array($gender, ['l', 'laki-laki', 'laki laki', 'male'], true) => 'L',
            in_array($gender, ['p', 'perempuan', 'female'], true) => 'P',
            default => strtoupper($gender),
        };

        $relationship = strtolower(trim($values['relationship'] ?? ''));
        $relationship = preg_replace('/[^a-z]+/', '_', $relationship);
        $relationship = trim((string) $relationship, '_');
        $relationship = match ($relationship) {
            '', 'lainnya', 'other', 'famili_lain', 'famili' => 'famili_lain',
            'kepala_keluarga', 'kepala', 'kk' => 'kepala_keluarga',
            'istri', 'suami', 'istri_suami' => 'istri_suami',
            'anak' => 'anak',
            'menantu' => 'menantu',
            'cucu' => 'cucu',
            'orang_tua', 'orangtua' => 'orang_tua',
            default => $relationship,
        };

        $status = strtolower(trim($values['status'] ?? ''));
        $status = match ($status) {
            '', 'aktif', 'active' => 'active',
            'pindah', 'moved' => 'moved',
            'meninggal', 'deceased' => 'deceased',
            'perlu_verifikasi', 'needs_verification' => 'needs_verification',
            default => $status,
        };

        return [
            'nik' => preg_replace('/\D/', '', $values['nik'] ?? '') ?? '',
            'full_name' => $values['full_name'] ?? '',
            'gender' => $gender,
            'kk_number' => preg_replace('/\D/', '', $values['kk_number'] ?? '') ?? '',
            'address' => $values['address'] ?? '',
            'rt_number' => $values['rt_number'] ?? '',
            'rw_number' => $values['rw_number'] ?? '',
            'village' => $values['village'] ?? '',
            'district' => $values['district'] ?? '',
            'city' => $values['city'] ?? '',
            'province' => $values['province'] ?? '',
            'postal_code' => $values['postal_code'] ?? '',
            'relationship' => $relationship,
            'birth_place' => $values['birth_place'] ?? '',
            'birth_date' => $this->normalizeDate($values['birth_date'] ?? ''),
            'religion' => $values['religion'] ?? '',
            'education' => $values['education'] ?? '',
            'occupation' => $values['occupation'] ?? '',
            'phone' => $values['phone'] ?? '',
            'status' => $status,
        ];
    }

    /**
     * @param  array<string, string>  $data
     * @param  array<string, bool>  $seenNik
     * @param  array<string, bool>  $seenKk
     * @return array{0: array<int, string>, 1: array<int, string>}
     */
    private function validateRow(array $data, array $seenNik, array $seenKk): array
    {
        $errors = [];
        $warnings = [];

        if (! preg_match('/^\d{16}$/', $data['nik'])) {
            $errors[] = 'NIK harus 16 digit angka.';
        } else {
            if (isset($seenNik[$data['nik']])) {
                $warnings[] = 'NIK duplikat di dalam berkas impor. Data tetap disimpan sebagai peringatan.';
            } elseif (Resident::query()->where('nik_hash', SensitiveData::hash($data['nik']))->exists()) {
                $warnings[] = 'NIK sudah terdaftar pada RT ini. Data tetap disimpan sebagai peringatan tanpa penggabungan otomatis.';
            }
        }

        if ($data['full_name'] === '') {
            $errors[] = 'Nama lengkap wajib diisi.';
        }

        if (! in_array($data['gender'], ['L', 'P'], true)) {
            $errors[] = 'Jenis kelamin harus L atau P.';
        }

        if (! preg_match('/^\d{16}$/', $data['kk_number'])) {
            $errors[] = 'Nomor KK harus 16 digit angka.';
        } elseif (isset($seenKk[$data['kk_number']])) {
            $errors[] = 'Nomor KK duplikat di dalam berkas impor. Impor tidak menggabungkan baris secara otomatis.';
        } elseif (Household::query()->where('kk_hash', SensitiveData::hash($data['kk_number']))->exists()) {
            $errors[] = 'Nomor KK sudah terdaftar pada RT ini. Impor tidak menggabungkan data secara otomatis; tambahkan anggota melalui input manual.';
        } else {
            if ($data['address'] === '') {
                $errors[] = 'Alamat wajib diisi untuk KK baru.';
            }
            if ($data['rt_number'] === '' || $data['rw_number'] === '') {
                $errors[] = 'RT dan RW wajib diisi untuk KK baru.';
            }
        }

        if (! in_array($data['relationship'], [
            'kepala_keluarga',
            'istri_suami',
            'anak',
            'menantu',
            'cucu',
            'orang_tua',
            'famili_lain',
            'lainnya',
        ], true)) {
            $errors[] = 'Hubungan keluarga tidak dikenali.';
        }

        if (! in_array($data['status'], ['active', 'moved', 'deceased', 'needs_verification'], true)) {
            $errors[] = 'Status warga tidak dikenali.';
        }

        return [$errors, $warnings];
    }

    private function normalizeDate(string $value): string
    {
        $value = trim($value);

        if ($value === '') {
            return '';
        }

        try {
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
                return Carbon::createFromFormat('Y-m-d', $value)->toDateString();
            }

            if (preg_match('/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/', $value)) {
                return Carbon::createFromFormat('d/m/Y', str_replace('-', '/', $value))->toDateString();
            }

            return Carbon::parse($value)->toDateString();
        } catch (\Throwable) {
            return '';
        }
    }
}
