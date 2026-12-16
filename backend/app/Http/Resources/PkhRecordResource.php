<?php

namespace App\Http\Resources;

use App\Support\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PkhRecordResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $canViewSensitive = TenantContext::can('sensitive.view');

        return [
            'id' => $this->id,
            'participation_status' => $this->participation_status?->value,
            'participation_status_label' => $this->participation_status?->label(),
            'reference_number' => $canViewSensitive ? $this->reference_number : null,
            'has_reference_number' => $this->reference_number !== null,
            'start_date' => $this->start_date?->toDateString(),
            'end_date' => $this->end_date?->toDateString(),
            'source' => $this->source,
            'verified_at' => $this->verified_at?->toDateString(),
            'verification_status' => $this->verification_status?->value,
            'verification_status_label' => $this->verification_status?->label(),
            'notes' => $this->notes,
            'household' => $this->whenLoaded('household', fn () => $this->household ? [
                'id' => $this->household->id,
                'head_name' => $this->household->relationLoaded('headOfFamily')
                    ? $this->household->headOfFamily?->full_name
                    : null,
                'address' => $this->household->address,
            ] : null),
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
            ] : null),
            'recorded_by' => $this->whenLoaded('recorder', fn () => $this->recorder?->name),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
