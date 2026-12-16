<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Import\PreviewImportRequest;
use App\Http\Resources\DataImportResource;
use App\Jobs\ProcessDataImport;
use App\Models\DataImport;
use App\Models\PkhRecord;
use App\Models\SocialAssessment;
use App\Services\EntitlementService;
use App\Services\SocialImportService;
use App\Services\SpreadsheetService;
use App\Support\AuditService;
use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SocialImportController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function template(Request $request, string $kind, SocialImportService $imports, SpreadsheetService $spreadsheets): StreamedResponse
    {
        $kind = $kind === 'pkh' ? 'pkh' : 'desil';
        AuditService::log('import.'.$kind.'.template_downloaded', $kind === 'desil' ? SocialAssessment::class : PkhRecord::class);

        if ($request->string('format')->toString() === 'xlsx') {
            return $spreadsheets->xlsxDownload(
                'template-impor-'.$kind.'.xlsx',
                $imports->templateHeaders($kind),
                [$imports->templateSample($kind)],
            );
        }

        return response()->streamDownload(function () use ($imports, $kind): void {
            $handle = fopen('php://output', 'w');
            fwrite($handle, "\xEF\xBB\xBF");
            fputcsv($handle, $imports->templateHeaders($kind));
            fputcsv($handle, $imports->templateSample($kind));
            fclose($handle);
        }, 'template-impor-'.$kind.'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function preview(PreviewImportRequest $request, string $kind, SocialImportService $imports): JsonResponse
    {
        $kind = $kind === 'pkh' ? 'pkh' : 'desil';
        $analysis = $imports->analyze($request->file('file'), $kind);

        return response()->json([
            'summary' => $analysis['summary'],
            'rows' => collect($analysis['rows'])->map(fn (array $row): array => [
                'line' => $row['line'],
                'data' => [
                    'nomor_kk' => Masking::kkNumber($row['data']['nomor_kk']),
                    'nik' => $row['data']['nik'] ? Masking::nik($row['data']['nik']) : '',
                    'nama_warga' => $row['data']['nama_warga'],
                    'keterangan' => $kind === 'desil'
                        ? 'Desil '.$row['data']['decile']
                        : ($row['data']['participation_status'] ?? ''),
                ],
                'errors' => $row['errors'],
                'warnings' => $row['warnings'],
            ])->values(),
        ]);
    }

    public function commit(Request $request, string $kind): JsonResponse
    {
        $kind = $kind === 'pkh' ? 'pkh' : 'desil';
        $request->validate(['file' => ['required', 'file', 'mimes:csv,txt,xlsx,xls', 'max:10240']]);

        /** @var UploadedFile $file */
        $file = $request->file('file');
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

        AuditService::log('import.'.$kind.'.queued', $kind === 'desil' ? SocialAssessment::class : PkhRecord::class, $import->id, [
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
}
