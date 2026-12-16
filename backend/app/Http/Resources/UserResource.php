<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'is_platform_admin' => $this->is_platform_admin,
            'platform_role' => $this->platform_role ?: ($this->is_platform_admin ? 'superadmin' : null),
            'platform_role_label' => $this->is_platform_admin
                ? (($this->platform_role ?: 'superadmin') === 'superadmin' ? 'Superadmin platform' : 'Admin platform / support')
                : null,
            'platform_active' => $this->platform_active !== false,
            'mfa_enabled' => $this->hasMfaEnabled(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
