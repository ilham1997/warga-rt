<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\URL;

class TenantResource extends JsonResource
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
            'village_code' => $this->village_code,
            'district' => $this->district,
            'district_code' => $this->district_code,
            'city' => $this->city,
            'regency_code' => $this->regency_code,
            'province' => $this->province,
            'province_code' => $this->province_code,
            'postal_code' => $this->postal_code,
            'secretariat_address' => $this->secretariat_address,
            'head_name' => $this->head_name,
            'contact_phone' => $this->contact_phone,
            'latitude' => $this->latitude !== null ? (float) $this->latitude : null,
            'longitude' => $this->longitude !== null ? (float) $this->longitude : null,
            'logo_path' => $this->logo_path,
            'logo_url' => $this->logo_path
                ? URL::temporarySignedRoute('tenant.logo', now()->addMinutes(60), ['tenant' => $this->id])
                : null,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'trial_ends_at' => $this->trial_ends_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
