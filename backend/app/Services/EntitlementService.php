<?php

namespace App\Services;

use App\Enums\SubscriptionStatus;
use App\Models\ContributionPayment;
use App\Models\DataImport;
use App\Models\License;
use App\Models\OrderPayment;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\Tenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

class EntitlementService
{
    /**
     * @return array<string, string>
     */
    public function features(Tenant $tenant): array
    {
        $source = $this->activeSource($tenant);

        if ($source === null) {
            return [];
        }

        return $source['plan']->features->pluck('value', 'feature_key')->all();
    }

    /**
     * @return array{
     *     source: string|null,
     *     plan: Plan|null,
     *     subscription: Subscription|null,
     *     license: License|null,
     *     starts_at: Carbon|null,
     *     ends_at: Carbon|null,
     *     features: array<string, string>
     * }
     */
    public function overview(Tenant $tenant): array
    {
        $source = $this->activeSource($tenant);

        return [
            'source' => $source['type'] ?? null,
            'plan' => $source['plan'] ?? null,
            'subscription' => ($source['type'] ?? null) === 'subscription' ? $source['record'] : null,
            'license' => ($source['type'] ?? null) === 'license' ? $source['record'] : null,
            'starts_at' => $source['starts_at'] ?? null,
            'ends_at' => $source['ends_at'] ?? null,
            'features' => $source ? $source['plan']->features->pluck('value', 'feature_key')->all() : [],
        ];
    }

    /**
     * @return array{type: string, record: Subscription|License, plan: Plan, starts_at: Carbon|null, ends_at: Carbon|null}|null
     */
    public function activeSource(Tenant $tenant): ?array
    {
        $license = $tenant->licenses()
            ->where('status', 'active')
            ->where(function ($query): void {
                $query->whereNull('expires_at')->orWhere('expires_at', '>=', now());
            })
            ->with('plan.features')
            ->latest('issued_at')
            ->first();

        $subscription = $tenant->subscriptions()
            ->where('status', SubscriptionStatus::Active)
            ->where('starts_at', '<=', now())
            ->where(function ($query): void {
                $query->where('ends_at', '>=', now())
                    ->orWhere('grace_ends_at', '>=', now());
            })
            ->with(['plan.features', 'planPrice'])
            ->latest('ends_at')
            ->first();

        if ($license !== null) {
            return [
                'type' => 'license',
                'record' => $license,
                'plan' => $license->plan,
                'starts_at' => $license->issued_at,
                'ends_at' => null,
            ];
        }

        if ($subscription !== null) {
            return [
                'type' => 'subscription',
                'record' => $subscription,
                'plan' => $subscription->plan,
                'starts_at' => $subscription->starts_at,
                'ends_at' => $subscription->ends_at,
            ];
        }

        return null;
    }

    public function limit(Tenant $tenant, string $featureKey): ?int
    {
        if ($this->activeSource($tenant) === null) {
            return 0;
        }

        $value = $this->features($tenant)[$featureKey] ?? null;

        if ($value === null || ! is_numeric($value)) {
            return null;
        }

        $limit = (int) $value;

        return $limit > 0 ? $limit : null;
    }

    public function allows(Tenant $tenant, string $featureKey): bool
    {
        $value = $this->features($tenant)[$featureKey] ?? 'false';

        return filter_var($value, FILTER_VALIDATE_BOOLEAN);
    }

    public function planCode(Tenant $tenant): ?string
    {
        return $this->activeSource($tenant)['plan']->code ?? null;
    }

    public function allowsResidentPortal(Tenant $tenant): bool
    {
        return in_array($this->planCode($tenant), ['pro', 'lifetime-basic', 'lifetime-pro'], true)
            || $this->allows($tenant, 'resident_portal');
    }

    public function inPostExpiryGrace(Tenant $tenant): bool
    {
        if ($this->activeSource($tenant) !== null) {
            return false;
        }

        return in_array($tenant->status?->value, ['past_due', 'suspended', 'cancelled'], true);
    }

    public function allowsDataExport(Tenant $tenant, bool $owner): bool
    {
        return $this->allows($tenant, 'data_export') || ($owner && $this->inPostExpiryGrace($tenant));
    }

    /**
     * @return array<string, array{used: int, limit: int|null}>
     */
    public function storageLimitMb(Tenant $tenant): ?int
    {
        $value = $this->features($tenant)['storage_limit_mb'] ?? null;

        if ($value === null || ! is_numeric($value)) {
            return null;
        }

        $limit = (int) $value;

        return $limit > 0 ? $limit : null;
    }

    public function storageUsedBytes(Tenant $tenant): int
    {
        $paths = collect();

        $paths = $paths->merge(
            ContributionPayment::query()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('proof_path')
                ->pluck('proof_path')
        );

        $paths = $paths->merge(
            OrderPayment::query()
                ->whereHas('order', fn ($query) => $query->where('tenant_id', $tenant->id))
                ->whereNotNull('proof_path')
                ->pluck('proof_path')
        );

        $paths = $paths->merge(
            DataImport::query()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('file_path')
                ->pluck('file_path')
        );

        $paths->push($tenant->logo_path, $tenant->privacy_legal_document_path);

        return $paths
            ->filter()
            ->unique()
            ->sum(function (string $path): int {
                if (Storage::disk('local')->exists($path)) {
                    return Storage::disk('local')->size($path);
                }

                if (Storage::disk('public')->exists($path)) {
                    return Storage::disk('public')->size($path);
                }

                return 0;
            });
    }

    public function withinStorageLimit(Tenant $tenant, int $incomingBytes): bool
    {
        $limit = $this->storageLimitMb($tenant);

        if ($limit === null) {
            return true;
        }

        return $this->storageUsedBytes($tenant) + $incomingBytes <= $limit * 1024 * 1024;
    }

    public function quotas(Tenant $tenant): array
    {
        return [
            'households' => [
                'used' => $tenant->households()->whereNotIn('status', ['moved', 'inactive'])->count(),
                'limit' => $this->limit($tenant, 'max_households'),
            ],
            'residents' => [
                'used' => $tenant->residents()->whereNotIn('status', ['moved', 'deceased'])->count(),
                'limit' => $this->limit($tenant, 'max_residents'),
            ],
            'users' => [
                'used' => $tenant->memberships()->where('status', 'active')->count(),
                'limit' => $this->limit($tenant, 'max_users'),
            ],
            'storage' => [
                'used' => round($this->storageUsedBytes($tenant) / 1048576, 2),
                'limit' => $this->storageLimitMb($tenant),
            ],
        ];
    }

    public function isWithinQuota(Tenant $tenant, string $quotaKey): bool
    {
        if ($this->activeSource($tenant) === null) {
            return false;
        }

        $quota = $this->quotas($tenant)[$quotaKey] ?? null;

        if ($quota === null || $quota['limit'] === null) {
            return true;
        }

        return $quota['used'] < $quota['limit'];
    }

    public function quotaLabel(Tenant $tenant, string $quotaKey): ?string
    {
        $names = [
            'households' => 'KK',
            'residents' => 'warga',
            'users' => 'pengguna',
            'storage' => 'MB penyimpanan',
        ];

        $quota = $this->quotas($tenant)[$quotaKey] ?? null;

        if ($quota === null || $quota['limit'] === null) {
            return null;
        }

        return $quota['used'].' dari '.$quota['limit'].' '.($names[$quotaKey] ?? $quotaKey);
    }
}
