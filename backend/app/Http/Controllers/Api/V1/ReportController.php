<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\BillStatus;
use App\Enums\ContributionPaymentStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\HouseholdResource;
use App\Models\ContributionBill;
use App\Models\ContributionPayment;
use App\Models\ContributionType;
use App\Models\Household;
use App\Models\PkhRecord;
use App\Models\Resident;
use App\Models\SocialAssessment;
use App\Support\SensitiveData;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Carbon;

class ReportController extends Controller
{
    public function population(): JsonResponse
    {
        $activeResidents = Resident::query()
            ->whereNotIn('status', ['moved', 'deceased']);

        $ageGroups = (clone $activeResidents)
            ->whereNotNull('birth_date')
            ->selectRaw('
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) < 6 THEN 1 ELSE 0 END) as balita,
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) BETWEEN 6 AND 17 THEN 1 ELSE 0 END) as anak,
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) BETWEEN 18 AND 59 THEN 1 ELSE 0 END) as produktif,
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) >= 60 THEN 1 ELSE 0 END) as lansia
            ')
            ->first();

        return response()->json([
            'households' => [
                'total' => Household::query()->count(),
                'by_status' => Household::query()
                    ->selectRaw('status, COUNT(*) as total')
                    ->groupBy('status')
                    ->pluck('total', 'status'),
            ],
            'residents' => [
                'total' => Resident::query()->count(),
                'active' => (clone $activeResidents)->count(),
                'by_gender' => (clone $activeResidents)
                    ->selectRaw('gender, COUNT(*) as total')
                    ->groupBy('gender')
                    ->pluck('total', 'gender'),
                'by_religion' => (clone $activeResidents)
                    ->selectRaw("COALESCE(NULLIF(religion, ''), 'Tidak dicatat') as label, COUNT(*) as total")
                    ->groupBy('label')
                    ->orderByDesc('total')
                    ->pluck('total', 'label'),
                'by_education' => (clone $activeResidents)
                    ->selectRaw("COALESCE(NULLIF(education, ''), 'Tidak dicatat') as label, COUNT(*) as total")
                    ->groupBy('label')
                    ->orderByDesc('total')
                    ->pluck('total', 'label'),
                'by_relationship' => (clone $activeResidents)
                    ->selectRaw('relationship as label, COUNT(*) as total')
                    ->groupBy('relationship')
                    ->orderByDesc('total')
                    ->pluck('total', 'label'),
                'by_marital_status' => (clone $activeResidents)
                    ->selectRaw("COALESCE(NULLIF(marital_status, ''), 'Tidak dicatat') as label, COUNT(*) as total")
                    ->groupBy('label')
                    ->orderByDesc('total')
                    ->pluck('total', 'label'),
                'age_groups' => [
                    'balita' => (int) ($ageGroups->balita ?? 0),
                    'anak' => (int) ($ageGroups->anak ?? 0),
                    'produktif' => (int) ($ageGroups->produktif ?? 0),
                    'lansia' => (int) ($ageGroups->lansia ?? 0),
                ],
                'needs_verification' => Resident::query()->where('status', 'needs_verification')->count(),
            ],
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    public function households(Request $request): AnonymousResourceCollection
    {
        $query = Household::query()
            ->with([
                'headOfFamily',
                'residents' => fn ($builder) => $builder
                    ->orderByDesc('is_head_of_family')
                    ->orderBy('full_name'),
            ])
            ->withCount('residents')
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('village'), fn ($builder) => $builder->where('village', $request->string('village')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $term = trim($request->string('q')->toString());
                $search = '%'.$term.'%';

                $builder->where(function ($query) use ($term, $search): void {
                    $query->where('address', 'like', $search)
                        ->orWhereHas('headOfFamily', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search))
                        ->orWhereHas('residents', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search));

                    if (preg_match('/^\d{4}$/', $term)) {
                        $query->orWhere('kk_last4', $term);
                    }

                    if (TenantContext::can('sensitive.view') && preg_match('/^\d{16}$/', $term)) {
                        $query->orWhere('kk_hash', SensitiveData::hash($term));
                    }
                });
            })
            ->orderBy('address');

        $paginator = $query->paginate($request->integer('per_page', 20))->withQueryString();

        $residentQuery = Resident::query()->whereNotIn('status', ['moved', 'deceased']);

        return HouseholdResource::collection($paginator)->additional([
            'stats' => [
                'total_households' => Household::query()->count(),
                'total_residents' => (clone $residentQuery)->count(),
                'active_households' => Household::query()->where('status', 'active')->count(),
                'head_of_family' => (clone $residentQuery)->where('is_head_of_family', true)->count(),
            ],
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    public function finance(Request $request): JsonResponse
    {
        $data = $request->validate([
            'period_from' => ['nullable', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'period_to' => ['nullable', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
        ]);

        $from = $data['period_from'] ?? now()->startOfYear()->format('Y-m');
        $to = $data['period_to'] ?? now()->format('Y-m');

        $bills = ContributionBill::query()
            ->whereBetween('period', [$from, $to])
            ->where('status', '!=', BillStatus::Cancelled);

        $totalBilled = (float) (clone $bills)->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')->value('total');

        $totalPaid = (float) ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Valid)
            ->whereHas('bill', fn ($query) => $query->whereBetween('period', [$from, $to])->where('status', '!=', BillStatus::Cancelled))
            ->sum('amount');

        $types = ContributionType::query()->orderBy('name')->get()->map(function (ContributionType $type) use ($from, $to): array {
            $billed = (float) ContributionBill::query()
                ->where('contribution_type_id', $type->id)
                ->whereBetween('period', [$from, $to])
                ->where('status', '!=', BillStatus::Cancelled)
                ->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')
                ->value('total');

            $paid = (float) ContributionPayment::query()
                ->where('status', ContributionPaymentStatus::Valid)
                ->whereHas('bill', fn ($query) => $query->where('contribution_type_id', $type->id)
                    ->whereBetween('period', [$from, $to])
                    ->where('status', '!=', BillStatus::Cancelled))
                ->sum('amount');

            return [
                'id' => $type->id,
                'name' => $type->name,
                'billing_unit' => $type->billing_unit?->value,
                'frequency' => $type->frequency?->value,
                'billed' => $billed,
                'paid' => $paid,
                'outstanding' => max(0, round($billed - $paid, 2)),
            ];
        })->values();

        $months = collect();
        $cursor = Carbon::createFromFormat('Y-m', $from)->startOfMonth();
        $end = Carbon::createFromFormat('Y-m', $to)->startOfMonth();

        while ($cursor->lte($end) && $months->count() < 24) {
            $key = $cursor->format('Y-m');
            $billed = (float) ContributionBill::query()
                ->where('period', $key)
                ->where('status', '!=', BillStatus::Cancelled)
                ->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')
                ->value('total');
            $paid = (float) ContributionPayment::query()
                ->where('status', ContributionPaymentStatus::Valid)
                ->whereHas('bill', fn ($query) => $query->where('period', $key)->where('status', '!=', BillStatus::Cancelled))
                ->sum('amount');

            $months->push([
                'period' => $key,
                'label' => $cursor->locale('id')->translatedFormat('M Y'),
                'billed' => $billed,
                'paid' => $paid,
                'outstanding' => max(0, round($billed - $paid, 2)),
            ]);

            $cursor->addMonth();
        }

        return response()->json([
            'range' => ['from' => $from, 'to' => $to],
            'totals' => [
                'billed' => $totalBilled,
                'paid' => $totalPaid,
                'outstanding' => max(0, round($totalBilled - $totalPaid, 2)),
            ],
            'by_type' => $types,
            'monthly' => $months,
            'status_counts' => ContributionBill::query()
                ->whereBetween('period', [$from, $to])
                ->selectRaw('status, COUNT(*) as total')
                ->groupBy('status')
                ->pluck('total', 'status'),
            'payment_methods' => ContributionPayment::query()
                ->where('status', ContributionPaymentStatus::Valid)
                ->whereHas('bill', fn ($query) => $query->whereBetween('period', [$from, $to]))
                ->selectRaw('method, COUNT(*) as count, SUM(amount) as total')
                ->groupBy('method')
                ->get(),
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    public function social(): JsonResponse
    {
        $assessments = SocialAssessment::query();

        $pkh = PkhRecord::query()
            ->selectRaw('participation_status, COUNT(*) as total')
            ->groupBy('participation_status')
            ->pluck('total', 'participation_status');

        return response()->json([
            'assessments' => [
                'total' => (clone $assessments)->count(),
                'households' => (clone $assessments)->whereNotNull('household_id')->distinct('household_id')->count('household_id'),
                'by_verification' => (clone $assessments)
                    ->selectRaw('verification_status, COUNT(*) as total')
                    ->groupBy('verification_status')
                    ->pluck('total', 'verification_status'),
                'deciles' => (clone $assessments)
                    ->selectRaw('decile, COUNT(*) as total')
                    ->whereNotNull('decile')
                    ->groupBy('decile')
                    ->orderBy('decile')
                    ->get(),
                'recent' => (clone $assessments)
                    ->with(['household.headOfFamily', 'resident', 'recorder'])
                    ->latest('assessed_at')
                    ->limit(10)
                    ->get()
                    ->map(fn (SocialAssessment $assessment): array => [
                        'id' => $assessment->id,
                        'decile' => $assessment->decile,
                        'source' => $assessment->source,
                        'assessed_at' => $assessment->assessed_at?->toDateString(),
                        'verification_status' => $assessment->verification_status?->value,
                        'head_name' => $assessment->household?->headOfFamily?->full_name,
                        'resident_name' => $assessment->resident?->full_name,
                        'recorded_by' => $assessment->recorder?->name,
                    ]),
            ],
            'pkh' => [
                'total' => (int) $pkh->sum(),
                'by_status' => $pkh,
            ],
            'disclaimer' => 'Rekap ini merupakan catatan pendataan internal RT. Bukan penetapan resmi desil atau kelayakan bantuan sosial.',
            'generated_at' => now()->toIso8601String(),
        ]);
    }
}
