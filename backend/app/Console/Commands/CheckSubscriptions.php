<?php

namespace App\Console\Commands;

use App\Enums\LicenseStatus;
use App\Enums\SubscriptionStatus;
use App\Models\Tenant;
use Illuminate\Console\Command;

class CheckSubscriptions extends Command
{
    protected $signature = 'subscriptions:check';

    protected $description = 'Tandai langganan kedaluwarsa dan perbarui status tenant (past_due/suspended)';

    public function handle(): int
    {
        $pastDue = 0;
        $suspended = 0;

        Tenant::query()
            ->whereNotIn('status', ['cancelled', 'pending_payment'])
            ->chunkById(100, function ($tenants) use (&$pastDue, &$suspended): void {
                foreach ($tenants as $tenant) {
                    $subscription = $tenant->subscriptions()
                        ->latest('ends_at')
                        ->first();

                    $license = $tenant->licenses()
                        ->latest('issued_at')
                        ->first();

                    $hasActiveSubscription = $tenant->subscriptions()
                        ->where('status', SubscriptionStatus::Active)
                        ->where('starts_at', '<=', now())
                        ->where('ends_at', '>=', now())
                        ->exists();

                    $hasGraceSubscription = $tenant->subscriptions()
                        ->where('status', SubscriptionStatus::Active)
                        ->where('ends_at', '<', now())
                        ->where('grace_ends_at', '>=', now())
                        ->exists();

                    $hasActiveLicense = $tenant->licenses()
                        ->where('status', LicenseStatus::Active)
                        ->where(function ($query): void {
                            $query->whereNull('expires_at')->orWhere('expires_at', '>=', now());
                        })
                        ->exists();

                    if ($hasActiveLicense || $hasActiveSubscription) {
                        continue;
                    }

                    if ($hasGraceSubscription) {
                        $tenant->update(['status' => 'past_due']);
                        $pastDue++;

                        continue;
                    }

                    if ($subscription !== null && $subscription->status === SubscriptionStatus::Active) {
                        $subscription->update(['status' => SubscriptionStatus::Expired]);
                    }

                    if ($license !== null && $license->status === LicenseStatus::Active && $license->expires_at !== null && $license->expires_at->isPast()) {
                        $license->update(['status' => LicenseStatus::Revoked]);
                    }

                    $tenant->update(['status' => 'suspended']);
                    $suspended++;
                }
            });

        $this->info("Pemeriksaan selesai: {$pastDue} tenant past_due, {$suspended} tenant suspended.");

        return self::SUCCESS;
    }
}
