<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Http\Controllers\Controller;
use App\Http\Requests\Platform\StorePlanRequest;
use App\Http\Requests\Platform\UpdatePlanRequest;
use App\Http\Resources\PlanResource;
use App\Models\Plan;
use App\Models\PlanFeature;
use App\Models\PlanPrice;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;

class PlatformPlanController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Plan::query()
            ->with(['prices', 'features'])
            ->withCount('subscriptions')
            ->when($request->filled('q'), fn ($builder) => $builder->where('name', 'like', '%'.$request->string('q')->toString().'%'))
            ->orderBy('name');

        return PlanResource::collection($query->paginate($request->integer('per_page', 20))->withQueryString());
    }

    public function store(StorePlanRequest $request): JsonResponse
    {
        $data = $request->validated();

        $plan = DB::transaction(function () use ($data): Plan {
            $plan = Plan::create([
                'name' => $data['name'],
                'code' => $data['code'],
                'description' => $data['description'] ?? null,
                'is_active' => (bool) ($data['is_active'] ?? true),
            ]);

            foreach ($data['prices'] as $price) {
                PlanPrice::create([
                    'plan_id' => $plan->id,
                    'purchase_type' => $price['purchase_type'],
                    'billing_interval' => $price['billing_interval'] ?? null,
                    'price' => $price['price'],
                    'currency' => $price['currency'] ?? 'IDR',
                    'duration_days' => $price['duration_days'] ?? null,
                    'is_active' => (bool) ($price['is_active'] ?? true),
                ]);
            }

            foreach ($data['features'] ?? [] as $feature) {
                PlanFeature::create([
                    'plan_id' => $plan->id,
                    'feature_key' => $feature['feature_key'],
                    'value' => $feature['value'],
                ]);
            }

            return $plan;
        });

        AuditService::log('platform.plan.created', Plan::class, $plan->id, [
            'code' => $plan->code,
        ]);

        return response()->json([
            'plan' => new PlanResource($plan->load(['prices', 'features'])->loadCount('subscriptions')),
            'message' => 'Paket berhasil dibuat.',
        ], 201);
    }

    public function update(UpdatePlanRequest $request, Plan $plan): JsonResponse
    {
        $data = $request->validated();

        DB::transaction(function () use ($plan, $data): void {
            $plan->update([
                'name' => $data['name'],
                'code' => $data['code'],
                'description' => $data['description'] ?? null,
                'is_active' => (bool) ($data['is_active'] ?? true),
            ]);

            foreach ($data['prices'] as $price) {
                $existing = $plan->prices()
                    ->where('purchase_type', $price['purchase_type'])
                    ->where('billing_interval', $price['billing_interval'] ?? null)
                    ->first();

                $payload = [
                    'purchase_type' => $price['purchase_type'],
                    'billing_interval' => $price['billing_interval'] ?? null,
                    'price' => $price['price'],
                    'currency' => $price['currency'] ?? 'IDR',
                    'duration_days' => $price['duration_days'] ?? null,
                    'is_active' => (bool) ($price['is_active'] ?? true),
                ];

                if ($existing !== null) {
                    $existing->update($payload);
                } else {
                    $plan->prices()->create($payload);
                }
            }

            $keys = collect($data['features'] ?? [])->pluck('feature_key')->all();
            $plan->features()->whereNotIn('feature_key', $keys)->delete();

            foreach ($data['features'] ?? [] as $feature) {
                $plan->features()->updateOrCreate(
                    ['feature_key' => $feature['feature_key']],
                    ['value' => $feature['value']],
                );
            }
        });

        AuditService::log('platform.plan.updated', Plan::class, $plan->id, ['code' => $plan->code]);

        return response()->json([
            'plan' => new PlanResource($plan->fresh()->load(['prices', 'features'])->loadCount('subscriptions')),
            'message' => 'Paket diperbarui.',
        ]);
    }

    public function destroy(Plan $plan): JsonResponse
    {
        $plan->update(['is_active' => false]);

        AuditService::log('platform.plan.deactivated', Plan::class, $plan->id, ['code' => $plan->code]);

        return response()->json(['message' => 'Paket dinonaktifkan. Data historis tetap tersimpan.']);
    }
}
