<?php

namespace App\Services;

use App\Enums\BillStatus;
use App\Enums\ContributionPaymentStatus;
use App\Models\ContributionBill;
use App\Models\ContributionPayment;
use App\Models\Household;
use App\Models\PkhRecord;
use App\Models\Resident;
use App\Models\SocialAssessment;
use App\Models\Tenant;

class DashboardService
{
    /**
     * @return array<string, mixed>
     */
    public function overview(Tenant $tenant, bool $includeSocial): array
    {
        $period = now()->format('Y-m');
        $activeResidentQuery = Resident::query()
            ->where('tenant_id', $tenant->id)
            ->whereNotIn('status', ['moved', 'deceased']);

        $activeHouseholds = Household::query()
            ->where('tenant_id', $tenant->id)
            ->whereNotIn('status', ['moved', 'inactive'])
            ->count();

        $activeResidents = (clone $activeResidentQuery)->count();

        $gender = (clone $activeResidentQuery)
            ->selectRaw('gender, COUNT(*) as total')
            ->groupBy('gender')
            ->pluck('total', 'gender');

        $ageGroups = (clone $activeResidentQuery)
            ->whereNotNull('birth_date')
            ->selectRaw('
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) < 18 THEN 1 ELSE 0 END) as children,
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) BETWEEN 18 AND 59 THEN 1 ELSE 0 END) as productive,
                SUM(CASE WHEN TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) >= 60 THEN 1 ELSE 0 END) as elderly
            ')
            ->first();

        $periodBills = ContributionBill::query()
            ->where('period', $period)
            ->where('status', '!=', BillStatus::Cancelled);

        $billed = (clone $periodBills)->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')->value('total');
        $paid = ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Valid)
            ->whereHas('bill', fn ($query) => $query->where('period', $period)->where('status', '!=', BillStatus::Cancelled))
            ->sum('amount');

        $billStatuses = ContributionBill::query()
            ->where('period', $period)
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $arrearsBills = ContributionBill::query()
            ->whereIn('status', [BillStatus::Unpaid, BillStatus::Partial]);
        $arrearsNet = (float) (clone $arrearsBills)->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')->value('total');
        $arrearsPaid = (float) ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Valid)
            ->whereHas('bill', fn ($query) => $query->whereIn('status', [BillStatus::Unpaid, BillStatus::Partial]))
            ->sum('amount');

        $recentPayments = ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Valid)
            ->with(['bill.household.headOfFamily', 'bill.contributionType', 'receiver'])
            ->latest('paid_at')
            ->limit(6)
            ->get();

        $trend = collect(range(5, 0))->map(function (int $offset) use ($tenant): array {
            $month = now()->subMonths($offset);
            $key = $month->format('Y-m');
            $billed = (float) ContributionBill::query()
                ->where('tenant_id', $tenant->id)
                ->where('period', $key)
                ->where('status', '!=', BillStatus::Cancelled)
                ->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')
                ->value('total');
            $paid = (float) ContributionPayment::query()
                ->where('tenant_id', $tenant->id)
                ->where('status', ContributionPaymentStatus::Valid)
                ->whereHas('bill', fn ($query) => $query->where('period', $key)->where('status', '!=', BillStatus::Cancelled))
                ->sum('amount');

            return [
                'period' => $key,
                'label' => $month->locale('id')->translatedFormat('M'),
                'billed' => $billed,
                'paid' => $paid,
                'outstanding' => max(0, round($billed - $paid, 2)),
            ];
        })->values();

        return [
            'generated_at' => now()->toIso8601String(),
            'period' => $period,
            'households' => [
                'active' => $activeHouseholds,
                'needs_verification' => Household::query()
                    ->where('tenant_id', $tenant->id)
                    ->where('status', 'needs_verification')
                    ->count(),
            ],
            'residents' => [
                'active' => $activeResidents,
                'male' => (int) ($gender['L'] ?? 0),
                'female' => (int) ($gender['P'] ?? 0),
                'needs_verification' => Resident::query()
                    ->where('tenant_id', $tenant->id)
                    ->where('status', 'needs_verification')
                    ->count(),
                'age_groups' => [
                    'children' => (int) ($ageGroups->children ?? 0),
                    'productive' => (int) ($ageGroups->productive ?? 0),
                    'elderly' => (int) ($ageGroups->elderly ?? 0),
                ],
            ],
            'contributions' => [
                'billed' => (float) $billed,
                'paid' => (float) $paid,
                'outstanding' => max(0, round((float) $billed - (float) $paid, 2)),
                'arrears' => max(0, round($arrearsNet - $arrearsPaid, 2)),
                'bills_count' => (int) $billStatuses->sum(),
                'paid_count' => (int) ($billStatuses[BillStatus::Paid->value] ?? 0),
                'partial_count' => (int) ($billStatuses[BillStatus::Partial->value] ?? 0),
                'unpaid_count' => (int) ($billStatuses[BillStatus::Unpaid->value] ?? 0),
            ],
            'recent_payments' => $recentPayments->map(fn (ContributionPayment $payment): array => [
                'id' => $payment->id,
                'amount' => (float) $payment->amount,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'method' => $payment->method?->value,
                'method_label' => $payment->method?->label(),
                'household' => $payment->bill?->household?->address,
                'head_name' => $payment->bill?->household?->headOfFamily?->full_name,
                'contribution_type' => $payment->bill?->contributionType?->name,
                'period' => $payment->bill?->period,
                'receiver' => $payment->receiver?->name,
            ])->values(),
            'trend' => $trend,
            'social' => $includeSocial ? $this->socialSummary($tenant) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function socialSummary(Tenant $tenant): array
    {
        $decileCounts = SocialAssessment::query()
            ->where('tenant_id', $tenant->id)
            ->selectRaw('decile, COUNT(*) as total')
            ->groupBy('decile')
            ->orderBy('decile')
            ->get()
            ->map(fn ($row): array => [
                'decile' => $row->decile,
                'total' => (int) $row->total,
            ]);

        $pkhStatuses = PkhRecord::query()
            ->where('tenant_id', $tenant->id)
            ->selectRaw('participation_status, COUNT(*) as total')
            ->groupBy('participation_status')
            ->pluck('total', 'participation_status');

        return [
            'assessed_households' => SocialAssessment::query()
                ->where('tenant_id', $tenant->id)
                ->whereNotNull('household_id')
                ->distinct('household_id')
                ->count('household_id'),
            'needs_update' => SocialAssessment::query()
                ->where('tenant_id', $tenant->id)
                ->where('verification_status', 'needs_update')
                ->count(),
            'deciles' => $decileCounts,
            'pkh_registered' => (int) ($pkhStatuses['registered'] ?? 0),
            'pkh_needs_verification' => (int) ($pkhStatuses['needs_verification'] ?? 0),
            'pkh_total' => (int) $pkhStatuses->sum(),
        ];
    }
}
