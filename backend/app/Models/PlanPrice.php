<?php

namespace App\Models;

use App\Enums\BillingInterval;
use App\Enums\PurchaseType;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'plan_id',
    'purchase_type',
    'billing_interval',
    'price',
    'currency',
    'duration_days',
    'is_active',
])]
class PlanPrice extends Model
{
    use HasUlids;

    protected function casts(): array
    {
        return [
            'purchase_type' => PurchaseType::class,
            'billing_interval' => BillingInterval::class,
            'price' => 'decimal:2',
            'duration_days' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }
}
