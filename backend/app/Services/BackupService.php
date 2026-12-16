<?php

namespace App\Services;

use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class BackupService
{
    public function encryptDump(string $sql): string
    {
        $compressed = gzencode($sql, 9);

        if ($compressed === false) {
            throw new \RuntimeException('Gagal mengompresi dump database.');
        }

        return Crypt::encryptString($compressed);
    }

    public function decryptDump(string $payload): string
    {
        $compressed = Crypt::decryptString($payload);
        $sql = gzdecode($compressed);

        if ($sql === false) {
            throw new \RuntimeException('Gagal mengekstrak dump database.');
        }

        return $sql;
    }

    public function copyOffsite(string $file): ?string
    {
        $disk = config('backup.offsite_disk');

        if (empty($disk)) {
            return null;
        }

        try {
            $prefix = trim((string) config('backup.offsite_prefix', 'wargart-backups'), '/');
            $target = ($prefix !== '' ? $prefix.'/' : '').basename($file);
            Storage::disk($disk)->put($target, file_get_contents($file));

            return $target;
        } catch (\Throwable $exception) {
            Log::warning('Backup offsite gagal disalin: '.$exception->getMessage(), ['file' => $file]);

            return null;
        }
    }

    public function pruneOffsite(int $retentionDays): int
    {
        $diskName = config('backup.offsite_disk');

        if (empty($diskName) || $retentionDays <= 0) {
            return 0;
        }

        try {
            $disk = Storage::disk($diskName);
            $prefix = trim((string) config('backup.offsite_prefix', 'wargart-backups'), '/');
            $cutoff = now()->subDays($retentionDays)->getTimestamp();
            $deleted = 0;

            foreach ($disk->files($prefix) as $file) {
                if (basename($file) !== '' && str_starts_with(basename($file), 'wargart-') && $disk->lastModified($file) < $cutoff) {
                    $disk->delete($file);
                    $deleted++;
                }
            }

            return $deleted;
        } catch (\Throwable $exception) {
            Log::warning('Gagal membersihkan backup offsite: '.$exception->getMessage());

            return 0;
        }
    }
}
