<?php

namespace App\Models;

use App\Enums\HouseholdStatus;
use App\Models\Concerns\BelongsToTenant;
use App\Support\SensitiveData;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'tenant_id',
    'kk_number',
    'address',
    'latitude',
    'longitude',
    'rt_number',
    'rw_number',
    'province',
    'province_code',
    'city',
    'regency_code',
    'district',
    'district_code',
    'village',
    'village_code',
    'postal_code',
    'kk_issued_at',
    'status',
    'notes',
])]
#[Hidden(['kk_hash', 'kk_last4'])]
class Household extends Model
{
    use BelongsToTenant, HasFactory, HasUlids;

    protected function kkNumber(): Attribute
    {
        return Attribute::make(
            get: fn (?string $value) => SensitiveData::decrypt($value),
            set: fn (?string $value) => [
                'kk_number' => SensitiveData::encrypt($value),
                'kk_hash' => SensitiveData::hash($value),
                'kk_last4' => SensitiveData::last4($value),
            ],
        );
    }

    protected function casts(): array
    {
        return [
            'kk_issued_at' => 'date',
            'status' => HouseholdStatus::class,
        ];
    }

    public function residents(): HasMany
    {
        return $this->hasMany(Resident::class);
    }

    public function headOfFamily(): HasOne
    {
        return $this->hasOne(Resident::class)->where('is_head_of_family', true);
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
