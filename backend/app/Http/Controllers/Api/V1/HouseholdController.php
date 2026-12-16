<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\HouseholdStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Household\StoreHouseholdRequest;
use App\Http\Requests\Household\UpdateHouseholdRequest;
use App\Http\Resources\HouseholdResource;
use App\Models\Household;
use App\Services\EntitlementService;
use App\Support\AuditService;
use App\Support\Masking;
use App\Support\RegionResolver;
use App\Support\SensitiveData;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class HouseholdController extends Controller
{
    public function __construct(
        private readonly EntitlementService $entitlements,
        private readonly RegionResolver $regions,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Household::query()
            ->with('headOfFamily')
            ->withCount('residents')
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $term = trim($request->string('q')->toString());
                $search = '%'.$term.'%';
                $canViewSensitive = TenantContext::can('sensitive.view');

                $builder->where(function ($query) use ($term, $search, $canViewSensitive): void {
                    $query->where('address', 'like', $search)
                        ->orWhereHas('residents', function ($residentQuery) use ($search): void {
                            $residentQuery->where('full_name', 'like', $search)
                                ->orWhere('phone', 'like', $search);
                        });

                    if ($canViewSensitive && preg_match('/^\d{16}$/', $term)) {
                        $query->orWhere('kk_hash', SensitiveData::hash($term))
                            ->orWhereHas('residents', fn ($residentQuery) => $residentQuery->where('nik_hash', SensitiveData::hash($term)));
                    }

                    if (preg_match('/^\d{4}$/', $term)) {
                        $query->orWhere('kk_last4', $term)
                            ->orWhereHas('residents', fn ($residentQuery) => $residentQuery->where('nik_last4', $term));
                    }
                });
            })
            ->latest();

        $paginator = $query->paginate($request->integer('per_page', 15))->withQueryString();

        if (TenantContext::can('sensitive.view')) {
            AuditService::log('sensitive.household_list_viewed', Household::class, null, ['count' => $paginator->count()]);
        }

        return HouseholdResource::collection($paginator)->additional([
            'stats' => [
                'total' => Household::query()->count(),
                'active' => Household::query()->where('status', HouseholdStatus::Active)->count(),
                'needs_verification' => Household::query()->where('status', HouseholdStatus::NeedsVerification)->count(),
                'residents' => TenantContext::tenant()->residents()->whereNotIn('status', ['moved', 'deceased'])->count(),
            ],
            'quotas' => $this->entitlements->quotas(TenantContext::tenant()),
        ]);
    }

    public function options(): JsonResponse
    {
        $households = Household::query()
            ->with('headOfFamily')
            ->whereNotIn('status', ['moved', 'inactive'])
            ->orderBy('address')
            ->limit(500)
            ->get();

        if (TenantContext::can('sensitive.view')) {
            AuditService::log('sensitive.household_options_viewed', Household::class, null, ['count' => $households->count()]);
        }

        return response()->json([
            'data' => $households->map(fn (Household $household): array => [
                'id' => $household->id,
                'kk_number' => TenantContext::can('sensitive.view')
                    ? $household->kk_number
                    : Masking::kkNumber($household->kk_number),
                'head_name' => $household->headOfFamily?->full_name,
                'address' => $household->address,
            ])->values(),
        ]);
    }

    public function store(StoreHouseholdRequest $request): JsonResponse
    {
        $tenant = TenantContext::tenant();

        if (! $this->entitlements->isWithinQuota($tenant, 'households')) {
            throw ValidationException::withMessages([
                'kk_number' => 'Kuota KK paket saat ini sudah penuh. Tingkatkan paket untuk menambah KK.',
            ]);
        }

        $data = $request->validated();

        if (! TenantContext::can('coordinates.manage')) {
            unset($data['latitude'], $data['longitude']);
        }

        $region = $this->regions->resolve(
            $data['province_code'],
            $data['regency_code'],
            $data['district_code'],
            $data['village_code'],
        );

        $household = Household::create([
            ...$data,
            ...$region,
            'tenant_id' => $tenant->id,
        ]);

        AuditService::forModel('household.created', $household, ['status' => $household->status?->value]);

        return response()->json([
            'household' => new HouseholdResource($household->load('headOfFamily')->loadCount('residents')),
            'message' => 'Kartu Keluarga berhasil ditambahkan.',
        ], 201);
    }

    public function show(Household $household): JsonResponse
    {
        $household->load([
            'headOfFamily',
            'residents' => fn ($query) => $query->orderByDesc('is_head_of_family')->orderBy('full_name'),
        ])->loadCount('residents', 'contributionBills');

        if (TenantContext::can('sensitive.view')) {
            AuditService::forModel('sensitive.household_viewed', $household);
        }

        return response()->json(['household' => new HouseholdResource($household)]);
    }

    public function update(UpdateHouseholdRequest $request, Household $household): JsonResponse
    {
        $data = $request->validated();

        if (! TenantContext::can('sensitive.view')) {
            unset($data['kk_number']);
        }

        if (! TenantContext::can('coordinates.manage')) {
            unset($data['latitude'], $data['longitude']);
        }

        $region = $this->regions->resolve(
            $data['province_code'],
            $data['regency_code'],
            $data['district_code'],
            $data['village_code'],
        );

        $household->update([
            ...$data,
            ...$region,
        ]);

        AuditService::forModel('household.updated', $household, ['status' => $household->status?->value]);

        return response()->json([
            'household' => new HouseholdResource($household->fresh()->load('headOfFamily')->loadCount('residents')),
            'message' => 'Data Kartu Keluarga diperbarui.',
        ]);
    }

    public function updateCoordinates(Request $request, Household $household): JsonResponse
    {
        $data = $request->validate([
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
        ]);

        $household->update($data);

        AuditService::forModel('household.coordinates_updated', $household, [
            'latitude' => (float) $household->latitude,
            'longitude' => (float) $household->longitude,
        ]);

        return response()->json([
            'household' => new HouseholdResource($household->fresh()->load('headOfFamily')->loadCount('residents')),
            'message' => 'Titik koordinat KK diperbarui.',
        ]);
    }

    public function destroy(Household $household): JsonResponse
    {
        $household->update(['status' => HouseholdStatus::Inactive]);

        AuditService::forModel('household.deactivated', $household);

        return response()->json(['message' => 'KK ditandai tidak aktif. Data tetap tersimpan untuk riwayat.']);
    }
}
