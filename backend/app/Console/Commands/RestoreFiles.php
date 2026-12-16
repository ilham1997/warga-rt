<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use ZipArchive;

class RestoreFiles extends Command
{
    protected $signature = 'backup:restore-files {file : Path ke arsip .zip.gz.enc} {--force : Jalankan tanpa konfirmasi}';

    protected $description = 'Memulihkan berkas unggahan dari arsip terenkripsi';

    public function handle(BackupService $backups): int
    {
        $path = (string) $this->argument('file');

        if (! File::exists($path)) {
            $this->error('File arsip tidak ditemukan.');

            return self::FAILURE;
        }

        if (! $this->option('force') && ! $this->confirm('Restore berkas akan menimpa berkas dengan nama sama. Lanjutkan?')) {
            return self::FAILURE;
        }

        try {
            $zipBytes = $backups->decryptDump(File::get($path));
        } catch (\Throwable $exception) {
            $this->error('Gagal mendekripsi arsip: '.$exception->getMessage());

            return self::FAILURE;
        }

        $tempZip = tempnam(sys_get_temp_dir(), 'wargart-restore-');

        if ($tempZip === false) {
            $this->error('Gagal membuat berkas sementara.');

            return self::FAILURE;
        }

        File::put($tempZip, $zipBytes);
        $zip = new ZipArchive;

        if ($zip->open($tempZip) !== true) {
            @unlink($tempZip);
            $this->error('Arsip ZIP tidak valid.');

            return self::FAILURE;
        }

        for ($index = 0; $index < $zip->numFiles; $index++) {
            $name = (string) $zip->getNameIndex($index);

            if (! str_starts_with($name, 'storage/app/') || str_contains($name, '..')) {
                $zip->close();
                @unlink($tempZip);
                $this->error('Arsip berisi path yang tidak diizinkan: '.$name);

                return self::FAILURE;
            }
        }

        $zip->extractTo(base_path());
        $zip->close();
        @unlink($tempZip);

        $this->info('Restore berkas unggahan selesai.');

        return self::SUCCESS;
    }
}
