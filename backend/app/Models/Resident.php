<?php

namespace App\Models;

use App\Enums\ResidentStatus;
use App\Models\Concerns\BelongsToTenant;
use App\Support\SensitiveData;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'tenant_id',
    'household_id',
    'nik',
    'full_name',
    'gender',
    'birth_place',
    'birth_date',
    'relationship',
    'is_head_of_family',
    'marital_status',
    'religion',
    'citizenship',
    'education',
    'occupation',
    'father_name',
    'mother_name',
    'life_status',
    'domicile_status',
    'housing_status',
    'phone',
    'moved_in_at',
    'status',
    'notes',
])]
#[Hidden(['nik_hash', 'nik_last4'])]
class Resident extends Model
{
    use BelongsToTenant, HasFactory, HasUlids;

    protected function nik(): Attribute
    {
        return Attribute::make(
            get: fn (?string $value) => SensitiveData::decrypt($value),
            set: fn (?string $value) => [
                'nik' => SensitiveData::encrypt($value),
                'nik_hash' => SensitiveData::hash($value),
                'nik_last4' => SensitiveData::last4($value),
            ],
        );
    }

    protected function casts(): array
    {
        return [
            'birth_date' => 'date',
            'moved_in_at' => 'date',
            'is_head_of_family' => 'boolean',
            'status' => ResidentStatus::class,
        ];
    }

    public function household(): BelongsTo
    {
        return $this->belongsTo(Household::class);
    }

    public function statusHistories(): HasMany
    {
        return $this->hasMany(ResidentStatusHistory::class);
    }

    public function latestStatusHistory(): HasOne
    {
        return $this->hasOne(ResidentStatusHistory::class)->latestOfMany();
    }

    public function contributionBills(): HasMany
    {
        return $this->hasMany(ContributionBill::class);
    }

    public function socialAssessments(): HasMany
    {
        return $this->hasMany(SocialAssessment::class);
    }

    public function pkhRecords(): HasMany
    {
        return $this->hasMany(PkhRecord::class);
    }
}
