<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Http\Controllers\Controller;
use App\Http\Requests\Platform\UpdateTenantStatusRequest;
use App\Http\Resources\LicenseResource;
use App\Http\Resources\PlanResource;
use App\Http\Resources\PlatformTenantResource;
use App\Http\Resources\SubscriptionResource;
use App\Models\AuditLog;
use App\Models\CitizenSubmission;
use App\Models\LetterRequest;
use App\Models\License;
use App\Models\Order;
use App\Models\Resident;
use App\Models\Tenant;
use App\Services\EntitlementService;
use App\Support\AuditService;
use App\Support\Masking;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PlatformTenantController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Tenant::query()
            ->with('memberships.user')
            ->withCount(['households', 'residents', 'memberships'])
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(function ($query) use ($search): void {
                    $query->where('name', 'like', $search)
                        ->orWhere('slug', 'like', $search)
                        ->orWhere('village', 'like', $search)
                        ->orWhere('city', 'like', $search);
                });
            })
            ->latest();

        return PlatformTenantResource::collection(
            $query->paginate($request->integer('per_page', 15))->withQueryString()
        );
    }

    public function show(Tenant $tenant, EntitlementService $entitlements): JsonResponse
    {
        $tenant->load('memberships.user')->loadCount(['households', 'residents', 'memberships']);
        $overview = $entitlements->overview($tenant);

        return response()->json([
            'tenant' => new PlatformTenantResource($tenant),
            'entitlement' => [
                'source' => $overview['source'],
                'plan' => $overview['plan'] ? new PlanResource($overview['plan']) : null,
                'subscription' => $overview['subscription'] ? new SubscriptionResource($overview['subscription']) : null,
                'license' => $overview['license'] ? new LicenseResource($overview['license']) : null,
                'features' => $overview['features'],
            ],
            'quotas' => $entitlements->quotas($tenant),
            'orders' => $tenant->orders()->latest('ordered_at')->limit(10)->get()->map(fn ($order): array => [
                'id' => $order->id,
                'order_number' => $order->order_number,
                'total' => (float) $order->total,
                'status' => $order->status?->value,
                'status_label' => $order->status?->label(),
                'ordered_at' => $order->ordered_at?->toIso8601String(),
            ]),
        ]);
    }

    public function diagnostics(Tenant $tenant, EntitlementService $entitlements): JsonResponse
    {
        $tenant->load('memberships.user')->loadCount(['households', 'residents', 'memberships']);
        $overview = $entitlements->overview($tenant);

        AuditService::log('platform.support_tenant_diagnostics_viewed', Tenant::class, $tenant->id, [
            'role' => request()->user()?->platform_role ?: 'superadmin',
        ], $tenant->id);

        $recentAudit = AuditLog::query()
            ->where('tenant_id', $tenant->id)
            ->with('user')
            ->latest('created_at')
            ->limit(20)
            ->get();

        return response()->json([
            'tenant' => new PlatformTenantResource($tenant),
            'entitlement' => [
                'source' => $overview['source'],
                'plan' => $overview['plan'] ? new PlanResource($overview['plan']) : null,
                'ends_at' => $overview['ends_at']?->toIso8601String(),
                'features' => $overview['features'],
            ],
            'quotas' => $entitlements->quotas($tenant),
            'staff' => $tenant->memberships
                ->filter(fn ($membership) => $membership->role?->value !== 'resident')
                ->map(fn ($membership): array => [
                    'name' => $membership->user?->name,
                    'email' => $membership->user?->email,
                    'role' => $membership->role?->value,
                    'status' => $membership->status?->value,
                ])->values(),
            'usage' => [
                'active_residents' => Resident::query()
                    ->where('tenant_id', $tenant->id)
                    ->whereNotIn('status', ['moved', 'deceased'])
                    ->count(),
                'orders_pending' => Order::query()->where('tenant_id', $tenant->id)->where('status', 'pending')->count(),
                'orders_paid' => Order::query()->where('tenant_id', $tenant->id)->where('status', 'paid')->count(),
                'active_licenses' => License::query()
                    ->where('tenant_id', $tenant->id)
                    ->where('status', 'active')
                    ->count(),
            ],
            'recent_audit' => $recentAudit->map(fn (AuditLog $log): array => [
                'action' => $log->action,
                'user' => $log->user?->name,
                'created_at' => $log->created_at?->toIso8601String(),
                'metadata' => $log->metadata,
            ]),
            'privacy_note' => 'Mode diagnostik support tidak menampilkan NIK, nomor KK, alamat, atau catatan sosial warga.',
        ]);
    }

    public function supportWorkspace(Tenant $tenant, EntitlementService $entitlements): JsonResponse
    {
        $tenant->loadCount(['households', 'residents', 'memberships']);
        $overview = $entitlements->overview($tenant);

        AuditService::log('platform.support_tenant_workspace_viewed', Tenant::class, $tenant->id, [
            'role' => request()->user()?->platform_role ?: 'superadmin',
        ], $tenant->id);

        $residents = Resident::query()
            ->where('tenant_id', $tenant->id)
            ->with('household:id,address,village,district,city')
            ->orderBy('full_name')
            ->limit(100)
            ->get()
            ->map(fn (Resident $resident): array => [
                'id' => $resident->id,
                'full_name' => $resident->full_name,
                'nik_masked' => Masking::nik($resident->nik),
                'relationship' => $resident->relationship,
                'status' => $resident->status?->value,
                'household' => $resident->household ? [
                    'kk_masked' => Masking::kkNumber($resident->household->kk_number ?? null),
                    'region' => trim($resident->household->village.', '.$resident->household->district.', '.$resident->household->city, ', '),
                ] : null,
            ])->values();

        return response()->json([
            'tenant' => [
                'id' => $tenant->id,
                'name' => $tenant->name,
                'status' => $tenant->status?->value,
                'village' => $tenant->village,
                'district' => $tenant->district,
                'city' => $tenant->city,
            ],
            'entitlement' => [
                'source' => $overview['source'],
                'plan' => $overview['plan']?->name,
                'ends_at' => $overview['ends_at']?->toIso8601String(),
            ],
            'quotas' => $entitlements->quotas($tenant),
            'residents' => $residents,
            'residents_total' => $tenant->residents_count,
            'letters_count' => LetterRequest::query()->where('tenant_id', $tenant->id)->count(),
            'open_submissions' => CitizenSubmission::query()
                ->where('tenant_id', $tenant->id)
                ->whereIn('status', ['new', 'in_progress'])
                ->count(),
            'privacy_note' => 'Akses support read-only: NIK/KK tersamar, tanpa telepon, tanggal lahir, alamat lengkap, atau catatan sosial.',
        ]);
    }

    public function updateStatus(UpdateTenantStatusRequest $request, Tenant $tenant): JsonResponse
    {
        $data = $request->validated();

        $tenant->update(array_filter([
            'status' => $data['status'],
            'trial_ends_at' => $data['trial_ends_at'] ?? null,
        ], fn ($value) => $value !== null));

        AuditService::log(
            'platform.tenant.status_updated',
            Tenant::class,
            $tenant->id,
            ['status' => $data['status'], 'reason' => $data['reason'] ?? null],
            $tenant->id,
        );

        return response()->json([
            'tenant' => new PlatformTenantResource($tenant->fresh()->load('memberships.user')->loadCount(['households', 'residents', 'memberships'])),
            'message' => 'Status tenant diperbarui.',
        ]);
    }
}
