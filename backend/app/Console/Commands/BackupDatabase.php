<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

class BackupDatabase extends Command
{
    protected $signature = 'backup:database';

    protected $description = 'Membuat backup database MySQL terenkripsi dan menghapus backup lama sesuai retensi';

    public function handle(BackupService $backups): int
    {
        $config = config('database.connections.'.config('database.default'));

        if (($config['driver'] ?? null) !== 'mysql') {
            $this->error('Command backup ini saat ini hanya mendukung koneksi MySQL.');

            return self::FAILURE;
        }

        $directory = (string) config('backup.path');
        File::ensureDirectoryExists($directory);
        $file = rtrim($directory, '/\\').DIRECTORY_SEPARATOR.'wargart-'.now()->format('Ymd-His').'.sql.gz.enc';

        $process = new Process([
            (string) config('backup.mysqldump_path'),
            '--host='.$config['host'],
            '--port='.$config['port'],
            '--user='.$config['username'],
            '--single-transaction',
            '--routines',
            '--triggers',
            '--no-tablespaces',
            $config['database'],
        ]);
        $process->setTimeout(600);

        if (! empty($config['password'])) {
            $process->setEnv(['MYSQL_PWD' => (string) $config['password']]);
        }

        $process->run();

        if (! $process->isSuccessful()) {
            $this->error('Backup gagal: '.trim($process->getErrorOutput()));

            return self::FAILURE;
        }

        File::put($file, $backups->encryptDump($process->getOutput()), true);
        @chmod($file, 0600);

        $cutoff = now()->subDays((int) config('backup.retention_days'))->getTimestamp();

        foreach (File::files($directory) as $existing) {
            if (str_starts_with($existing->getFilename(), 'wargart-') && $existing->getMTime() < $cutoff) {
                File::delete($existing->getPathname());
            }
        }

        $offsite = $backups->copyOffsite($file);
        $pruned = $backups->pruneOffsite((int) config('backup.retention_days'));
        $this->info('Backup database terenkripsi selesai: '.$file);

        if ($offsite !== null) {
            $this->info('Salinan offsite disimpan di disk ['.config('backup.offsite_disk').']: '.$offsite);
        }

        if ($pruned > 0) {
            $this->info("{$pruned} backup offsite lama dihapus.");
        }

        return self::SUCCESS;
    }
}
