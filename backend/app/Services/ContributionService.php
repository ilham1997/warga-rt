<?php

namespace App\Services;

use App\Enums\BillingUnit;
use App\Enums\BillStatus;
use App\Enums\ContributionPaymentStatus;
use App\Enums\ResidentStatus;
use App\Models\ContributionBill;
use App\Models\ContributionPayment;
use App\Models\ContributionType;
use App\Models\Household;
use App\Models\Resident;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ContributionService
{
    /**
     * @param  array<int, string>|null  $householdIds
     * @return array{created: int, skipped: int, bills: Collection<int, ContributionBill>}
     */
    public function generateBills(
        Tenant $tenant,
        ContributionType $type,
        string $period,
        ?string $dueDate = null,
        ?array $householdIds = null,
    ): array {
        [$periodStart] = $this->periodDates($period);

        $dueDate ??= $this->defaultDueDate($type, $periodStart);

        $created = collect();
        $skipped = 0;

        DB::transaction(function () use ($tenant, $type, $period, $dueDate, $householdIds, &$created, &$skipped): void {
            $targets = $this->billingTargets($tenant, $type, $householdIds);

            foreach ($targets as $target) {
                $targetHouseholdId = $target['household']->id;
                $targetResidentId = $target['resident']?->id;

                $exists = ContributionBill::query()
                    ->where('contribution_type_id', $type->id)
                    ->where('period', $period)
                    ->where('household_id', $targetHouseholdId)
                    ->when(
                        $targetResidentId === null,
                        fn ($query) => $query->whereNull('resident_id'),
                        fn ($query) => $query->where('resident_id', $targetResidentId),
                    )
                    ->where('status', '!=', BillStatus::Cancelled)
                    ->exists();

                if ($exists) {
                    $skipped++;

                    continue;
                }

                $created->push(ContributionBill::create([
                    'tenant_id' => $tenant->id,
                    'contribution_type_id' => $type->id,
                    'household_id' => $targetHouseholdId,
                    'resident_id' => $targetResidentId,
                    'period' => $period,
                    'amount' => $type->default_amount,
                    'adjustment' => 0,
                    'status' => BillStatus::Unpaid,
                    'due_date' => $dueDate,
                ]));
            }
        });

        return [
            'created' => $created->count(),
            'skipped' => $skipped,
            'bills' => $created,
        ];
    }

    /**
     * @param  array{amount: numeric-string|float|int, paid_at?: string, method?: string, reference?: string|null, proof_path?: string|null, notes?: string|null}  $data
     */
    public function recordPayment(ContributionBill $bill, array $data, User $receiver): ContributionPayment
    {
        if ($bill->status === BillStatus::Cancelled) {
            throw ValidationException::withMessages([
                'bill' => 'Tagihan yang dibatalkan tidak dapat menerima pembayaran.',
            ]);
        }

        $amount = round((float) $data['amount'], 2);
        $remaining = $bill->remainingAmount();

        if ($amount <= 0) {
            throw ValidationException::withMessages([
                'amount' => 'Nominal pembayaran harus lebih dari nol.',
            ]);
        }

        if ($amount > $remaining) {
            throw ValidationException::withMessages([
                'amount' => 'Nominal pembayaran melebihi sisa tagihan (Rp '.number_format($remaining, 0, ',', '.').').',
            ]);
        }

        return DB::transaction(function () use ($bill, $data, $receiver, $amount): ContributionPayment {
            $payment = ContributionPayment::create([
                'tenant_id' => $bill->tenant_id,
                'bill_id' => $bill->id,
                'received_by' => $receiver->id,
                'amount' => $amount,
                'paid_at' => isset($data['paid_at']) ? Carbon::parse($data['paid_at']) : now(),
                'method' => $data['method'] ?? 'cash',
                'reference' => $data['reference'] ?? null,
                'proof_path' => $data['proof_path'] ?? null,
                'status' => ContributionPaymentStatus::Valid,
                'notes' => $data['notes'] ?? null,
            ]);

            $bill->refresh()->recalculateStatus();

            return $payment;
        });
    }

    public function cancelPayment(ContributionPayment $payment): void
    {
        if ($payment->status === ContributionPaymentStatus::Cancelled) {
            return;
        }

        DB::transaction(function () use ($payment): void {
            $payment->update(['status' => ContributionPaymentStatus::Cancelled]);
            $payment->bill->refresh()->recalculateStatus();
        });
    }

    public function cancelBill(ContributionBill $bill): void
    {
        if ($bill->status === BillStatus::Cancelled) {
            return;
        }

        if ($bill->payments()->where('status', ContributionPaymentStatus::Valid)->exists()) {
            throw ValidationException::withMessages([
                'bill' => 'Batalkan pembayaran yang sah terlebih dahulu sebelum membatalkan tagihan.',
            ]);
        }

        $bill->update(['status' => BillStatus::Cancelled]);
    }

    /**
     * @param  array<int, string>|null  $householdIds
     * @return array<int, array{household: Household, resident: Resident|null}>
     */
    private function billingTargets(Tenant $tenant, ContributionType $type, ?array $householdIds): array
    {
        if ($type->billing_unit === BillingUnit::Resident) {
            $residents = Resident::query()
                ->where('tenant_id', $tenant->id)
                ->where('status', ResidentStatus::Active)
                ->whereHas('household', function ($query): void {
                    $query->whereNotIn('status', ['moved', 'inactive']);
                })
                ->when($householdIds, fn ($query) => $query->whereIn('household_id', $householdIds))
                ->with('household')
                ->get();

            return $residents
                ->map(fn (Resident $resident): array => [
                    'household' => $resident->household,
                    'resident' => $resident,
                ])
                ->values()
                ->all();
        }

        return Household::query()
            ->where('tenant_id', $tenant->id)
            ->whereNotIn('status', ['moved', 'inactive'])
            ->when($householdIds, fn ($query) => $query->whereIn('id', $householdIds))
            ->get()
            ->map(fn (Household $household): array => [
                'household' => $household,
                'resident' => null,
            ])
            ->values()
            ->all();
    }

    /**
     * @return array{0: Carbon, 1: Carbon}
     */
    private function periodDates(string $period): array
    {
        $start = Carbon::createFromFormat('Y-m', $period)->startOfMonth();

        return [$start, $start->copy()->endOfMonth()];
    }

    private function defaultDueDate(ContributionType $type, Carbon $periodStart): string
    {
        $day = $type->due_day ?? 10;
        $day = min(max(1, $day), $periodStart->daysInMonth);

        return $periodStart->copy()->day($day)->toDateString();
    }
}
