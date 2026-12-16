<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PlatformTenantResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'rt_number' => $this->rt_number,
            'rw_number' => $this->rw_number,
            'village' => $this->village,
            'district' => $this->district,
            'city' => $this->city,
            'province' => $this->province,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'trial_ends_at' => $this->trial_ends_at?->toIso8601String(),
            'households_count' => $this->when(isset($this->households_count), fn () => $this->households_count),
            'residents_count' => $this->when(isset($this->residents_count), fn () => $this->residents_count),
            'users_count' => $this->when(isset($this->memberships_count), fn () => $this->memberships_count),
            'owner' => $this->whenLoaded('memberships', function () {
                $owner = $this->memberships->first(fn ($membership) => $membership->role?->value === 'owner');

                return $owner?->user ? [
                    'id' => $owner->user->id,
                    'name' => $owner->user->name,
                    'email' => $owner->user->email,
                ] : null;
            }),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
