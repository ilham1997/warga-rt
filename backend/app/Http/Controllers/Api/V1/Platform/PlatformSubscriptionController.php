<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Enums\LicenseStatus;
use App\Enums\SubscriptionStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\LicenseResource;
use App\Http\Resources\SubscriptionResource;
use App\Models\License;
use App\Models\Subscription;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PlatformSubscriptionController extends Controller
{
    public function subscriptions(Request $request): AnonymousResourceCollection
    {
        $query = Subscription::query()
            ->with(['tenant', 'plan'])
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $builder->whereHas('tenant', fn ($tenantQuery) => $tenantQuery->where('name', 'like', '%'.$request->string('q')->toString().'%'));
            })
            ->latest('starts_at');

        return SubscriptionResource::collection(
            $query->paginate($request->integer('per_page', 20))->withQueryString()
        );
    }

    public function licenses(Request $request): AnonymousResourceCollection
    {
        $query = License::query()
            ->with(['tenant', 'plan'])
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $builder->whereHas('tenant', fn ($tenantQuery) => $tenantQuery->where('name', 'like', '%'.$request->string('q')->toString().'%'));
            })
            ->latest('issued_at');

        return LicenseResource::collection(
            $query->paginate($request->integer('per_page', 20))->withQueryString()
        );
    }

    public function cancelSubscription(Subscription $subscription): JsonResponse
    {
        $subscription->update(['status' => SubscriptionStatus::Cancelled]);

        AuditService::log(
            'platform.subscription.cancelled',
            Subscription::class,
            $subscription->id,
            ['tenant_id' => $subscription->tenant_id],
            $subscription->tenant_id,
        );

        return response()->json(['message' => 'Langganan dibatalkan.']);
    }

    public function revokeLicense(License $license): JsonResponse
    {
        $license->update(['status' => LicenseStatus::Revoked]);

        AuditService::log(
            'platform.license.revoked',
            License::class,
            $license->id,
            ['tenant_id' => $license->tenant_id],
            $license->tenant_id,
        );

        return response()->json(['message' => 'Lisensi dicabut.']);
    }
}
