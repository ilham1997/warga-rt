<?php

namespace App\Http\Resources;

use App\Support\Masking;
use App\Support\TenantContext;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ContributionBillResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $canViewSensitive = TenantContext::can('sensitive.view');
        $paidTotal = isset($this->paid_total)
            ? round((float) $this->paid_total, 2)
            : $this->paidTotal();
        $netAmount = $this->netAmount();

        return [
            'id' => $this->id,
            'period' => $this->period,
            'amount' => (float) $this->amount,
            'adjustment' => (float) $this->adjustment,
            'net_amount' => $netAmount,
            'paid_total' => $paidTotal,
            'remaining_amount' => $this->status?->value === 'cancelled'
                ? 0.0
                : max(0, round($netAmount - $paidTotal, 2)),
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'due_date' => $this->due_date?->toDateString(),
            'notes' => $this->notes,
            'contribution_type' => $this->whenLoaded('contributionType', fn () => [
                'id' => $this->contributionType->id,
                'name' => $this->contributionType->name,
                'billing_unit' => $this->contributionType->billing_unit?->value,
                'billing_unit_label' => $this->contributionType->billing_unit?->label(),
                'frequency' => $this->contributionType->frequency?->value,
            ]),
            'household' => $this->whenLoaded('household', fn () => [
                'id' => $this->household->id,
                'kk_number' => $canViewSensitive
                    ? $this->household->kk_number
                    : Masking::kkNumber($this->household->kk_number),
                'head_name' => $this->household->relationLoaded('headOfFamily')
                    ? $this->household->headOfFamily?->full_name
                    : null,
                'address' => $this->household->address,
            ]),
            'resident' => $this->whenLoaded('resident', fn () => $this->resident ? [
                'id' => $this->resident->id,
                'full_name' => $this->resident->full_name,
            ] : null),
            'payments' => ContributionPaymentResource::collection($this->whenLoaded('payments')),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
