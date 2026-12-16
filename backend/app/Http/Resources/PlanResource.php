<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PlanResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'code' => $this->code,
            'description' => $this->description,
            'is_active' => (bool) $this->is_active,
            'prices' => PlanPriceResource::collection($this->whenLoaded('prices')),
            'features' => $this->whenLoaded('features', fn () => $this->features->pluck('value', 'feature_key')),
            'features_list' => $this->whenLoaded('features', fn () => PlanFeatureResource::collection($this->features)),
            'subscriptions_count' => $this->when(isset($this->subscriptions_count), fn () => $this->subscriptions_count),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
