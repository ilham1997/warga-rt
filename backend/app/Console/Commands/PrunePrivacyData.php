<?php

namespace App\Console\Commands;

use App\Models\AuditLog;
use App\Models\ContributionPayment;
use App\Models\LetterRequest;
use App\Models\PkhRecord;
use App\Models\Resident;
use App\Models\SocialAssessment;
use App\Support\SensitiveData;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\PersonalAccessToken;

class PrunePrivacyData extends Command
{
    protected $signature = 'privacy:prune';

    protected $description = 'Menghapus data dan berkas yang melewati masa retensi serta menganonimkan data warga';

    public function handle(): int
    {
        $days = (int) config('privacy.audit_log_retention_days', 365);
        $deletedLogs = AuditLog::query()->where('created_at', '<', now()->subDays($days))->delete();

        $deletedTokens = PersonalAccessToken::query()
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->delete();

        $residentDays = (int) config('privacy.resident_retention_days', 1825);
        $anonymizedResidents = 0;

        if ($residentDays > 0) {
            Resident::query()
                ->whereIn('status', ['moved', 'deceased'])
                ->where('updated_at', '<', now()->subDays($residentDays))
                ->chunkById(100, function ($residents) use (&$anonymizedResidents): void {
                    foreach ($residents as $resident) {
                        DB::table('residents')->where('id', $resident->id)->update([
                            'full_name' => 'Warga Anonim',
                            'nik' => Crypt::encryptString(''),
                            'nik_hash' => SensitiveData::hash('ANON-'.$resident->id),
                            'nik_last4' => '0000',
                            'phone' => null,
                            'birth_place' => null,
                            'birth_date' => null,
                            'father_name' => null,
                            'mother_name' => null,
                            'notes' => 'Data dianonimkan sesuai kebijakan retensi.',
                            'updated_at' => now(),
                        ]);
                        $anonymizedResidents++;
                    }
                });
        }

        $letterDays = (int) config('privacy.letter_retention_days', 1825);
        $deletedLetters = 0;

        if ($letterDays > 0) {
            $cutoff = now()->subDays($letterDays)->toDateString();

            LetterRequest::query()
                ->where('letter_date', '<', $cutoff)
                ->chunkById(100, function ($letters) use (&$deletedLetters): void {
                    foreach ($letters as $letter) {
                        DB::table('letter_applications')
                            ->where('letter_request_id', $letter->id)
                            ->update(['letter_request_id' => null]);
                        $letter->delete();
                        $deletedLetters++;
                    }
                });
        }

        $proofDays = (int) config('privacy.payment_proof_retention_days', 1825);
        $deletedProofs = 0;

        if ($proofDays > 0) {
            ContributionPayment::query()
                ->whereNotNull('proof_path')
                ->where('created_at', '<', now()->subDays($proofDays))
                ->chunkById(100, function ($payments) use (&$deletedProofs): void {
                    foreach ($payments as $payment) {
                        if ($payment->proof_path) {
                            Storage::disk('local')->delete($payment->proof_path);
                        }
                        DB::table('contribution_payments')
                            ->where('id', $payment->id)
                            ->update(['proof_path' => null, 'updated_at' => now()]);
                        $deletedProofs++;
                    }
                });
        }

        $socialDays = (int) config('privacy.social_retention_days', 1825);
        $deletedSocial = 0;

        if ($socialDays > 0) {
            $cutoff = now()->subDays($socialDays)->toDateString();
            $deletedSocial += SocialAssessment::query()
                ->where('assessed_at', '<', $cutoff)
                ->delete();
            $deletedSocial += PkhRecord::query()
                ->where('verified_at', '<', $cutoff)
                ->delete();
        }

        $this->info(
            "Prune selesai: {$deletedLogs} audit log, {$deletedTokens} token kedaluwarsa dihapus, "
            ."{$anonymizedResidents} data warga dianonimkan, {$deletedLetters} surat dihapus, "
            ."{$deletedProofs} bukti pembayaran dihapus, {$deletedSocial} catatan sosial dihapus."
        );

        return self::SUCCESS;
    }
}
