<?php

namespace App\Models;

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
    'decile',
    'source',
    'assessed_at',
    'verification_status',
    'recorded_by',
    'notes',
])]
class SocialAssessment extends Model
{
    use BelongsToTenant, HasUlids;

    protected function casts(): array
    {
        return [
            'decile' => 'integer',
            'assessed_at' => 'date',
            'verification_status' => VerificationStatus::class,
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
