<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Household;
use App\Support\AuditService;
use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;

class MapController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $tenant = TenantContext::tenant();
        $canViewSensitive = TenantContext::can('sensitive.view');

        if ($canViewSensitive) {
            AuditService::log('sensitive.map_points_viewed', Household::class);
        }

        $households = Household::query()
            ->with('headOfFamily')
            ->whereNotNull('latitude')
            ->whereNotNull('longitude')
            ->orderBy('address')
            ->get()
            ->map(fn (Household $household): array => [
                'id' => $household->id,
                'kk_number' => $canViewSensitive ? $household->kk_number : Masking::kkNumber($household->kk_number),
                'head_name' => $household->headOfFamily?->full_name,
                'address' => $household->address,
                'latitude' => (float) $household->latitude,
                'longitude' => (float) $household->longitude,
                'status' => $household->status?->value,
            ]);

        return response()->json([
            'tenant' => [
                'id' => $tenant?->id,
                'name' => $tenant?->name,
                'latitude' => $tenant?->latitude !== null ? (float) $tenant->latitude : null,
                'longitude' => $tenant?->longitude !== null ? (float) $tenant->longitude : null,
                'address' => $tenant?->secretariat_address,
            ],
            'households' => $households,
        ]);
    }
}
