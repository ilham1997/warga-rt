<?php

namespace App\Models;

use App\Enums\ContributionPaymentStatus;
use App\Enums\PaymentMethod;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'bill_id',
    'received_by',
    'amount',
    'paid_at',
    'method',
    'reference',
    'proof_path',
    'status',
    'notes',
])]
class ContributionPayment extends Model
{
    use BelongsToTenant, HasUlids;

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
            'method' => PaymentMethod::class,
            'status' => ContributionPaymentStatus::class,
        ];
    }

    public function bill(): BelongsTo
    {
        return $this->belongsTo(ContributionBill::class, 'bill_id');
    }

    public function receiver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by');
    }
}
