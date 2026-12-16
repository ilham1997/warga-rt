<?php

namespace App\Http\Resources;

use App\Models\CitizenSubmission;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CitizenSubmissionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'type_label' => CitizenSubmission::TYPES[$this->type] ?? $this->type,
            'subject' => $this->subject,
            'message' => $this->message,
            'status' => $this->status,
            'status_label' => CitizenSubmission::STATUSES[$this->status] ?? $this->status,
            'priority' => $this->priority,
            'response' => $this->response,
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
                'phone' => $this->resident->phone,
            ] : null),
            'household' => $this->whenLoaded('household', fn () => $this->household ? [
                'id' => $this->household->id,
                'head_name' => $this->household->relationLoaded('headOfFamily') ? $this->household->headOfFamily?->full_name : null,
                'address' => $this->household->address,
            ] : null),
            'handler' => $this->whenLoaded('handler', fn () => $this->handler?->name),
            'handled_at' => $this->handled_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
