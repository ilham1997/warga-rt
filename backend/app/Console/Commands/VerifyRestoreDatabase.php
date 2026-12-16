<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use PDO;
use Symfony\Component\Process\Process;

class VerifyRestoreDatabase extends Command
{
    protected $signature = 'backup:verify-restore {--keep : Jangan hapus database sementara setelah verifikasi}';

    protected $description = 'Membuat backup, memulihkannya ke database MySQL sementara, dan memverifikasi hasil restore';

    public function handle(BackupService $backups): int
    {
        $config = config('database.connections.'.config('database.default'));

        if (($config['driver'] ?? null) !== 'mysql') {
            $this->error('Verifikasi restore hanya mendukung MySQL.');

            return self::FAILURE;
        }

        $dsn = 'mysql:host='.$config['host'].';port='.$config['port'].';charset=utf8mb4';
        $tempDatabase = $config['database'].'_restore_test_'.now()->format('YmdHis').'_'.Str::lower(Str::random(4));

        try {
            $admin = new PDO($dsn, (string) $config['username'], (string) $config['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            ]);
            $admin->exec("CREATE DATABASE `{$tempDatabase}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        } catch (\Throwable $exception) {
            $this->error('Gagal membuat database sementara: '.$exception->getMessage());

            return self::FAILURE;
        }

        try {
            $exitCode = Artisan::call('backup:database');
            $this->line(trim(Artisan::output()));

            if ($exitCode !== static::SUCCESS) {
                throw new \RuntimeException('Command backup:database gagal.');
            }

            $backupFile = collect(File::files((string) config('backup.path')))
                ->filter(fn ($file) => str_starts_with($file->getFilename(), 'wargart-') && str_ends_with($file->getFilename(), '.sql.gz.enc'))
                ->sortByDesc(fn ($file) => $file->getMTime())
                ->first();

            if ($backupFile === null) {
                throw new \RuntimeException('File backup database tidak ditemukan.');
            }

            $sql = $backups->decryptDump(File::get($backupFile->getPathname()));
            $process = new Process([
                (string) config('backup.mysql_path', 'mysql'),
                '--host='.$config['host'],
                '--port='.$config['port'],
                '--user='.$config['username'],
                $tempDatabase,
            ]);
            $process->setInput($sql);
            $process->setTimeout(600);

            if (! empty($config['password'])) {
                $process->setEnv(['MYSQL_PWD' => (string) $config['password']]);
            }

            $process->run();

            if (! $process->isSuccessful()) {
                throw new \RuntimeException('Restore ke database sementara gagal: '.trim($process->getErrorOutput()));
            }

            $pdo = new PDO($dsn.';dbname='.$tempDatabase, (string) $config['username'], (string) $config['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            ]);
            $tableCount = (int) $pdo->query(
                'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '.$pdo->quote($tempDatabase)
            )->fetchColumn();

            if ($tableCount === 0) {
                throw new \RuntimeException('Database sementara tidak memiliki tabel setelah restore.');
            }

            $migrationCount = (int) $pdo->query('SELECT COUNT(*) FROM migrations')->fetchColumn();

            if ($migrationCount === 0) {
                throw new \RuntimeException('Tabel migrations kosong setelah restore.');
            }

            $this->info(
                "Verifikasi restore berhasil: {$tableCount} tabel dan {$migrationCount} migrasi pulih dari ".$backupFile->getFilename().'.'
            );

            if ($this->option('keep')) {
                $this->line('Database sementara dipertahankan: '.$tempDatabase);
            }
        } catch (\Throwable $exception) {
            $this->error($exception->getMessage());

            if (! $this->option('keep')) {
                $this->dropDatabase($admin, $tempDatabase);
            }

            return self::FAILURE;
        }

        if (! $this->option('keep')) {
            $this->dropDatabase($admin, $tempDatabase);
        }

        return self::SUCCESS;
    }

    private function dropDatabase(PDO $admin, string $database): void
    {
        try {
            $admin->exec("DROP DATABASE IF EXISTS `{$database}`");
        } catch (\Throwable) {
            $this->warn('Gagal menghapus database sementara: '.$database);
        }
    }
}
