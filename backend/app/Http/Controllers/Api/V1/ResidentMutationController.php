<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\ResidentMutationResource;
use App\Http\Resources\ResidentResource;
use App\Models\Resident;
use App\Models\ResidentMutation;
use App\Models\ResidentStatusHistory;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ResidentMutationController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = ResidentMutation::query()
            ->with(['resident.household', 'previousHousehold.headOfFamily', 'newHousehold.headOfFamily', 'recorder'])
            ->when($request->filled('type'), fn ($builder) => $builder->where('type', $request->string('type')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->whereHas('resident', fn ($resident) => $resident->where('full_name', 'like', $search));
            })
            ->orderByDesc('effective_date')
            ->latest();

        return ResidentMutationResource::collection(
            $query->paginate($request->integer('per_page', 20))->withQueryString()
        );
    }

    public function store(Request $request, Resident $resident): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(array_keys(ResidentMutation::TYPES))],
            'effective_date' => ['required', 'date'],
            'new_household_id' => [
                'nullable',
                Rule::exists('households', 'id')->where(fn ($query) => $query->where('tenant_id', TenantContext::id())),
            ],
            'reason' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        if ($data['type'] === 'kk_change') {
            if (empty($data['new_household_id'])) {
                throw ValidationException::withMessages(['new_household_id' => 'KK tujuan wajib dipilih untuk perubahan KK.']);
            }

            if ($data['new_household_id'] === $resident->household_id) {
                throw ValidationException::withMessages(['new_household_id' => 'KK tujuan harus berbeda dari KK saat ini.']);
            }
        }

        $previousHouseholdId = $resident->household_id;
        $newHouseholdId = $data['type'] === 'kk_change'
            ? $data['new_household_id']
            : ($data['type'] === 'arrival' ? ($data['new_household_id'] ?? $resident->household_id) : $resident->household_id);

        $updates = [];
        $warnings = [];

        if ($data['type'] === 'kk_change') {
            $updates['household_id'] = $newHouseholdId;

            if ($resident->is_head_of_family) {
                $targetHasHead = Resident::query()
                    ->where('household_id', $newHouseholdId)
                    ->where('is_head_of_family', true)
                    ->whereKeyNot($resident->id)
                    ->exists();

                if ($targetHasHead) {
                    $updates['is_head_of_family'] = false;
                    $updates['relationship'] = $resident->relationship === 'kepala_keluarga' ? 'famili_lain' : $resident->relationship;
                    $warnings[] = 'Kepala keluarga tujuan sudah ada; status kepala keluarga warga ini dilepas otomatis di KK tujuan.';
                }
            }
        } elseif ($data['type'] === 'departure') {
            $updates['status'] = 'moved';
        } elseif ($data['type'] === 'death') {
            $updates['status'] = 'deceased';
            $updates['life_status'] = 'deceased';
        } elseif ($data['type'] === 'arrival') {
            $updates['status'] = 'active';
            $updates['moved_in_at'] = $data['effective_date'];
        }

        if ($updates !== []) {
            $previousStatus = $resident->status;
            $resident->update($updates);

            if ($data['type'] !== 'kk_change' && $previousStatus !== $resident->status) {
                ResidentStatusHistory::create([
                    'tenant_id' => $resident->tenant_id,
                    'resident_id' => $resident->id,
                    'status' => $resident->status,
                    'effective_date' => $data['effective_date'],
                    'reason' => $data['reason'] ?? (ResidentMutation::TYPES[$data['type']] ?? 'Mutasi warga'),
                    'recorded_by' => $request->user()->id,
                ]);
            }
        }

        $mutation = ResidentMutation::create([
            'tenant_id' => $resident->tenant_id,
            'resident_id' => $resident->id,
            'type' => $data['type'],
            'effective_date' => $data['effective_date'],
            'previous_household_id' => $previousHouseholdId,
            'new_household_id' => $newHouseholdId,
            'reason' => $data['reason'] ?? null,
            'notes' => $data['notes'] ?? null,
            'recorded_by' => $request->user()->id,
        ]);

        AuditService::forModel('resident.mutation_recorded', $mutation, [
            'type' => $mutation->type,
            'resident_id' => $resident->id,
        ]);

        return response()->json([
            'mutation' => new ResidentMutationResource($mutation->load(['resident.household', 'previousHousehold.headOfFamily', 'newHousehold.headOfFamily', 'recorder'])),
            'resident' => new ResidentResource($resident->fresh()->load(['household.headOfFamily', 'statusHistories.recorder', 'latestStatusHistory.recorder'])),
            'warnings' => $warnings,
            'message' => 'Mutasi warga berhasil dicatat.',
        ], 201);
    }
}
