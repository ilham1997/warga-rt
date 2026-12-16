<?php

namespace App\Http\Resources;

use App\Models\ResidentMutation;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ResidentMutationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'type_label' => ResidentMutation::TYPES[$this->type] ?? $this->type,
            'effective_date' => $this->effective_date?->toDateString(),
            'reason' => $this->reason,
            'notes' => $this->notes,
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
                'nik' => $this->resident->nik,
                'relationship' => $this->resident->relationship,
                'status' => $this->resident->status?->value,
                'status_label' => $this->resident->status?->label(),
                'household' => $this->resident->household ? [
                    'id' => $this->resident->household->id,
                    'address' => $this->resident->household->address,
                ] : null,
            ] : null),
            'previous_household' => $this->whenLoaded('previousHousehold', fn () => $this->previousHousehold ? [
                'id' => $this->previousHousehold->id,
                'address' => $this->previousHousehold->address,
                'head_name' => $this->previousHousehold->headOfFamily?->full_name,
            ] : null),
            'new_household' => $this->whenLoaded('newHousehold', fn () => $this->newHousehold ? [
                'id' => $this->newHousehold->id,
                'address' => $this->newHousehold->address,
                'head_name' => $this->newHousehold->headOfFamily?->full_name,
            ] : null),
            'recorded_by' => $this->whenLoaded('recorder', fn () => $this->recorder?->name),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
