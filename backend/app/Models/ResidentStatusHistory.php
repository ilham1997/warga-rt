<?php

namespace App\Models;

use App\Enums\ResidentStatus;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'resident_id',
    'status',
    'effective_date',
    'reason',
    'recorded_by',
])]
class ResidentStatusHistory extends Model
{
    use BelongsToTenant, HasUlids;

    protected function casts(): array
    {
        return [
            'status' => ResidentStatus::class,
            'effective_date' => 'date',
        ];
    }

    public function resident(): BelongsTo
    {
        return $this->belongsTo(Resident::class);
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
