<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Social\StoreSocialAssessmentRequest;
use App\Http\Requests\Social\UpdateSocialAssessmentRequest;
use App\Http\Resources\SocialAssessmentResource;
use App\Models\Resident;
use App\Models\SocialAssessment;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class SocialAssessmentController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = SocialAssessment::query()
            ->with(['household.headOfFamily', 'resident', 'recorder'])
            ->when($request->filled('verification_status'), fn ($builder) => $builder->where('verification_status', $request->string('verification_status')->toString()))
            ->when($request->filled('household_id'), fn ($builder) => $builder->where('household_id', $request->string('household_id')->toString()))
            ->when($request->filled('decile'), fn ($builder) => $builder->where('decile', $request->integer('decile')))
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
            ->latest('assessed_at');

        $paginator = $query->paginate($request->integer('per_page', 15))->withQueryString();

        AuditService::log('sensitive.social_assessment_list_viewed', SocialAssessment::class, null, [
            'count' => $paginator->count(),
        ]);

        return SocialAssessmentResource::collection($paginator)->additional([
            'summary' => [
                'total' => SocialAssessment::query()->count(),
                'verified' => SocialAssessment::query()->where('verification_status', 'verified_internal')->count(),
                'needs_update' => SocialAssessment::query()->where('verification_status', 'needs_update')->count(),
                'unverified' => SocialAssessment::query()->where('verification_status', 'unverified')->count(),
            ],
            'disclaimer' => 'Data desil adalah catatan pendataan internal RT berdasarkan sumber yang dicatat, bukan penetapan resmi dari pemerintah.',
        ]);
    }

    public function show(SocialAssessment $assessment): JsonResponse
    {
        $assessment->load(['household.headOfFamily', 'resident', 'recorder']);

        AuditService::forModel('sensitive.social_assessment_viewed', $assessment);

        return response()->json(['assessment' => new SocialAssessmentResource($assessment)]);
    }

    public function store(StoreSocialAssessmentRequest $request): JsonResponse
    {
        $data = $request->validated();
        $this->ensureResidentMatchesHousehold($data);

        $assessment = SocialAssessment::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'recorded_by' => $request->user()->id,
        ]);

        AuditService::forModel('social_assessment.created', $assessment, [
            'decile' => $assessment->decile,
            'verification_status' => $assessment->verification_status?->value,
        ]);

        return response()->json([
            'assessment' => new SocialAssessmentResource($assessment->load(['household.headOfFamily', 'resident', 'recorder'])),
            'message' => 'Catatan desil berhasil disimpan sebagai riwayat baru.',
        ], 201);
    }

    public function update(UpdateSocialAssessmentRequest $request, SocialAssessment $assessment): JsonResponse
    {
        $data = $request->validated();
        $this->ensureResidentMatchesHousehold($data);

        $revision = SocialAssessment::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'recorded_by' => $request->user()->id,
        ]);

        AuditService::forModel('social_assessment.revised', $revision, [
            'original_id' => $assessment->id,
            'decile' => $revision->decile,
            'verification_status' => $revision->verification_status?->value,
        ]);

        return response()->json([
            'assessment' => new SocialAssessmentResource($revision->load(['household.headOfFamily', 'resident', 'recorder'])),
            'message' => 'Pembaruan desil disimpan sebagai catatan riwayat baru. Catatan lama tetap tersimpan.',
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
