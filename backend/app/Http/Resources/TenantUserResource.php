<?php

namespace App\Http\Resources;

use App\Enums\TenantRole;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TenantUserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user' => new UserResource($this->whenLoaded('user')),
            'resident_id' => $this->resident_id,
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
            ] : null),
            'role' => $this->role?->value,
            'role_label' => $this->role?->label(),
            'roles' => $this->roles ?: ($this->role ? [$this->role->value] : []),
            'role_labels' => collect($this->roles ?: ($this->role ? [$this->role->value] : []))
                ->map(fn ($role) => TenantRole::tryFrom($role)?->label() ?? $role)
                ->all(),
            'status' => $this->status?->value,
            'social_access' => (bool) $this->social_access,
            'joined_at' => $this->joined_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
