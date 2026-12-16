<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PlanPriceResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'purchase_type' => $this->purchase_type?->value,
            'purchase_type_label' => $this->purchase_type?->label(),
            'billing_interval' => $this->billing_interval?->value,
            'billing_interval_label' => $this->billing_interval?->label(),
            'price' => (float) $this->price,
            'currency' => $this->currency,
            'duration_days' => $this->duration_days,
            'is_active' => (bool) $this->is_active,
        ];
    }
}
