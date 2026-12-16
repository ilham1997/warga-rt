<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Enums\SubscriptionStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\AuditLogResource;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PlatformTenantResource;
use App\Models\AuditLog;
use App\Models\License;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\Subscription;
use App\Models\Tenant;
use Illuminate\Http\JsonResponse;

class PlatformDashboardController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $tenantStatuses = Tenant::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $revenue = (float) OrderPayment::query()
            ->where('status', 'paid')
            ->sum('amount');

        $activeSubscriptions = Subscription::query()
            ->where('status', SubscriptionStatus::Active)
            ->where('ends_at', '>=', now())
            ->count();

        $activeLicenses = License::query()
            ->where('status', 'active')
            ->where(function ($query): void {
                $query->whereNull('expires_at')->orWhere('expires_at', '>=', now());
            })
            ->count();

        $recentOrders = Order::query()
            ->with('tenant')
            ->latest('ordered_at')
            ->limit(5)
            ->get();

        $recentTenants = Tenant::query()
            ->with('memberships.user')
            ->withCount(['households', 'residents', 'memberships'])
            ->latest()
            ->limit(5)
            ->get();

        $recentAudit = AuditLog::query()
            ->with(['user', 'tenant'])
            ->latest('created_at')
            ->limit(8)
            ->get();

        return response()->json([
            'tenants' => [
                'total' => (int) $tenantStatuses->sum(),
                'by_status' => $tenantStatuses,
            ],
            'subscriptions' => [
                'active' => $activeSubscriptions,
                'licenses' => $activeLicenses,
            ],
            'orders' => [
                'pending' => Order::query()->where('status', 'pending')->count(),
                'paid' => Order::query()->where('status', 'paid')->count(),
                'revenue' => $revenue,
            ],
            'recent_orders' => OrderResource::collection($recentOrders),
            'recent_tenants' => PlatformTenantResource::collection($recentTenants),
            'recent_activity' => AuditLogResource::collection($recentAudit),
            'generated_at' => now()->toIso8601String(),
        ]);
    }
}
