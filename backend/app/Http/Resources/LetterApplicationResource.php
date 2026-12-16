<?php

namespace App\Http\Resources;

use App\Models\LetterApplication;
use App\Models\LetterRequest;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class LetterApplicationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'letter_type' => $this->letter_type,
            'type_label' => LetterRequest::TYPES[$this->letter_type] ?? $this->letter_type,
            'recipient' => $this->recipient,
            'purpose' => $this->purpose,
            'status' => $this->status,
            'status_label' => LetterApplication::STATUSES[$this->status] ?? $this->status,
            'admin_notes' => $this->admin_notes,
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
            ] : null),
            'household' => $this->whenLoaded('household', fn () => $this->household ? [
                'id' => $this->household->id,
                'head_name' => $this->household->relationLoaded('headOfFamily') ? $this->household->headOfFamily?->full_name : null,
                'address' => $this->household->address,
            ] : null),
            'template' => $this->whenLoaded('template', fn () => $this->template ? [
                'id' => $this->template->id,
                'name' => $this->template->name,
                'category' => $this->template->category,
            ] : null),
            'approver' => $this->whenLoaded('approver', fn () => $this->approver?->name),
            'approved_at' => $this->approved_at?->toIso8601String(),
            'letter' => $this->whenLoaded('letter', fn () => $this->letter ? [
                'id' => $this->letter->id,
                'letter_number' => $this->letter->letter_number,
                'letter_date' => $this->letter->letter_date?->toDateString(),
            ] : null),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
