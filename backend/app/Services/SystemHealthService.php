<?php

namespace App\Services;

use App\Models\AppSetting;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class SystemHealthService
{
    /**
     * @return array<string, mixed>
     */
    public function check(): array
    {
        $databaseOk = true;

        try {
            DB::select('select 1');
        } catch (\Throwable) {
            $databaseOk = false;
        }

        $queueBacklog = null;

        try {
            if (Schema::hasTable('jobs')) {
                $queueBacklog = DB::table('jobs')->count();
            }
        } catch (\Throwable) {
            $queueBacklog = null;
        }

        $backupDirectory = (string) config('backup.path');
        $latestBackup = null;
        $backupAgeHours = null;

        if (is_dir($backupDirectory)) {
            $files = collect(File::files($backupDirectory))
                ->filter(fn ($file) => str_ends_with($file->getFilename(), '.sql.gz.enc'))
                ->sortByDesc(fn ($file) => $file->getMTime());

            if ($files->isNotEmpty()) {
                $latestBackup = $files->first()->getFilename();
                $backupAgeHours = round((now()->getTimestamp() - $files->first()->getMTime()) / 3600, 1);
            }
        }

        $diskFreeMb = round(@disk_free_space(base_path()) / 1024 / 1024, 0);
        $backupStale = $backupAgeHours === null || $backupAgeHours > (int) config('monitoring.backup_stale_hours', 30);
        $diskFreeMb = is_numeric($diskFreeMb) ? (float) $diskFreeMb : null;
        $diskLow = $diskFreeMb !== null && $diskFreeMb < (int) config('monitoring.disk_free_min_mb', 200);
        $queueBacklogHigh = $queueBacklog !== null && $queueBacklog > 100;

        $status = $databaseOk && ! $backupStale && ! $diskLow && ! $queueBacklogHigh ? 'ok' : 'degraded';

        $payload = [
            'status' => $status,
            'database' => $databaseOk ? 'ok' : 'error',
            'queue_backlog' => $queueBacklog,
            'queue_backlog_high' => $queueBacklogHigh,
            'latest_backup' => $latestBackup,
            'backup_age_hours' => $backupAgeHours,
            'backup_stale' => $backupStale,
            'disk_free_mb' => $diskFreeMb,
            'disk_low' => $diskLow,
            'payment_gateway_enabled' => AppSetting::get('payment_gateway_enabled', 'false') === 'true',
            'checked_at' => now()->toIso8601String(),
        ];

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $health
     */
    public function logIfDegraded(array $health): void
    {
        if (($health['status'] ?? 'ok') === 'ok') {
            return;
        }

        Log::warning('WargaRT health check degraded', [
            'database' => $health['database'] ?? null,
            'queue_backlog' => $health['queue_backlog'] ?? null,
            'backup_age_hours' => $health['backup_age_hours'] ?? null,
            'disk_free_mb' => $health['disk_free_mb'] ?? null,
        ]);
    }
}
