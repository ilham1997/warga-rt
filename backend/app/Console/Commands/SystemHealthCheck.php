<?php

namespace App\Console\Commands;

use App\Services\SystemHealthService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SystemHealthCheck extends Command
{
    protected $signature = 'system:check';

    protected $description = 'Memeriksa kesehatan database, antrean, penyimpanan, dan backup';

    public function handle(SystemHealthService $health): int
    {
        $result = $health->check();
        $health->logIfDegraded($result);

        if ($result['status'] !== 'ok') {
            $this->sendAlerts($result);
        }

        $this->info('Status sistem: '.$result['status']);
        $this->line('Database: '.$result['database']);
        $this->line('Queue backlog: '.($result['queue_backlog'] ?? 'n/a'));
        $this->line('Backup terakhir: '.($result['latest_backup'] ?? 'tidak ada').' ('.($result['backup_age_hours'] ?? 'n/a').' jam)');
        $this->line('Ruang disk: '.($result['disk_free_mb'] ?? 'n/a').' MB');

        return $result['status'] === 'ok' ? self::SUCCESS : self::FAILURE;
    }

    /**
     * @param  array<string, mixed>  $result
     */
    private function sendAlerts(array $result): void
    {
        $email = config('monitoring.alert_email');

        if (! empty($email)) {
            try {
                Mail::raw(
                    'WargaRT health check degraded: '.json_encode($result, JSON_UNESCAPED_UNICODE),
                    function ($message) use ($email): void {
                        $message->to($email)->subject('Alert WargaRT: status sistem degraded');
                    },
                );
            } catch (\Throwable $exception) {
                Log::warning('Gagal mengirim alert email: '.$exception->getMessage());
            }
        }

        $webhook = config('monitoring.alert_webhook_url');

        if (! empty($webhook)) {
            try {
                Http::timeout(5)->post($webhook, [
                    'text' => 'WargaRT health check degraded: status='.($result['status'] ?? 'unknown'),
                    'health' => $result,
                ]);
            } catch (\Throwable $exception) {
                Log::warning('Gagal mengirim alert webhook: '.$exception->getMessage());
            }
        }
    }
}
