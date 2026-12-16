<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PlatformPaymentStatus;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Support\AuditService;

class PaymentStatusService
{
    public function __construct(private readonly TenantProvisioningService $provisioner) {}

    /**
     * @param  array<string, mixed>  $payload
     */
    public function apply(
        string $provider,
        Order $order,
        ?OrderPayment $payment,
        array $payload,
        bool $paid,
        bool $expired,
        bool $refunded = false,
        bool $partialRefund = false,
        float $refundAmount = 0.0,
    ): void {
        $payment ??= OrderPayment::firstOrCreate(
            ['order_id' => $order->id, 'provider' => $provider],
            [
                'provider_reference' => $order->order_number,
                'amount' => $order->total,
                'status' => PlatformPaymentStatus::Pending,
            ],
        );

        if ($paid) {
            if (in_array($order->status?->value, ['pending', 'paid'], true)) {
                $payment->update([
                    'provider_reference' => $order->order_number,
                    'amount' => $order->total,
                    'status' => PlatformPaymentStatus::Paid,
                    'paid_at' => $payment->paid_at ?? now(),
                    'gateway_payload' => array_merge($payment->gateway_payload ?? [], ['webhook' => $payload]),
                ]);

                if ($order->status?->value === 'pending') {
                    $this->provisioner->activateOrder($order);

                    AuditService::log('payment.webhook.paid', Order::class, $order->id, [
                        'provider' => $provider,
                        'order_number' => $order->order_number,
                        'total' => (float) $order->total,
                    ], $order->tenant_id);
                }
            }

            return;
        }

        if ($refunded) {
            $amount = $refundAmount > 0 ? $refundAmount : (float) $order->total;
            $isPartial = $partialRefund || $amount < (float) $order->total;

            $payment->update([
                'status' => $isPartial ? PlatformPaymentStatus::PartiallyRefunded : PlatformPaymentStatus::Refunded,
                'refunded_amount' => $amount,
                'gateway_payload' => array_merge($payment->gateway_payload ?? [], ['webhook' => $payload]),
            ]);

            if (! $isPartial && ! in_array($order->status?->value, ['pending', 'refunded'], true)) {
                $order->update(['status' => OrderStatus::Refunded]);
            }

            AuditService::log('payment.webhook.refunded', Order::class, $order->id, [
                'provider' => $provider,
                'order_number' => $order->order_number,
                'amount' => $amount,
                'partial' => $isPartial,
            ], $order->tenant_id);

            return;
        }

        if ($expired) {
            if ($order->status?->value === 'pending') {
                $order->update(['status' => OrderStatus::Expired]);
            }

            if ($payment->status !== PlatformPaymentStatus::Paid) {
                $payment->update([
                    'status' => PlatformPaymentStatus::Failed,
                    'gateway_payload' => array_merge($payment->gateway_payload ?? [], ['webhook' => $payload]),
                ]);
            }
        }
    }
}
