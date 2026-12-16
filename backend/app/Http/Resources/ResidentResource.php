<?php

namespace App\Http\Resources;

use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ResidentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $canViewSensitive = TenantContext::can('sensitive.view');

        return [
            'id' => $this->id,
            'household_id' => $this->household_id,
            'nik' => $canViewSensitive ? $this->nik : Masking::nik($this->nik),
            'nik_full' => $canViewSensitive ? $this->nik : null,
            'full_name' => $this->full_name,
            'gender' => $this->gender,
            'birth_place' => $this->birth_place,
            'birth_date' => $this->birth_date?->toDateString(),
            'relationship' => $this->relationship,
            'is_head_of_family' => (bool) $this->is_head_of_family,
            'marital_status' => $this->marital_status,
            'religion' => $this->religion,
            'citizenship' => $this->citizenship,
            'education' => $this->education,
            'occupation' => $this->occupation,
            'father_name' => $this->father_name,
            'mother_name' => $this->mother_name,
            'life_status' => $this->life_status,
            'domicile_status' => $this->domicile_status,
            'housing_status' => $this->housing_status,
            'phone' => $this->phone,
            'moved_in_at' => $this->moved_in_at?->toDateString(),
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'notes' => $this->notes,
            'household' => new HouseholdResource($this->whenLoaded('household')),
            'status_histories' => ResidentStatusHistoryResource::collection($this->whenLoaded('statusHistories')),
            'latest_status_history' => $this->whenLoaded(
                'latestStatusHistory',
                fn () => $this->latestStatusHistory ? new ResidentStatusHistoryResource($this->latestStatusHistory) : null,
            ),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
