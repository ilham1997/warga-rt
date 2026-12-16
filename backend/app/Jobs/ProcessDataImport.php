<?php

namespace App\Jobs;

use App\Models\DataImport;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\ResidentImportService;
use App\Services\SocialImportService;
use App\Support\TenantContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Http\UploadedFile;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ProcessDataImport implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $backoff = 5;

    public int $timeout = 600;

    public function __construct(public string $importId) {}

    public function handle(ResidentImportService $residents, SocialImportService $social): void
    {
        $import = DataImport::query()->find($this->importId);

        if ($import === null) {
            return;
        }

        if ($import->status === 'completed') {
            return;
        }

        $tenant = Tenant::query()->find($import->tenant_id);

        if ($tenant === null) {
            $import->update(['status' => 'failed', 'message' => 'Tenant untuk impor tidak ditemukan.', 'completed_at' => now()]);

            return;
        }

        $membership = TenantUser::query()
            ->where('tenant_id', $tenant->id)
            ->when($import->user_id, fn ($query) => $query->where('user_id', $import->user_id))
            ->first()
            ?? TenantUser::query()->where('tenant_id', $tenant->id)->where('role', 'owner')->first()
            ?? TenantUser::query()->where('tenant_id', $tenant->id)->first();

        if ($membership === null) {
            $import->update(['status' => 'failed', 'message' => 'Tidak ada keanggotaan RT untuk memproses impor.', 'completed_at' => now()]);

            return;
        }

        TenantContext::set($tenant, $membership);
        $storedPath = $import->file_path;
        $actor = $import->user_id ? User::query()->find($import->user_id) : null;
        $completed = false;

        try {
            $import->update([
                'status' => 'processing',
                'started_at' => $import->started_at ?? now(),
            ]);

            if (! $storedPath || ! Storage::disk('local')->exists($storedPath)) {
                throw new \RuntimeException('Berkas impor tidak ditemukan.');
            }

            $absolutePath = Storage::disk('local')->path($storedPath);
            $uploaded = new UploadedFile($absolutePath, $import->original_filename, null, null, true);

            $analysis = match ($import->kind) {
                'residents' => $residents->analyzeResidents($uploaded),
                'households' => $residents->analyzeHouseholds($uploaded),
                'desil', 'pkh' => $social->analyze($uploaded, $import->kind),
                default => throw new \RuntimeException('Jenis impor tidak dikenali.'),
            };

            $totalRows = count($analysis['rows']);
            $processedRows = min((int) $import->processed_rows, $totalRows);
            $summary = $import->summary ?? [
                'total' => $totalRows,
                'valid' => $analysis['summary']['valid'] ?? 0,
                'invalid' => $analysis['summary']['invalid'] ?? 0,
                'imported' => 0,
                'skipped' => 0,
                'warnings' => 0,
            ];
            $summary['total'] = $totalRows;
            $summary['processed'] = $processedRows;
            $errors = $import->errors ?? [];
            $warnings = $import->warnings ?? [];
            $batchSize = max(1, (int) config('imports.batch_size', 100));

            $import->update(['total_rows' => $totalRows, 'processed_rows' => $processedRows]);

            while ($processedRows < $totalRows) {
                $result = DB::transaction(function () use (
                    $import,
                    $uploaded,
                    $tenant,
                    $actor,
                    $analysis,
                    $processedRows,
                    $batchSize,
                    $residents,
                    $social,
                ): array {
                    return match ($import->kind) {
                        'residents' => $residents->processResidents($import, $uploaded, $tenant, $actor, $analysis, $processedRows, $batchSize),
                        'households' => $residents->processHouseholds($analysis, $tenant, $processedRows, $batchSize),
                        'desil', 'pkh' => $social->process($import, $uploaded, $tenant, $actor, $analysis, $processedRows, $batchSize),
                    };
                });

                $summary['imported'] = (int) ($summary['imported'] ?? 0) + (int) ($result['summary']['imported'] ?? 0);
                $summary['skipped'] = (int) ($summary['skipped'] ?? 0) + (int) ($result['summary']['skipped'] ?? 0);
                $summary['warnings'] = (int) ($summary['warnings'] ?? 0) + (int) ($result['summary']['warnings'] ?? 0);
                $errors = array_merge($errors, $result['errors']);
                $warnings = array_merge($warnings, $result['warnings'] ?? []);
                $processedRows = min($totalRows, $processedRows + $batchSize);
                $summary['processed'] = $processedRows;

                $import->update([
                    'processed_rows' => $processedRows,
                    'summary' => $summary,
                    'errors' => $errors,
                    'warnings' => $warnings,
                    'message' => "Memproses {$processedRows}/{$totalRows} baris...",
                ]);
            }

            $finalMessage = match ($import->kind) {
                'residents' => "{$summary['imported']} warga berhasil diimpor, {$summary['skipped']} baris dilewati.",
                'households' => "{$summary['imported']} KK berhasil diimpor, {$summary['skipped']} baris dilewati.",
                'desil' => "Impor data desil selesai: {$summary['imported']} catatan baru disimpan, {$summary['skipped']} baris dilewati.",
                default => "Impor data PKH selesai: {$summary['imported']} catatan baru disimpan, {$summary['skipped']} baris dilewati.",
            };

            $import->update([
                'status' => 'completed',
                'processed_rows' => $totalRows,
                'summary' => $summary,
                'errors' => $errors,
                'warnings' => $warnings,
                'message' => $finalMessage,
                'completed_at' => now(),
                'file_path' => null,
            ]);

            if ($storedPath) {
                Storage::disk('local')->delete($storedPath);
            }

            $completed = true;
        } catch (\Throwable $exception) {
            if ($this->attempts() >= $this->tries) {
                report($exception);
                $import->update([
                    'status' => 'failed',
                    'message' => 'Impor gagal: '.$exception->getMessage(),
                    'errors' => array_merge($import->errors ?? [], [$exception->getMessage()]),
                    'completed_at' => now(),
                    'file_path' => null,
                ]);

                if ($storedPath) {
                    Storage::disk('local')->delete($storedPath);
                }
            } else {
                throw $exception;
            }
        } finally {
            TenantContext::reset();
        }
    }

    public function failed(\Throwable $exception): void
    {
        $import = DataImport::query()->find($this->importId);

        if ($import === null) {
            return;
        }

        $storedPath = $import->file_path;
        $import->update([
            'status' => 'failed',
            'message' => 'Impor gagal: '.$exception->getMessage(),
            'errors' => array_merge($import->errors ?? [], [$exception->getMessage()]),
            'completed_at' => now(),
            'file_path' => null,
        ]);

        if ($storedPath) {
            Storage::disk('local')->delete($storedPath);
        }
    }
}
