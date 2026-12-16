<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ContributionPaymentStatus;
use App\Http\Controllers\Controller;
use App\Models\ContributionBill;
use App\Models\Household;
use App\Models\PkhRecord;
use App\Models\Resident;
use App\Models\SocialAssessment;
use App\Services\SpreadsheetService;
use App\Support\AuditService;
use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExportController extends Controller
{
    public function __construct(private readonly SpreadsheetService $spreadsheets) {}

    public function households(Request $request): StreamedResponse
    {
        $tenant = TenantContext::tenant();
        $canViewSensitive = TenantContext::can('sensitive.view');

        $households = Household::query()
            ->with('headOfFamily')
            ->withCount('residents')
            ->orderBy('rt_number')
            ->orderBy('rw_number')
            ->orderBy('address')
            ->get();

        AuditService::log('export.households', Household::class, null, ['count' => $households->count()]);

        return $this->csvDownload(
            'data-kk-'.$tenant->slug.'-'.now()->format('Ymd').'.csv',
            ['nomor_kk', 'kepala_keluarga', 'jumlah_anggota', 'alamat', 'rt', 'rw', 'desa', 'kecamatan', 'kabupaten', 'provinsi', 'kode_pos', 'status', 'tanggal_kk'],
            $households->map(fn (Household $household): array => [
                $canViewSensitive ? $household->kk_number : Masking::kkNumber($household->kk_number),
                $household->headOfFamily?->full_name,
                $household->residents_count,
                $household->address,
                $household->rt_number,
                $household->rw_number,
                $household->village,
                $household->district,
                $household->city,
                $household->province,
                $household->postal_code,
                $household->status?->label(),
                $household->kk_issued_at?->toDateString(),
            ]),
        );
    }

    public function residents(Request $request): StreamedResponse
    {
        $tenant = TenantContext::tenant();
        $canViewSensitive = TenantContext::can('sensitive.view');

        $residents = Resident::query()
            ->with(['household'])
            ->orderBy('full_name')
            ->get();

        AuditService::log('export.residents', Resident::class, null, ['count' => $residents->count()]);

        return $this->csvDownload(
            'data-warga-'.$tenant->slug.'-'.now()->format('Ymd').'.csv',
            ['nik', 'nama_lengkap', 'jenis_kelamin', 'tempat_lahir', 'tanggal_lahir', 'hubungan_keluarga', 'status_perkawinan', 'agama', 'kewarganegaraan', 'pendidikan', 'pekerjaan', 'nama_ayah', 'nama_ibu', 'status_hidup', 'domisili', 'status_rumah', 'telepon', 'nomor_kk', 'alamat_kk', 'status_warga'],
            $residents->map(fn (Resident $resident): array => [
                $canViewSensitive ? $resident->nik : Masking::nik($resident->nik),
                $resident->full_name,
                $resident->gender,
                $resident->birth_place,
                $resident->birth_date?->toDateString(),
                $resident->relationship,
                $resident->marital_status,
                $resident->religion,
                $resident->citizenship,
                $resident->education,
                $resident->occupation,
                $resident->father_name,
                $resident->mother_name,
                $resident->life_status,
                $resident->domicile_status,
                $resident->housing_status,
                $resident->phone,
                $canViewSensitive ? $resident->household?->kk_number : Masking::kkNumber($resident->household?->kk_number),
                $resident->household?->address,
                $resident->status?->label(),
            ]),
        );
    }

    public function arrears(Request $request): StreamedResponse
    {
        $tenant = TenantContext::tenant();
        $canViewSensitive = TenantContext::can('sensitive.view');

        $request->validate([
            'period' => ['nullable', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
        ]);

        $bills = ContributionBill::query()
            ->with(['contributionType', 'household.headOfFamily', 'resident'])
            ->withSum(['payments as paid_total' => fn ($query) => $query->where('status', ContributionPaymentStatus::Valid)], 'amount')
            ->whereIn('status', ['unpaid', 'partial'])
            ->when($request->filled('period'), fn ($query) => $query->where('period', $request->string('period')->toString()))
            ->orderBy('due_date')
            ->get();

        AuditService::log('export.arrears', ContributionBill::class, null, [
            'count' => $bills->count(),
            'period' => $request->string('period')->toString() ?: null,
        ]);

        return $this->csvDownload(
            'tunggakan-'.$tenant->slug.'-'.now()->format('Ymd').'.csv',
            ['nama_kepala_keluarga', 'nomor_kk', 'alamat', 'jenis_iuran', 'periode', 'jatuh_tempo', 'nilai_tagihan', 'sudah_dibayar', 'sisa_tunggakan', 'status'],
            $bills->map(function (ContributionBill $bill) use ($canViewSensitive): array {
                $net = $bill->netAmount();
                $paid = (float) ($bill->paid_total ?? 0);

                return [
                    $bill->household?->headOfFamily?->full_name,
                    $canViewSensitive ? $bill->household?->kk_number : Masking::kkNumber($bill->household?->kk_number),
                    $bill->household?->address,
                    $bill->contributionType?->name,
                    $bill->period,
                    $bill->due_date?->toDateString(),
                    $net,
                    $paid,
                    max(0, round($net - $paid, 2)),
                    $bill->status?->label(),
                ];
            }),
        );
    }

    public function socialAssessments(Request $request): StreamedResponse
    {
        $tenant = TenantContext::tenant();

        $assessments = SocialAssessment::query()
            ->with(['household.headOfFamily', 'resident', 'recorder'])
            ->latest('assessed_at')
            ->get();

        AuditService::log('export.social_assessments', SocialAssessment::class, null, ['count' => $assessments->count()]);

        return $this->csvDownload(
            'data-desil-'.$tenant->slug.'-'.now()->format('Ymd').'.csv',
            ['kepala_keluarga', 'warga', 'desil', 'sumber', 'tanggal_data', 'status_verifikasi', 'petugas', 'catatan'],
            $assessments->map(fn (SocialAssessment $assessment): array => [
                $assessment->household?->headOfFamily?->full_name,
                $assessment->resident?->full_name,
                $assessment->decile,
                $assessment->source,
                $assessment->assessed_at?->toDateString(),
                $assessment->verification_status?->label(),
                $assessment->recorder?->name,
                $assessment->notes,
            ]),
        );
    }

    public function pkh(Request $request): StreamedResponse
    {
        $tenant = TenantContext::tenant();

        $records = PkhRecord::query()
            ->with(['household.headOfFamily', 'resident', 'recorder'])
            ->latest('verified_at')
            ->get();

        AuditService::log('export.pkh', PkhRecord::class, null, ['count' => $records->count()]);

        return $this->csvDownload(
            'data-pkh-'.$tenant->slug.'-'.now()->format('Ymd').'.csv',
            ['kepala_keluarga', 'warga', 'status_kepesertaan', 'nomor_referensi', 'sumber', 'tanggal_verifikasi', 'status_verifikasi', 'petugas', 'catatan'],
            $records->map(fn (PkhRecord $record): array => [
                $record->household?->headOfFamily?->full_name,
                $record->resident?->full_name,
                $record->participation_status?->label(),
                $record->reference_number,
                $record->source,
                $record->verified_at?->toDateString(),
                $record->verification_status?->label(),
                $record->recorder?->name,
                $record->notes,
            ]),
        );
    }

    /**
     * @param  array<int, string>  $headers
     * @param  iterable<int, array<int, mixed>>  $rows
     */
    private function csvDownload(string $filename, array $headers, iterable $rows): StreamedResponse
    {
        if (request('format') === 'xlsx') {
            return $this->spreadsheets->xlsxDownload(
                (string) preg_replace('/\.csv$/i', '.xlsx', $filename),
                $headers,
                $rows,
            );
        }

        return response()->streamDownload(function () use ($headers, $rows): void {
            $handle = fopen('php://output', 'w');
            fwrite($handle, "\xEF\xBB\xBF");
            fputcsv($handle, $headers);

            foreach ($rows as $row) {
                fputcsv($handle, $row);
            }

            fclose($handle);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store, no-cache',
        ]);
    }
}
