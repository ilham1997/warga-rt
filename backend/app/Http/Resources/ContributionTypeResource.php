<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ContributionTypeResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'default_amount' => (float) $this->default_amount,
            'billing_unit' => $this->billing_unit?->value,
            'billing_unit_label' => $this->billing_unit?->label(),
            'frequency' => $this->frequency?->value,
            'frequency_label' => $this->frequency?->label(),
            'due_day' => $this->due_day,
            'is_active' => (bool) $this->is_active,
            'bills_count' => $this->when(isset($this->bills_count), fn () => $this->bills_count),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
