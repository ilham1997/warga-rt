<?php

namespace App\Services;

use App\Enums\PlatformPaymentStatus;
use App\Models\AppSetting;
use App\Models\Order;
use App\Models\OrderPayment;
use Illuminate\Http\Client\Response;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;

class PaymentGatewayService
{
    /**
     * @return array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}
     */
    public function settings(): array
    {
        $provider = (string) AppSetting::get('payment_gateway_provider', 'manual');
        $merchantId = AppSetting::get('payment_gateway_merchant_id');
        $serverKey = AppSetting::getEncrypted('payment_gateway_server_key');

        if ($provider === 'wijayapay') {
            $merchantId = $merchantId ?: (config('services.wijayapay.code_merchant') ?: null);
            $serverKey = $serverKey ?: (config('services.wijayapay.api_key') ?: null);
        }

        return [
            'enabled' => AppSetting::get('payment_gateway_enabled', 'false') === 'true',
            'provider' => $provider,
            'merchant_id' => $merchantId,
            'server_key' => $serverKey,
            'webhook_token' => AppSetting::getEncrypted('payment_gateway_webhook_token'),
        ];
    }

    public function isEnabled(): bool
    {
        $settings = $this->settings();

        return $settings['enabled']
            && in_array($settings['provider'], ['midtrans', 'xendit', 'wijayapay'], true)
            && ! empty($settings['server_key'])
            && ($settings['provider'] !== 'wijayapay' || ! empty($settings['merchant_id']));
    }

    public function createCheckout(Order $order): OrderPayment
    {
        $settings = $this->settings();

        if (! $this->isEnabled()) {
            throw ValidationException::withMessages([
                'payment' => 'Payment gateway belum aktif. Unggah bukti transfer manual atau hubungi superadmin.',
            ]);
        }

        return match ($settings['provider']) {
            'midtrans' => $this->createMidtransCheckout($order, $settings),
            'xendit' => $this->createXenditCheckout($order, $settings),
            'wijayapay' => $this->createWijayaPayCheckout($order, $settings),
            default => throw ValidationException::withMessages(['payment' => 'Provider payment gateway tidak didukung.']),
        };
    }

    /**
     * @param  array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}  $settings
     */
    private function createMidtransCheckout(Order $order, array $settings): OrderPayment
    {
        $payload = [
            'transaction_details' => [
                'order_id' => $order->order_number,
                'gross_amount' => (int) round((float) $order->total),
            ],
            'customer_details' => [
                'first_name' => $order->tenant?->name ?? 'Tenant WargaRT',
            ],
            'callbacks' => [
                'finish' => rtrim((string) config('app.frontend_url'), '/').'/app/subscription',
            ],
        ];

        if (! empty($settings['merchant_id'])) {
            $payload['custom_field1'] = $settings['merchant_id'];
        }

        $response = $this->sendWithRetry(
            (string) config('payment.midtrans_snap_url'),
            (string) $settings['server_key'],
            $payload,
        );

        if ($response->failed() || empty($response->json('redirect_url'))) {
            throw ValidationException::withMessages([
                'payment' => 'Gagal membuat transaksi Midtrans: '.($response->json('error_messages.0') ?? 'respon provider tidak valid.'),
            ]);
        }

        return OrderPayment::updateOrCreate(
            ['order_id' => $order->id, 'provider' => 'midtrans'],
            [
                'provider_reference' => $order->order_number,
                'amount' => $order->total,
                'status' => PlatformPaymentStatus::Pending,
                'checkout_url' => $response->json('redirect_url'),
                'gateway_payload' => ['request' => $payload, 'response' => $response->json()],
            ],
        );
    }

    /**
     * @param  array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}  $settings
     */
    private function createXenditCheckout(Order $order, array $settings): OrderPayment
    {
        $payload = [
            'external_id' => $order->order_number,
            'amount' => (int) round((float) $order->total),
            'description' => 'Order paket WargaRT '.$order->order_number,
            'invoice_duration' => 86400,
            'success_redirect_url' => rtrim((string) config('app.frontend_url'), '/').'/app/subscription',
            'failure_redirect_url' => rtrim((string) config('app.frontend_url'), '/').'/app/subscription',
        ];

        $response = $this->sendWithRetry(
            (string) config('payment.xendit_invoice_url'),
            (string) $settings['server_key'],
            $payload,
            ! empty($settings['merchant_id']) ? ['for-user-id' => (string) $settings['merchant_id']] : [],
        );

        if ($response->failed() || empty($response->json('invoice_url'))) {
            throw ValidationException::withMessages([
                'payment' => 'Gagal membuat transaksi Xendit: '.($response->json('message') ?? 'respon provider tidak valid.'),
            ]);
        }

        return OrderPayment::updateOrCreate(
            ['order_id' => $order->id, 'provider' => 'xendit'],
            [
                'provider_reference' => $order->order_number,
                'amount' => $order->total,
                'status' => PlatformPaymentStatus::Pending,
                'checkout_url' => $response->json('invoice_url'),
                'gateway_payload' => ['request' => $payload, 'response' => $response->json()],
            ],
        );
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, string>  $headers
     */
    private function sendWithRetry(string $url, string $serverKey, array $payload, array $headers = []): Response
    {
        $response = null;

        for ($attempt = 1; $attempt <= 3; $attempt++) {
            try {
                $response = Http::withBasicAuth($serverKey, '')
                    ->withHeaders($headers)
                    ->acceptJson()
                    ->asJson()
                    ->timeout(20)
                    ->post($url, $payload);
            } catch (\Throwable $exception) {
                if ($attempt === 3) {
                    throw $exception;
                }

                usleep(200000 * $attempt);

                continue;
            }

            if ($response->successful() || ($response->status() >= 400 && $response->status() < 500)) {
                return $response;
            }

            if ($attempt < 3) {
                usleep(200000 * $attempt);
            }
        }

        return $response ?? Http::response(['message' => 'Provider tidak merespons.'], 503);
    }

    /**
     * @param  array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}  $settings
     */
    private function createWijayaPayCheckout(Order $order, array $settings): OrderPayment
    {
        $baseUrl = rtrim((string) config('services.wijayapay.base_url', 'https://gateway.wijayapay.com'), '/');
        $codeMerchant = (string) ($settings['merchant_id'] ?? '');
        $apiKey = (string) ($settings['server_key'] ?? '');
        $refId = $order->order_number;

        $payload = [
            'code_merchant' => $codeMerchant,
            'api_key' => $apiKey,
            'code_payment' => 'QRIS',
            'ref_id' => $refId,
            'customer_name' => $order->tenant?->name ?? 'Tenant WargaRT',
            'nominal' => (int) round((float) $order->total),
        ];

        $callbackUrl = trim((string) config('services.wijayapay.callback_url', ''));
        $payload['callback_url'] = $callbackUrl !== '' ? $callbackUrl : url('/api/v1/payments/webhook/wijayapay');

        $signature = md5($codeMerchant.$apiKey.$refId);

        try {
            $response = Http::withHeaders([
                'Content-Type' => 'application/json',
                'X-Signature' => $signature,
            ])
                ->acceptJson()
                ->asJson()
                ->timeout(25)
                ->post($baseUrl.'/api/transaction/create', $payload);
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages([
                'payment' => 'Gagal menghubungi WijayaPay: '.$exception->getMessage(),
            ]);
        }

        $json = $response->json() ?? [];
        $data = is_array($json['data'] ?? null) ? $json['data'] : [];

        if ($response->failed()) {
            throw ValidationException::withMessages([
                'payment' => 'Gagal membuat transaksi WijayaPay: '.($json['message'] ?? ($response->body() ?: 'respon provider tidak valid.')),
            ]);
        }

        $payCode = $this->extractWijayaPayCode($data, $json);

        if ($payCode === '') {
            throw ValidationException::withMessages([
                'payment' => 'WijayaPay tidak mengembalikan kode pembayaran QRIS.',
            ]);
        }

        $paymentLink = (string) ($data['payment_link_url'] ?? $data['payment_url'] ?? $json['payment_link_url'] ?? $json['payment_url'] ?? '');
        $safePayload = $payload;
        unset($safePayload['api_key']);

        return OrderPayment::updateOrCreate(
            ['order_id' => $order->id, 'provider' => 'wijayapay'],
            [
                'provider_reference' => (string) ($data['trx_reference'] ?? $json['trx_reference'] ?? $refId),
                'amount' => $order->total,
                'status' => PlatformPaymentStatus::Pending,
                'checkout_url' => $paymentLink !== '' ? $paymentLink : null,
                'gateway_payload' => [
                    'request' => $safePayload,
                    'response' => $json,
                    'pay_code' => $payCode,
                    'qr_data_url' => app(QrCodeService::class)->dataUri($payCode, 320),
                ],
            ],
        );
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $json
     */
    private function extractWijayaPayCode(array $data, array $json): string
    {
        $candidates = [
            $data['pay_code'] ?? null,
            $data['payment_code'] ?? null,
            $data['qr'] ?? null,
            $data['qr_string'] ?? null,
            $data['qr_code'] ?? null,
            $data['va'] ?? null,
            $json['pay_code'] ?? null,
            $json['qv'] ?? null,
            $json['qr_string'] ?? null,
        ];

        foreach ($candidates as $candidate) {
            if (is_string($candidate) && $candidate !== '') {
                return $candidate;
            }
        }

        return '';
    }

    /**
     * @return array{flags: array{paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float}, payload: array<string, mixed>}|null
     */
    public function fetchWijayaPayStatus(Order $order): ?array
    {
        $settings = $this->settings();
        $codeMerchant = (string) ($settings['merchant_id'] ?? '');
        $apiKey = (string) ($settings['server_key'] ?? '');

        if ($codeMerchant === '' || $apiKey === '') {
            return null;
        }

        $baseUrl = rtrim((string) config('services.wijayapay.base_url', 'https://gateway.wijayapay.com'), '/');

        try {
            $response = Http::acceptJson()
                ->timeout(25)
                ->get($baseUrl.'/api/get-status', [
                    'code_merchant' => $codeMerchant,
                    'api_key' => $apiKey,
                    'ref_id' => $order->order_number,
                ]);
        } catch (\Throwable) {
            return null;
        }

        if ($response->failed()) {
            return null;
        }

        $json = $response->json();
        if (! is_array($json)) {
            return null;
        }

        $data = is_array($json['data'] ?? null) ? $json['data'] : [];
        $status = strtolower((string) ($json['status_pembayaran'] ?? $json['status'] ?? $data['status_pembayaran'] ?? $data['status'] ?? ''));
        $payload = ['status' => $status, 'data' => $data, 'raw' => $json];
        $flags = $this->evaluateWijayaPay($order, $payload);

        if (! $flags['paid'] && ! $flags['expired'] && ! $flags['refunded']) {
            return null;
        }

        return ['flags' => $flags, 'payload' => $payload];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float}
     */
    public function evaluateWijayaPay(Order $order, array $payload): array
    {
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $status = strtolower((string) ($payload['status'] ?? $payload['status_pembayaran'] ?? $data['status'] ?? $data['status_pembayaran'] ?? ''));
        $paid = in_array($status, ['paid', 'success', 'settlement', 'settled'], true);
        $expired = in_array($status, ['expired', 'expire', 'cancel', 'cancelled', 'failed', 'failure'], true);
        $refunded = in_array($status, ['refund', 'refunded', 'partial_refund', 'partial_refunded', 'chargeback'], true);
        $partial = in_array($status, ['partial_refund', 'partial_refunded'], true);
        $refundAmount = $refunded
            ? (float) ($payload['refunded_amount'] ?? $payload['refund_amount'] ?? $data['refunded_amount'] ?? $data['refund_amount'] ?? ($partial ? 0 : $order->total))
            : 0.0;

        if ($refunded && $refundAmount <= 0) {
            $refundAmount = (float) $order->total;
        }

        return [
            'paid' => $paid,
            'expired' => $expired,
            'refunded' => $refunded,
            'partial_refund' => $partial,
            'refund_amount' => $refundAmount,
        ];
    }

    /**
     * @return array{valid: bool, paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float, order: Order|null, payment: OrderPayment|null}
     */
    public function verifyWebhook(string $provider, Request $request): array
    {
        $settings = $this->settings();

        return match ($provider) {
            'midtrans' => $this->verifyMidtrans($request, $settings),
            'xendit' => $this->verifyXendit($request, $settings),
            'wijayapay' => $this->verifyWijayaPay($request, $settings),
            default => $this->invalidResult(),
        };
    }

    /**
     * @return array{valid: bool, paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float, order: Order|null, payment: OrderPayment|null}
     */
    private function invalidResult(): array
    {
        return [
            'valid' => false,
            'paid' => false,
            'expired' => false,
            'refunded' => false,
            'partial_refund' => false,
            'refund_amount' => 0.0,
            'order' => null,
            'payment' => null,
        ];
    }

    /**
     * @param  array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}  $settings
     * @return array{valid: bool, paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float, order: Order|null, payment: OrderPayment|null}
     */
    private function verifyMidtrans(Request $request, array $settings): array
    {
        $orderId = (string) $request->input('order_id', '');
        $statusCode = (string) $request->input('status_code', '');
        $grossAmount = (string) $request->input('gross_amount', '');
        $signature = (string) $request->input('signature_key', '');
        $serverKey = (string) ($settings['server_key'] ?? '');

        if ($serverKey === '' || $orderId === '' || $signature === '') {
            return $this->invalidResult();
        }

        $expected = hash('sha512', $orderId.$statusCode.$grossAmount.$serverKey);

        if (! hash_equals($expected, $signature)) {
            return $this->invalidResult();
        }

        $order = Order::query()->where('order_number', $orderId)->first();

        if ($order === null || round((float) $grossAmount, 2) !== round((float) $order->total, 2)) {
            return $this->invalidResult();
        }

        $payment = OrderPayment::query()->where('order_id', $order->id)->where('provider', 'midtrans')->first();

        return array_merge($this->evaluateMidtrans($order, $request->all()), [
            'valid' => true,
            'order' => $order,
            'payment' => $payment,
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float}
     */
    public function evaluateMidtrans(Order $order, array $payload): array
    {
        $transactionStatus = (string) ($payload['transaction_status'] ?? '');
        $fraudStatus = (string) ($payload['fraud_status'] ?? 'accept');
        $paid = in_array($transactionStatus, ['settlement', 'capture'], true) && $fraudStatus !== 'deny';
        $expired = in_array($transactionStatus, ['expire', 'cancel', 'deny', 'failure'], true);
        $refunded = in_array($transactionStatus, ['refund', 'partial_refund', 'chargeback', 'partial_chargeback'], true);
        $partial = in_array($transactionStatus, ['partial_refund', 'partial_chargeback'], true);
        $refundAmount = $refunded
            ? (float) ($payload['refund_amount'] ?? (($partial ? 0 : $order->total)))
            : 0.0;

        if ($refunded && $refundAmount <= 0) {
            $refundAmount = (float) $order->total;
        }

        return [
            'paid' => $paid,
            'expired' => $expired,
            'refunded' => $refunded,
            'partial_refund' => $partial,
            'refund_amount' => $refundAmount,
        ];
    }

    /**
     * @param  array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}  $settings
     * @return array{valid: bool, paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float, order: Order|null, payment: OrderPayment|null}
     */
    private function verifyWijayaPay(Request $request, array $settings): array
    {
        $data = is_array($request->input('data')) ? $request->input('data') : [];
        $status = strtolower((string) $request->input('status', ''));
        $refId = (string) ($data['ref_id'] ?? $request->input('ref_id', ''));
        $signature = (string) ($request->header('X-Signature') ?: $request->input('signature', ''));
        $codeMerchant = (string) ($settings['merchant_id'] ?? '');
        $apiKey = (string) ($settings['server_key'] ?? '');

        if ($status === '' || $refId === '' || $signature === '' || $codeMerchant === '' || $apiKey === '') {
            return $this->invalidResult();
        }

        $expected = md5($codeMerchant.$apiKey.$refId);

        if (! hash_equals($expected, $signature)) {
            return $this->invalidResult();
        }

        $order = Order::query()->where('order_number', $refId)->first();

        if ($order === null) {
            return $this->invalidResult();
        }

        $nominal = $data['nominal'] ?? $request->input('nominal');
        if ($nominal !== null && $nominal !== '' && round((float) $nominal, 2) !== round((float) $order->total, 2)) {
            return $this->invalidResult();
        }

        $payment = OrderPayment::query()->where('order_id', $order->id)->where('provider', 'wijayapay')->first();
        $payload = array_merge($data, ['status' => $status, 'data' => $data]);

        return array_merge($this->evaluateWijayaPay($order, $payload), [
            'valid' => true,
            'order' => $order,
            'payment' => $payment,
        ]);
    }

    /**
     * @param  array{enabled: bool, provider: string, merchant_id: string|null, server_key: string|null, webhook_token: string|null}  $settings
     * @return array{valid: bool, paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float, order: Order|null, payment: OrderPayment|null}
     */
    private function verifyXendit(Request $request, array $settings): array
    {
        $token = (string) $request->header('x-callback-token', '');
        $expected = (string) ($settings['webhook_token'] ?? $settings['server_key'] ?? '');

        if ($expected === '' || ! hash_equals($expected, $token)) {
            return $this->invalidResult();
        }

        $orderId = (string) $request->input('external_id', '');
        $order = Order::query()->where('order_number', $orderId)->first();

        if ($order === null || round((float) $request->input('amount', 0), 2) !== round((float) $order->total, 2)) {
            return $this->invalidResult();
        }

        $payment = OrderPayment::query()->where('order_id', $order->id)->where('provider', 'xendit')->first();

        return array_merge($this->evaluateXendit($order, $request->all()), [
            'valid' => true,
            'order' => $order,
            'payment' => $payment,
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{paid: bool, expired: bool, refunded: bool, partial_refund: bool, refund_amount: float}
     */
    public function evaluateXendit(Order $order, array $payload): array
    {
        $status = strtoupper((string) ($payload['status'] ?? ''));
        $paid = in_array($status, ['PAID', 'SETTLED'], true);
        $expired = in_array($status, ['EXPIRED', 'FAILED'], true);
        $refunded = in_array($status, ['REFUNDED', 'PARTIAL_REFUNDED', 'REFUND', 'CHARGEBACK'], true);
        $partial = in_array($status, ['PARTIAL_REFUNDED'], true);
        $refundAmount = $refunded
            ? (float) ($payload['refunded_amount'] ?? $payload['refund_amount'] ?? ($partial ? 0 : $order->total))
            : 0.0;

        if ($refunded && $refundAmount <= 0) {
            $refundAmount = (float) $order->total;
        }

        return [
            'paid' => $paid,
            'expired' => $expired,
            'refunded' => $refunded,
            'partial_refund' => $partial,
            'refund_amount' => $refundAmount,
        ];
    }
}
