<?php

namespace App\Models;

use App\Enums\SubscriptionStatus;
use App\Enums\TenantRole;
use App\Enums\TenantStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'name',
    'slug',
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
    'secretariat_address',
    'head_name',
    'contact_phone',
    'latitude',
    'longitude',
    'logo_path',
    'status',
    'trial_ends_at',
    'privacy_legal_reviewed_at',
    'privacy_dpa_reference',
    'privacy_review_notes',
    'privacy_legal_document_path',
    'privacy_legal_document_name',
])]
class Tenant extends Model
{
    use HasFactory, HasUlids;

    protected function casts(): array
    {
        return [
            'status' => TenantStatus::class,
            'trial_ends_at' => 'datetime',
            'privacy_legal_reviewed_at' => 'datetime',
        ];
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(TenantUser::class);
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'tenant_users')
            ->withPivot(['role', 'status', 'social_access', 'joined_at'])
            ->withTimestamps();
    }

    public function households(): HasMany
    {
        return $this->hasMany(Household::class);
    }

    public function residents(): HasMany
    {
        return $this->hasMany(Resident::class);
    }

    public function letterTemplates(): HasMany
    {
        return $this->hasMany(LetterTemplate::class);
    }

    public function letterApplications(): HasMany
    {
        return $this->hasMany(LetterApplication::class);
    }

    public function citizenSubmissions(): HasMany
    {
        return $this->hasMany(CitizenSubmission::class);
    }

    public function invitations(): HasMany
    {
        return $this->hasMany(UserInvitation::class);
    }

    public function contributionTypes(): HasMany
    {
        return $this->hasMany(ContributionType::class);
    }

    public function contributionBills(): HasMany
    {
        return $this->hasMany(ContributionBill::class);
    }

    public function contributionPayments(): HasMany
    {
        return $this->hasMany(ContributionPayment::class);
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    public function licenses(): HasMany
    {
        return $this->hasMany(License::class);
    }

    public function entitlements(): HasMany
    {
        return $this->hasMany(Entitlement::class);
    }

    public function activeSubscription(): HasOne
    {
        return $this->hasOne(Subscription::class)
            ->where('status', SubscriptionStatus::Active)
            ->where('ends_at', '>=', now())
            ->latestOfMany('ends_at');
    }

    public function activeLicense(): HasOne
    {
        return $this->hasOne(License::class)
            ->where('status', 'active')
            ->where(function ($query): void {
                $query->whereNull('expires_at')->orWhere('expires_at', '>=', now());
            })
            ->latestOfMany('issued_at');
    }

    public function owner(): ?User
    {
        return $this->memberships()
            ->where('role', TenantRole::Owner)
            ->first()
            ?->user;
    }

    public function isWritable(): bool
    {
        return $this->status instanceof TenantStatus
            ? $this->status->isWritable()
            : in_array($this->status, ['trial', 'active', 'past_due'], true);
    }
}
