<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Contribution\StoreContributionTypeRequest;
use App\Http\Requests\Contribution\UpdateContributionTypeRequest;
use App\Http\Resources\ContributionTypeResource;
use App\Models\ContributionType;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ContributionTypeController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $types = ContributionType::query()
            ->withCount('bills')
            ->when($request->filled('active'), fn ($builder) => $builder->where('is_active', $request->boolean('active')))
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->get();

        return response()->json(['data' => ContributionTypeResource::collection($types)]);
    }

    public function store(StoreContributionTypeRequest $request): JsonResponse
    {
        $type = ContributionType::create([
            ...$request->validated(),
            'tenant_id' => TenantContext::id(),
        ]);

        AuditService::forModel('contribution_type.created', $type, ['billing_unit' => $type->billing_unit?->value]);

        return response()->json([
            'contribution_type' => new ContributionTypeResource($type->loadCount('bills')),
            'message' => 'Jenis iuran berhasil dibuat.',
        ], 201);
    }

    public function update(UpdateContributionTypeRequest $request, ContributionType $contributionType): JsonResponse
    {
        $contributionType->update($request->validated());

        AuditService::forModel('contribution_type.updated', $contributionType);

        return response()->json([
            'contribution_type' => new ContributionTypeResource($contributionType->fresh()->loadCount('bills')),
            'message' => 'Jenis iuran diperbarui.',
        ]);
    }

    public function destroy(ContributionType $contributionType): JsonResponse
    {
        $contributionType->update(['is_active' => false]);

        AuditService::forModel('contribution_type.deactivated', $contributionType);

        return response()->json(['message' => 'Jenis iuran dinonaktifkan. Riwayat tagihan tetap tersimpan.']);
    }
}
