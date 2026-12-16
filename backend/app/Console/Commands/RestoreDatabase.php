<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

class RestoreDatabase extends Command
{
    protected $signature = 'backup:restore {file : Path ke file .sql.gz.enc} {--force : Jalankan tanpa konfirmasi}';

    protected $description = 'Memulihkan database MySQL dari backup terenkripsi';

    public function handle(BackupService $backups): int
    {
        $path = (string) $this->argument('file');

        if (! File::exists($path)) {
            $this->error('File backup tidak ditemukan.');

            return self::FAILURE;
        }

        if (! $this->option('force') && ! $this->confirm('Restore akan menimpa database saat ini. Lanjutkan?')) {
            return self::FAILURE;
        }

        $config = config('database.connections.'.config('database.default'));

        if (($config['driver'] ?? null) !== 'mysql') {
            $this->error('Restore hanya mendukung MySQL.');

            return self::FAILURE;
        }

        try {
            $sql = $backups->decryptDump(File::get($path));
        } catch (\Throwable $exception) {
            $this->error('Gagal mendekripsi backup: '.$exception->getMessage());

            return self::FAILURE;
        }

        $process = new Process([
            (string) config('backup.mysql_path', 'mysql'),
            '--host='.$config['host'],
            '--port='.$config['port'],
            '--user='.$config['username'],
            $config['database'],
        ]);
        $process->setInput($sql);
        $process->setTimeout(600);

        if (! empty($config['password'])) {
            $process->setEnv(['MYSQL_PWD' => (string) $config['password']]);
        }

        $process->run();

        if (! $process->isSuccessful()) {
            $this->error('Restore gagal: '.trim($process->getErrorOutput()));

            return self::FAILURE;
        }

        $this->info('Restore database selesai.');

        return self::SUCCESS;
    }
}
