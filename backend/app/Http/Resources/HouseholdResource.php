<?php

namespace App\Http\Resources;

use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class HouseholdResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $canViewSensitive = TenantContext::can('sensitive.view');

        return [
            'id' => $this->id,
            'kk_number' => $canViewSensitive ? $this->kk_number : Masking::kkNumber($this->kk_number),
            'kk_number_full' => $canViewSensitive ? $this->kk_number : null,
            'address' => $this->address,
            'latitude' => $this->latitude !== null ? (float) $this->latitude : null,
            'longitude' => $this->longitude !== null ? (float) $this->longitude : null,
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
            'kk_issued_at' => $this->kk_issued_at?->toDateString(),
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'notes' => $this->notes,
            'head_name' => $this->whenLoaded('headOfFamily', fn () => $this->headOfFamily?->full_name),
            'members_count' => $this->when(isset($this->residents_count), fn () => $this->residents_count),
            'residents' => ResidentResource::collection($this->whenLoaded('residents')),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
