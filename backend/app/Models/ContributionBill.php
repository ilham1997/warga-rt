<?php

namespace App\Models;

use App\Enums\BillStatus;
use App\Enums\ContributionPaymentStatus;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'tenant_id',
    'contribution_type_id',
    'household_id',
    'resident_id',
    'period',
    'amount',
    'adjustment',
    'status',
    'due_date',
    'notes',
])]
class ContributionBill extends Model
{
    use BelongsToTenant, HasFactory, HasUlids;

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'adjustment' => 'decimal:2',
            'due_date' => 'date',
            'status' => BillStatus::class,
        ];
    }

    public function contributionType(): BelongsTo
    {
        return $this->belongsTo(ContributionType::class);
    }

    public function household(): BelongsTo
    {
        return $this->belongsTo(Household::class);
    }

    public function resident(): BelongsTo
    {
        return $this->belongsTo(Resident::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(ContributionPayment::class, 'bill_id');
    }

    public function netAmount(): float
    {
        return round((float) $this->amount + (float) $this->adjustment, 2);
    }

    public function paidTotal(): float
    {
        return round((float) $this->payments()
            ->where('status', ContributionPaymentStatus::Valid)
            ->sum('amount'), 2);
    }

    public function remainingAmount(): float
    {
        if ($this->status === BillStatus::Cancelled) {
            return 0.0;
        }

        return max(0, round($this->netAmount() - $this->paidTotal(), 2));
    }

    public function recalculateStatus(): void
    {
        if ($this->status === BillStatus::Cancelled) {
            return;
        }

        $paid = $this->paidTotal();
        $net = $this->netAmount();

        $this->status = match (true) {
            $net > 0 && $paid >= $net => BillStatus::Paid,
            $paid > 0 => BillStatus::Partial,
            default => BillStatus::Unpaid,
        };

        $this->save();
    }
}
