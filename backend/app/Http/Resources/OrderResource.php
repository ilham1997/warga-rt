<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class OrderResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'order_number' => $this->order_number,
            'subtotal' => (float) $this->subtotal,
            'discount' => (float) $this->discount,
            'total' => (float) $this->total,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'ordered_at' => $this->ordered_at?->toIso8601String(),
            'tenant' => $this->whenLoaded('tenant', fn () => [
                'id' => $this->tenant->id,
                'name' => $this->tenant->name,
                'slug' => $this->tenant->slug,
            ]),
            'items' => $this->whenLoaded('items', fn () => $this->items->map(fn ($item) => [
                'id' => $item->id,
                'quantity' => $item->quantity,
                'unit_price' => (float) $item->unit_price,
                'total_price' => (float) $item->total_price,
                'plan' => $item->relationLoaded('planPrice') && $item->planPrice?->relationLoaded('plan')
                    ? [
                        'id' => $item->planPrice->plan->id,
                        'name' => $item->planPrice->plan->name,
                        'code' => $item->planPrice->plan->code,
                    ]
                    : null,
                'purchase_type' => $item->relationLoaded('planPrice')
                    ? $item->planPrice?->purchase_type?->value
                    : null,
                'billing_interval' => $item->relationLoaded('planPrice')
                    ? $item->planPrice?->billing_interval?->value
                    : null,
                'duration_days' => $item->relationLoaded('planPrice')
                    ? $item->planPrice?->duration_days
                    : null,
            ])),
            'payments' => $this->whenLoaded('platformPayments', fn () => $this->platformPayments->map(fn ($payment) => [
                'id' => $payment->id,
                'provider' => $payment->provider,
                'provider_reference' => $payment->provider_reference,
                'checkout_url' => $payment->checkout_url,
                'qr_data_url' => $payment->provider === 'wijayapay'
                    ? ($payment->gateway_payload['qr_data_url'] ?? null)
                    : null,
                'proof_url' => $payment->proof_path ? url('/api/v1/platform/orders/'.$this->id.'/proof') : null,
                'amount' => (float) $payment->amount,
                'refunded_amount' => $payment->refunded_amount !== null ? (float) $payment->refunded_amount : null,
                'status' => $payment->status?->value,
                'status_label' => $payment->status?->label(),
                'paid_at' => $payment->paid_at?->toIso8601String(),
            ])),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
