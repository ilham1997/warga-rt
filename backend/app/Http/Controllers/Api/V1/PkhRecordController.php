<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Social\StorePkhRecordRequest;
use App\Http\Requests\Social\UpdatePkhRecordRequest;
use App\Http\Resources\PkhRecordResource;
use App\Models\PkhRecord;
use App\Models\Resident;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class PkhRecordController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = PkhRecord::query()
            ->with(['household.headOfFamily', 'resident', 'recorder'])
            ->when($request->filled('participation_status'), fn ($builder) => $builder->where('participation_status', $request->string('participation_status')->toString()))
            ->when($request->filled('verification_status'), fn ($builder) => $builder->where('verification_status', $request->string('verification_status')->toString()))
            ->when($request->filled('household_id'), fn ($builder) => $builder->where('household_id', $request->string('household_id')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(function ($query) use ($search): void {
                    $query->where('source', 'like', $search)
                        ->orWhereHas('resident', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search))
                        ->orWhereHas('household', function ($householdQuery) use ($search): void {
                            $householdQuery->where('address', 'like', $search)
                                ->orWhereHas('residents', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search));
                        });
                });
            })
            ->latest('verified_at');

        $paginator = $query->paginate($request->integer('per_page', 15))->withQueryString();

        AuditService::log('sensitive.pkh_record_list_viewed', PkhRecord::class, null, [
            'count' => $paginator->count(),
        ]);

        $statuses = PkhRecord::query()
            ->selectRaw('participation_status, COUNT(*) as total')
            ->groupBy('participation_status')
            ->pluck('total', 'participation_status');

        return PkhRecordResource::collection($paginator)->additional([
            'summary' => [
                'total' => (int) $statuses->sum(),
                'registered' => (int) ($statuses['registered'] ?? 0),
                'previously_registered' => (int) ($statuses['previously_registered'] ?? 0),
                'needs_verification' => (int) ($statuses['needs_verification'] ?? 0),
            ],
            'disclaimer' => 'Aplikasi hanya mencatat informasi kepesertaan PKH yang diketahui atau diverifikasi melalui sumber berwenang, bukan penentu kelayakan bantuan.',
        ]);
    }

    public function show(PkhRecord $record): JsonResponse
    {
        $record->load(['household.headOfFamily', 'resident', 'recorder']);

        AuditService::forModel('sensitive.pkh_record_viewed', $record);

        return response()->json(['record' => new PkhRecordResource($record)]);
    }

    public function store(StorePkhRecordRequest $request): JsonResponse
    {
        $data = $request->validated();
        $this->ensureResidentMatchesHousehold($data);

        if (! TenantContext::can('sensitive.view')) {
            $data['reference_number'] = null;
        }

        $record = PkhRecord::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'recorded_by' => $request->user()->id,
        ]);

        AuditService::forModel('pkh_record.created', $record, [
            'participation_status' => $record->participation_status?->value,
            'verification_status' => $record->verification_status?->value,
        ]);

        return response()->json([
            'record' => new PkhRecordResource($record->load(['household.headOfFamily', 'resident', 'recorder'])),
            'message' => 'Catatan PKH berhasil disimpan.',
        ], 201);
    }

    public function update(UpdatePkhRecordRequest $request, PkhRecord $record): JsonResponse
    {
        $data = $request->validated();
        $this->ensureResidentMatchesHousehold($data);

        if (! TenantContext::can('sensitive.view')) {
            $data['reference_number'] = $record->reference_number;
        }

        $revision = PkhRecord::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'recorded_by' => $request->user()->id,
        ]);

        AuditService::forModel('pkh_record.revised', $revision, [
            'original_id' => $record->id,
            'participation_status' => $revision->participation_status?->value,
            'verification_status' => $revision->verification_status?->value,
        ]);

        return response()->json([
            'record' => new PkhRecordResource($revision->load(['household.headOfFamily', 'resident', 'recorder'])),
            'message' => 'Pembaruan PKH disimpan sebagai catatan riwayat baru. Catatan lama tetap tersimpan.',
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function ensureResidentMatchesHousehold(array $data): void
    {
        if (empty($data['resident_id'])) {
            return;
        }

        $matches = Resident::query()
            ->whereKey($data['resident_id'])
            ->where('household_id', $data['household_id'])
            ->exists();

        if (! $matches) {
            throw ValidationException::withMessages([
                'resident_id' => 'Warga yang dipilih bukan anggota KK tersebut.',
            ]);
        }
    }
}
