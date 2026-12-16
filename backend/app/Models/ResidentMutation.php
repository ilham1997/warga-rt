<?php

namespace App\Models;

use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'resident_id',
    'type',
    'effective_date',
    'previous_household_id',
    'new_household_id',
    'reason',
    'notes',
    'recorded_by',
])]
class ResidentMutation extends Model
{
    use BelongsToTenant, HasUlids;

    public const TYPES = [
        'arrival' => 'Warga Datang / Baru',
        'departure' => 'Warga Pindah Keluar',
        'death' => 'Kematian',
        'kk_change' => 'Perubahan KK',
    ];

    protected function casts(): array
    {
        return [
            'effective_date' => 'date',
        ];
    }

    public function resident(): BelongsTo
    {
        return $this->belongsTo(Resident::class);
    }

    public function previousHousehold(): BelongsTo
    {
        return $this->belongsTo(Household::class, 'previous_household_id');
    }

    public function newHousehold(): BelongsTo
    {
        return $this->belongsTo(Household::class, 'new_household_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
