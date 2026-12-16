<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use FilesystemIterator;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use ZipArchive;

class BackupFiles extends Command
{
    protected $signature = 'backup:files';

    protected $description = 'Membuat arsip terenkripsi berkas unggahan dan menghapus arsip lama sesuai retensi';

    public function handle(BackupService $backups): int
    {
        $directory = (string) config('backup.path');
        File::ensureDirectoryExists($directory);
        $file = rtrim($directory, '/\\').DIRECTORY_SEPARATOR.'wargart-files-'.now()->format('Ymd-His').'.zip.gz.enc';
        $tempZip = tempnam(sys_get_temp_dir(), 'wargart-files-');

        if ($tempZip === false) {
            $this->error('Gagal membuat berkas sementara.');

            return self::FAILURE;
        }

        $zip = new ZipArchive;

        if ($zip->open($tempZip, ZipArchive::OVERWRITE) !== true) {
            @unlink($tempZip);
            $this->error('Gagal membuat arsip ZIP.');

            return self::FAILURE;
        }

        $added = 0;

        foreach ((array) config('backup.files_paths', ['private', 'public']) as $relative) {
            $source = storage_path('app/'.trim((string) $relative, '/\\'));

            if (! is_dir($source)) {
                continue;
            }

            $iterator = new RecursiveIteratorIterator(
                new RecursiveDirectoryIterator($source, FilesystemIterator::SKIP_DOTS)
            );

            foreach ($iterator as $item) {
                if (! $item->isFile()) {
                    continue;
                }

                $fullPath = $item->getPathname();
                $inside = str_replace('\\', '/', substr($fullPath, strlen($source) + 1));
                $zip->addFile($fullPath, 'storage/app/'.trim((string) $relative, '/\\').'/'.$inside);
                $added++;
            }
        }

        $zip->close();

        if ($added === 0) {
            @unlink($tempZip);
        } else {
            File::put($file, $backups->encryptDump((string) file_get_contents($tempZip)), true);
            @chmod($file, 0600);
            @unlink($tempZip);
        }

        $cutoff = now()->subDays((int) config('backup.retention_days'))->getTimestamp();

        foreach (File::files($directory) as $existing) {
            if (str_starts_with($existing->getFilename(), 'wargart-') && $existing->getMTime() < $cutoff) {
                File::delete($existing->getPathname());
            }
        }

        if ($added === 0) {
            $this->info('Tidak ada berkas unggahan untuk dicadangkan.');

            return self::SUCCESS;
        }

        $offsite = $backups->copyOffsite($file);
        $pruned = $backups->pruneOffsite((int) config('backup.retention_days'));
        $this->info("Backup berkas terenkripsi selesai ({$added} berkas): ".$file);

        if ($offsite !== null) {
            $this->info('Salinan offsite disimpan di disk ['.config('backup.offsite_disk').']: '.$offsite);
        }

        if ($pruned > 0) {
            $this->info("{$pruned} backup offsite lama dihapus.");
        }

        return self::SUCCESS;
    }
}
