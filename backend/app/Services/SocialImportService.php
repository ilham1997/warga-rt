<?php

namespace App\Services;

use App\Enums\ParticipationStatus;
use App\Enums\VerificationStatus;
use App\Models\DataImport;
use App\Models\Household;
use App\Models\PkhRecord;
use App\Models\Resident;
use App\Models\SocialAssessment;
use App\Models\Tenant;
use App\Models\User;
use App\Support\SensitiveData;
use App\Support\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;

class SocialImportService
{
    public function __construct(private readonly SpreadsheetService $spreadsheets) {}

    /**
     * @return array<int, string>
     */
    public function templateHeaders(string $kind): array
    {
        return $kind === 'desil'
            ? ['nomor_kk', 'nik', 'nama_warga', 'decile', 'source', 'assessed_at', 'verification_status', 'notes']
            : ['nomor_kk', 'nik', 'nama_warga', 'participation_status', 'reference_number', 'start_date', 'end_date', 'source', 'verified_at', 'verification_status', 'notes'];
    }

    /**
     * @return array<int, string>
     */
    public function templateSample(string $kind): array
    {
        return $kind === 'desil'
            ? ['3273010101010001', '', 'Budi Santoso', '3', 'Data pendataan RT', now()->toDateString(), 'verified_internal', '']
            : ['3273010101010001', '', 'Budi Santoso', 'registered', 'PKH-001', now()->toDateString(), '', 'Data pendataan RT', now()->toDateString(), 'verified_internal', ''];
    }

    /**
     * @return array{rows: array<int, array{line: int, data: array<string, string>, household: Household|null, resident: Resident|null, errors: array<int, string>, warnings: array<int, string>}>, summary: array<string, int>}
     */
    public function analyze(UploadedFile $file, string $kind): array
    {
        $rawRows = $this->spreadsheets->readRows($file);

        if ($rawRows === []) {
            abort(422, 'Berkas tidak dapat dibaca atau kosong.');
        }

        $headers = array_shift($rawRows) ?: [];
        $headers = array_map(fn ($value): string => trim(str_replace("\xEF\xBB\xBF", '', (string) $value)), $headers);
        $map = array_flip(array_map(fn (string $value): string => strtolower(trim($value)), $headers));
        $rows = [];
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

            $data = $this->normalize($values, $kind);
            $household = $this->findHousehold($data['nomor_kk'] ?? '');
            $resident = $this->findResident($data, $household);
            $errors = $this->validateRow($data, $kind, $household, $resident);

            $rows[] = [
                'line' => $line,
                'data' => $data,
                'household' => $household,
                'resident' => $resident,
                'errors' => $errors,
                'warnings' => [],
            ];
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
     * @param  array{rows: array<int, array{line: int, data: array<string, string>, household: Household|null, resident: Resident|null, errors: array<int, string>, warnings: array<int, string>}>, summary: array<string, int>}|null  $analysis
     * @return array{summary: array<string, int>, errors: array<int, string>, warnings: array<int, string>, message: string}
     */
    public function process(
        DataImport $import,
        UploadedFile $file,
        Tenant $tenant,
        ?User $actor,
        ?array $analysis = null,
        int $offset = 0,
        ?int $limit = null,
    ): array {
        $analysis ??= $this->analyze($file, $import->kind);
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

            $household = $row['household'];
            $resident = $row['resident'];
            $data = $row['data'];

            if ($import->kind === 'desil') {
                SocialAssessment::create([
                    'tenant_id' => $tenant->id,
                    'household_id' => $household?->id,
                    'resident_id' => $resident?->id,
                    'decile' => $data['decile'] !== '' ? (int) $data['decile'] : null,
                    'source' => $data['source'],
                    'assessed_at' => $this->dateOrNow($data['assessed_at']),
                    'verification_status' => $data['verification_status'] ?: 'unverified',
                    'recorded_by' => $actor?->id,
                    'notes' => $data['notes'] ?: 'Dibuat melalui impor CSV.',
                ]);
            } else {
                PkhRecord::create([
                    'tenant_id' => $tenant->id,
                    'household_id' => $household?->id,
                    'resident_id' => $resident?->id,
                    'participation_status' => $data['participation_status'],
                    'reference_number' => TenantContext::can('sensitive.view') ? ($data['reference_number'] ?: null) : null,
                    'start_date' => $data['start_date'] ?: null,
                    'end_date' => $data['end_date'] ?: null,
                    'source' => $data['source'],
                    'verified_at' => $this->dateOrNow($data['verified_at']),
                    'verification_status' => $data['verification_status'] ?: 'unverified',
                    'recorded_by' => $actor?->id,
                    'notes' => $data['notes'] ?: 'Dibuat melalui impor CSV.',
                ]);
            }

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
            'message' => $import->kind === 'desil'
                ? "Impor data desil selesai: {$imported} catatan baru disimpan, {$skipped} baris dilewati."
                : "Impor data PKH selesai: {$imported} catatan baru disimpan, {$skipped} baris dilewati.",
        ];
    }

    /**
     * @param  array<string, string>  $values
     * @return array<string, string>
     */
    private function normalize(array $values, string $kind): array
    {
        $data = [
            'nomor_kk' => preg_replace('/\D/', '', $values['nomor_kk'] ?? '') ?? '',
            'nik' => preg_replace('/\D/', '', $values['nik'] ?? '') ?? '',
            'nama_warga' => $values['nama_warga'] ?? $values['nama'] ?? '',
            'source' => $values['source'] ?? $values['sumber'] ?? '',
            'verification_status' => strtolower($values['verification_status'] ?? 'unverified'),
            'notes' => $values['notes'] ?? $values['catatan'] ?? '',
        ];

        if ($kind === 'desil') {
            $data['decile'] = $values['decile'] ?? $values['desil'] ?? '';
            $data['assessed_at'] = $values['assessed_at'] ?? $values['tanggal'] ?? '';
        } else {
            $data['participation_status'] = strtolower($values['participation_status'] ?? 'unknown');
            $data['reference_number'] = $values['reference_number'] ?? '';
            $data['start_date'] = $values['start_date'] ?? '';
            $data['end_date'] = $values['end_date'] ?? '';
            $data['verified_at'] = $values['verified_at'] ?? '';
        }

        return $data;
    }

    /**
     * @param  array<string, string>  $data
     * @return array<int, string>
     */
    private function validateRow(array $data, string $kind, ?Household $household, ?Resident $resident): array
    {
        $errors = [];

        if (! preg_match('/^\d{16}$/', $data['nomor_kk'])) {
            $errors[] = 'Nomor KK harus 16 digit.';
        } elseif ($household === null) {
            $errors[] = 'KK tidak ditemukan pada RT ini.';
        }

        if ($data['nik'] !== '' && ! preg_match('/^\d{16}$/', $data['nik'])) {
            $errors[] = 'NIK harus 16 digit.';
        } elseif ($data['nik'] !== '' && $resident === null) {
            $errors[] = 'NIK tidak ditemukan atau bukan anggota KK tersebut.';
        }

        if ($data['source'] === '') {
            $errors[] = 'Sumber data wajib diisi.';
        }

        if (! in_array($data['verification_status'], array_column(VerificationStatus::cases(), 'value'), true)) {
            $errors[] = 'Status verifikasi tidak dikenali.';
        }

        if ($kind === 'desil') {
            if ($data['decile'] !== '' && (! ctype_digit($data['decile']) || (int) $data['decile'] < 1 || (int) $data['decile'] > 10)) {
                $errors[] = 'Desil harus 1-10.';
            }

            if ($data['assessed_at'] !== '' && ! $this->validDate($data['assessed_at'])) {
                $errors[] = 'Tanggal penilaian tidak valid.';
            }
        } else {
            if (! in_array($data['participation_status'], array_column(ParticipationStatus::cases(), 'value'), true)) {
                $errors[] = 'Status kepesertaan PKH tidak dikenali.';
            }

            if ($data['verified_at'] !== '' && ! $this->validDate($data['verified_at'])) {
                $errors[] = 'Tanggal verifikasi tidak valid.';
            }

            if ($data['start_date'] !== '' && ! $this->validDate($data['start_date'])) {
                $errors[] = 'Tanggal mulai tidak valid.';
            }

            if ($data['end_date'] !== '' && ! $this->validDate($data['end_date'])) {
                $errors[] = 'Tanggal selesai tidak valid.';
            }

            if ($data['start_date'] !== '' && $data['end_date'] !== '' && $data['end_date'] < $data['start_date']) {
                $errors[] = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
            }
        }

        return $errors;
    }

    private function findHousehold(string $kk): ?Household
    {
        if ($kk === '') {
            return null;
        }

        return Household::query()->where('kk_hash', SensitiveData::hash($kk))->first();
    }

    /**
     * @param  array<string, string>  $data
     */
    private function findResident(array $data, ?Household $household): ?Resident
    {
        if ($household === null) {
            return null;
        }

        if ($data['nik'] !== '') {
            return Resident::query()
                ->where('household_id', $household->id)
                ->where('nik_hash', SensitiveData::hash($data['nik']))
                ->first();
        }

        if ($data['nama_warga'] !== '') {
            return Resident::query()
                ->where('household_id', $household->id)
                ->where('full_name', 'like', $data['nama_warga'])
                ->first();
        }

        return null;
    }

    private function dateOrNow(string $value): string
    {
        return $value !== '' ? Carbon::parse($value)->toDateString() : now()->toDateString();
    }

    private function validDate(string $value): bool
    {
        try {
            Carbon::parse($value);

            return true;
        } catch (\Throwable) {
            return false;
        }
    }
}
