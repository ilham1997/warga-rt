<?php

namespace App\Models;

use App\Enums\ParticipationStatus;
use App\Enums\VerificationStatus;
use App\Models\Concerns\BelongsToTenant;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'tenant_id',
    'household_id',
    'resident_id',
    'participation_status',
    'reference_number',
    'start_date',
    'end_date',
    'source',
    'verified_at',
    'verification_status',
    'recorded_by',
    'notes',
])]
class PkhRecord extends Model
{
    use BelongsToTenant, HasUlids;

    protected function casts(): array
    {
        return [
            'participation_status' => ParticipationStatus::class,
            'verification_status' => VerificationStatus::class,
            'start_date' => 'date',
            'end_date' => 'date',
            'verified_at' => 'date',
        ];
    }

    public function household(): BelongsTo
    {
        return $this->belongsTo(Household::class);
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
