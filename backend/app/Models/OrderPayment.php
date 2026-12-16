<?php

namespace App\Models;

use App\Enums\PlatformPaymentStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'order_id',
    'provider',
    'provider_reference',
    'checkout_url',
    'proof_path',
    'gateway_payload',
    'amount',
    'refunded_amount',
    'status',
    'paid_at',
])]
class OrderPayment extends Model
{
    use HasUlids;

    protected $table = 'payments';

    protected function casts(): array
    {
        return [
            'gateway_payload' => 'array',
            'amount' => 'decimal:2',
            'refunded_amount' => 'decimal:2',
            'status' => PlatformPaymentStatus::class,
            'paid_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
