<?php

namespace App\Models;

use App\Enums\BillingFrequency;
use App\Enums\BillingUnit;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'tenant_id',
    'name',
    'description',
    'default_amount',
    'billing_unit',
    'frequency',
    'due_day',
    'is_active',
])]
class ContributionType extends Model
{
    use BelongsToTenant, HasFactory, HasUlids;

    protected function casts(): array
    {
        return [
            'default_amount' => 'decimal:2',
            'billing_unit' => BillingUnit::class,
            'frequency' => BillingFrequency::class,
            'due_day' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function bills(): HasMany
    {
        return $this->hasMany(ContributionBill::class);
    }
}
