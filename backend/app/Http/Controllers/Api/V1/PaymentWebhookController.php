<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\PaymentGatewayService;
use App\Services\PaymentStatusService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentWebhookController extends Controller
{
    public function __invoke(
        Request $request,
        string $provider,
        PaymentGatewayService $gateway,
        PaymentStatusService $statuses,
    ): JsonResponse {
        $result = $gateway->verifyWebhook($provider, $request);

        if (! $result['valid'] || $result['order'] === null) {
            abort(403, 'Webhook payment gateway tidak valid.');
        }

        $statuses->apply(
            $provider,
            $result['order'],
            $result['payment'],
            $request->all(),
            $result['paid'],
            $result['expired'],
            $result['refunded'],
            $result['partial_refund'],
            $result['refund_amount'],
        );

        return response()->json([
            'status' => $result['paid'] || $result['refunded'] || $result['expired'] ? 'ok' : 'ignored',
            'processed' => $result['paid'] || $result['refunded'] || $result['expired'],
        ]);
    }
}
