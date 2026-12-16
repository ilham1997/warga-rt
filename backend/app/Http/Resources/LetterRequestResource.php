<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class LetterRequestResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'letter_number' => $this->letter_number,
            'letter_type' => $this->letter_type,
            'type_label' => $this->typeLabel(),
            'letter_template_id' => $this->letter_template_id,
            'template' => $this->whenLoaded('template', fn () => $this->template ? [
                'id' => $this->template->id,
                'name' => $this->template->name,
                'category' => $this->template->category,
            ] : null),
            'recipient' => $this->recipient,
            'purpose' => $this->purpose,
            'details' => $this->details,
            'letter_date' => $this->letter_date?->toDateString(),
            'status' => $this->status,
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
            ] : null),
            'household' => $this->whenLoaded('household', fn () => $this->household ? [
                'id' => $this->household->id,
                'head_name' => $this->household->relationLoaded('headOfFamily')
                    ? $this->household->headOfFamily?->full_name
                    : null,
                'address' => $this->household->address,
            ] : null),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'signed_at' => $this->signed_at?->toIso8601String(),
            'signed_by' => $this->whenLoaded('signer', fn () => $this->signer?->name),
            'verification_token' => $this->verification_token,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
