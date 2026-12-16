<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Import\PreviewImportRequest;
use App\Http\Resources\DataImportResource;
use App\Jobs\ProcessDataImport;
use App\Models\DataImport;
use App\Models\Household;
use App\Models\Resident;
use App\Services\EntitlementService;
use App\Services\ResidentImportService;
use App\Services\SpreadsheetService;
use App\Support\AuditService;
use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ImportController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function template(Request $request, ResidentImportService $imports, SpreadsheetService $spreadsheets): StreamedResponse
    {
        return $this->downloadTemplate(
            $request,
            $spreadsheets,
            'template-impor-warga',
            $imports->residentTemplateHeaders(),
            $imports->residentTemplateSample(),
            'import.template_downloaded',
        );
    }

    public function householdsTemplate(Request $request, ResidentImportService $imports, SpreadsheetService $spreadsheets): StreamedResponse
    {
        return $this->downloadTemplate(
            $request,
            $spreadsheets,
            'template-impor-kk',
            $imports->householdTemplateHeaders(),
            $imports->householdTemplateSample(),
            'import.household_template_downloaded',
        );
    }

    public function preview(PreviewImportRequest $request, ResidentImportService $imports): JsonResponse
    {
        $analysis = $imports->analyzeResidents($request->file('file'));

        return response()->json([
            'summary' => $analysis['summary'],
            'rows' => collect($analysis['rows'])->map(fn (array $row): array => [
                'line' => $row['line'],
                'data' => [
                    'nik' => Masking::nik($row['data']['nik']),
                    'nama_lengkap' => $row['data']['full_name'],
                    'jenis_kelamin' => $row['data']['gender'],
                    'nomor_kk' => Masking::kkNumber($row['data']['kk_number']),
                    'alamat' => $row['data']['address'],
                    'hubungan_keluarga' => $row['data']['relationship'],
                ],
                'errors' => $row['errors'],
                'warnings' => $row['warnings'],
            ])->values(),
        ]);
    }

    public function householdsPreview(PreviewImportRequest $request, ResidentImportService $imports): JsonResponse
    {
        $analysis = $imports->analyzeHouseholds($request->file('file'));

        return response()->json([
            'summary' => $analysis['summary'],
            'rows' => collect($analysis['rows'])->map(fn (array $row): array => [
                'line' => $row['line'],
                'data' => [
                    'nomor_kk' => Masking::kkNumber($row['data']['kk_number']),
                    'alamat' => $row['data']['address'],
                    'rt' => $row['data']['rt_number'],
                    'rw' => $row['data']['rw_number'],
                    'desa' => $row['data']['village'],
                    'status' => $row['data']['status'],
                ],
                'errors' => $row['errors'],
                'warnings' => $row['warnings'],
            ])->values(),
        ]);
    }

    public function commit(PreviewImportRequest $request): JsonResponse
    {
        return $this->queueImport($request, 'residents', $request->file('file'));
    }

    public function householdsCommit(PreviewImportRequest $request): JsonResponse
    {
        return $this->queueImport($request, 'households', $request->file('file'));
    }

    public function show(DataImport $dataImport): JsonResponse
    {
        $requiredPermission = in_array($dataImport->kind, ['residents', 'households'], true)
            ? 'residents.manage'
            : 'social.manage';

        abort_unless(TenantContext::can($requiredPermission), 403, 'Anda tidak memiliki izin untuk melihat status impor ini.');

        return response()->json(['import' => new DataImportResource($dataImport)]);
    }

    private function queueImport(Request $request, string $kind, UploadedFile $file): JsonResponse
    {
        $tenant = TenantContext::tenant();

        if (! $this->entitlements->withinStorageLimit($tenant, (int) $file->getSize())) {
            throw ValidationException::withMessages([
                'file' => 'Kuota penyimpanan paket RT tidak mencukupi untuk mengunggah berkas impor ini.',
            ]);
        }

        $path = $file->store('imports', 'local');

        $import = DataImport::create([
            'tenant_id' => $tenant->id,
            'user_id' => $request->user()->id,
            'kind' => $kind,
            'original_filename' => $file->getClientOriginalName(),
            'file_path' => $path,
            'status' => 'queued',
        ]);

        ProcessDataImport::dispatch($import->id);
        $import->refresh();

        $summary = $import->summary ?? [];

        AuditService::log('import.'.$kind.'.queued', Resident::class, $import->id, [
            'import_id' => $import->id,
            'status' => $import->status,
            'imported' => $summary['imported'] ?? 0,
        ]);

        $payload = [
            'imported' => (int) ($summary['imported'] ?? 0),
            'skipped' => (int) ($summary['skipped'] ?? 0),
            'errors' => $import->errors ?? [],
            'warnings' => $import->warnings ?? [],
            'message' => $import->message ?? 'Berkas impor sedang diproses di antrean.',
            'import' => new DataImportResource($import),
        ];

        if ($import->status === 'failed') {
            return response()->json($payload, 422);
        }

        if (! $import->isFinished()) {
            return response()->json($payload, 202);
        }

        return response()->json($payload, 200);
    }

    /**
     * @param  array<int, string>  $headers
     * @param  array<int, string>  $sample
     */
    private function downloadTemplate(
        Request $request,
        SpreadsheetService $spreadsheets,
        string $basename,
        array $headers,
        array $sample,
        string $auditAction,
    ): StreamedResponse {
        AuditService::log($auditAction, Household::class);

        if ($request->string('format')->toString() === 'xlsx') {
            return $spreadsheets->xlsxDownload($basename.'.xlsx', $headers, [$sample]);
        }

        return response()->streamDownload(function () use ($headers, $sample): void {
            $handle = fopen('php://output', 'w');
            fwrite($handle, "\xEF\xBB\xBF");
            fputcsv($handle, $headers);
            fputcsv($handle, $sample);
            fclose($handle);
        }, $basename.'.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }
}
