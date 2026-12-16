<?php

namespace App\Console\Commands;

use App\Enums\PlatformPaymentStatus;
use App\Models\OrderPayment;
use App\Services\PaymentGatewayService;
use App\Services\PaymentStatusService;
use App\Support\AuditService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;

class ReconcilePayments extends Command
{
    protected $signature = 'payments:reconcile';

    protected $description = 'Mereconciliation pembayaran gateway yang masih menunggu dengan status provider';

    public function handle(PaymentGatewayService $gateway, PaymentStatusService $statuses): int
    {
        $settings = $gateway->settings();
        $serverKey = (string) ($settings['server_key'] ?? '');
        $provider = (string) ($settings['provider'] ?? 'manual');

        if ($serverKey === '' || ! in_array($provider, ['midtrans', 'xendit', 'wijayapay'], true)) {
            $this->info('Gateway pembayaran belum aktif; rekonsiliasi dilewati.');

            return self::SUCCESS;
        }

        $pending = OrderPayment::query()
            ->with('order')
            ->where('status', PlatformPaymentStatus::Pending)
            ->where('provider', $provider)
            ->where('created_at', '<=', now()->subMinutes(5))
            ->limit(50)
            ->get();

        $processed = 0;

        foreach ($pending as $payment) {
            $order = $payment->order;

            if ($order === null) {
                continue;
            }

            try {
                if ($payment->provider === 'wijayapay') {
                    $result = $gateway->fetchWijayaPayStatus($order);

                    if ($result === null) {
                        continue;
                    }

                    $payload = $result['payload'];
                    $flags = $result['flags'];
                } elseif ($payment->provider === 'midtrans') {
                    $url = rtrim((string) config('payment.midtrans_status_url'), '/').'/'.$order->order_number.'/status';
                    $response = Http::withBasicAuth($serverKey, '')
                        ->acceptJson()
                        ->withHeaders(! empty($settings['merchant_id']) ? ['X-Merchant-Id' => $settings['merchant_id']] : [])
                        ->timeout(20)
                        ->get($url);

                    if ($response->failed()) {
                        continue;
                    }

                    $payload = $response->json();
                    $flags = $gateway->evaluateMidtrans($order, $payload);
                } else {
                    $response = Http::withBasicAuth($serverKey, '')
                        ->acceptJson()
                        ->withHeaders(! empty($settings['merchant_id']) ? ['for-user-id' => $settings['merchant_id']] : [])
                        ->timeout(20)
                        ->get((string) config('payment.xendit_invoice_url'), ['external_id' => $order->order_number, 'limit' => 1]);

                    if ($response->failed()) {
                        continue;
                    }

                    $payload = (array) ($response->json('data.0') ?? $response->json('0') ?? []);
                    if ($payload === []) {
                        continue;
                    }

                    $flags = $gateway->evaluateXendit($order, $payload);
                }

                if ($flags['paid'] || $flags['expired'] || $flags['refunded']) {
                    $statuses->apply(
                        $payment->provider,
                        $order,
                        $payment,
                        $payload,
                        $flags['paid'],
                        $flags['expired'],
                        $flags['refunded'],
                        $flags['partial_refund'],
                        $flags['refund_amount'],
                    );
                    AuditService::log('payment.reconciled', $order::class, $order->id, [
                        'provider' => $payment->provider,
                        'order_number' => $order->order_number,
                    ], $order->tenant_id);
                    $processed++;
                }
            } catch (\Throwable $exception) {
                report($exception);
            }
        }

        $this->info("Rekonsiliasi selesai: {$processed} pembayaran diperbarui dari {$pending->count()} pending.");

        return self::SUCCESS;
    }
}
