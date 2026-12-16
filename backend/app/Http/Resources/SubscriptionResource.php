<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SubscriptionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'starts_at' => $this->starts_at?->toIso8601String(),
            'ends_at' => $this->ends_at?->toIso8601String(),
            'grace_ends_at' => $this->grace_ends_at?->toIso8601String(),
            'plan_price_id' => $this->plan_price_id,
            'billing_interval' => $this->whenLoaded('planPrice', fn () => $this->planPrice?->billing_interval?->value),
            'billing_interval_label' => $this->whenLoaded('planPrice', fn () => $this->planPrice?->billing_interval?->label()),
            'purchase_type' => $this->whenLoaded('planPrice', fn () => $this->planPrice?->purchase_type?->value),
            'plan' => new PlanResource($this->whenLoaded('plan')),
            'tenant' => $this->whenLoaded('tenant', fn () => [
                'id' => $this->tenant->id,
                'name' => $this->tenant->name,
                'slug' => $this->tenant->slug,
            ]),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
