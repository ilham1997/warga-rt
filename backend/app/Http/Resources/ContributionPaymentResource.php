<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ContributionPaymentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'bill_id' => $this->bill_id,
            'amount' => (float) $this->amount,
            'paid_at' => $this->paid_at?->toIso8601String(),
            'method' => $this->method?->value,
            'method_label' => $this->method?->label(),
            'reference' => $this->reference,
            'proof_path' => null,
            'has_proof' => (bool) $this->proof_path,
            'proof_url' => $this->proof_path ? '/payments/'.$this->id.'/proof' : null,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'notes' => $this->notes,
            'receiver' => $this->whenLoaded('receiver', fn () => $this->receiver?->name),
            'bill' => $this->whenLoaded('bill', fn () => [
                'id' => $this->bill->id,
                'period' => $this->bill->period,
                'status' => $this->bill->status?->value,
                'contribution_type' => $this->bill->relationLoaded('contributionType')
                    ? $this->bill->contributionType->name
                    : null,
                'household' => $this->bill->relationLoaded('household')
                    ? [
                        'id' => $this->bill->household->id,
                        'head_name' => $this->bill->household->relationLoaded('headOfFamily')
                            ? $this->bill->household->headOfFamily?->full_name
                            : null,
                        'address' => $this->bill->household->address,
                    ]
                    : null,
            ]),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
