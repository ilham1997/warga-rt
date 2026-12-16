<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\OrderStatus;
use App\Enums\PlatformPaymentStatus;
use App\Enums\PurchaseType;
use App\Http\Controllers\Controller;
use App\Http\Resources\LicenseResource;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PlanResource;
use App\Http\Resources\SubscriptionResource;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\PlanPrice;
use App\Services\EntitlementService;
use App\Services\PaymentGatewayService;
use App\Services\PaymentStatusService;
use App\Services\TenantProvisioningService;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SubscriptionController extends Controller
{
    public function __invoke(EntitlementService $entitlements, PaymentGatewayService $gateway): JsonResponse
    {
        $tenant = TenantContext::tenant();
        $overview = $entitlements->overview($tenant);
        $gatewaySettings = $gateway->settings();

        $orders = $tenant->orders()
            ->with(['items.planPrice.plan', 'platformPayments'])
            ->latest('ordered_at')
            ->limit(10)
            ->get();

        $subscriptions = $tenant->subscriptions()
            ->with(['plan', 'planPrice'])
            ->latest('starts_at')
            ->limit(10)
            ->get();

        $licenses = $tenant->licenses()
            ->with('plan')
            ->latest('issued_at')
            ->limit(10)
            ->get();

        return response()->json([
            'active' => [
                'source' => $overview['source'],
                'plan' => $overview['plan'] ? new PlanResource($overview['plan']) : null,
                'subscription' => $overview['subscription'] ? new SubscriptionResource($overview['subscription']) : null,
                'license' => $overview['license'] ? new LicenseResource($overview['license']) : null,
                'starts_at' => $overview['starts_at']?->toIso8601String(),
                'ends_at' => $overview['ends_at']?->toIso8601String(),
                'is_lifetime' => $overview['source'] === 'license',
                'features' => $overview['features'],
            ],
            'quotas' => $entitlements->quotas($tenant),
            'payment_gateway' => [
                'enabled' => $gateway->isEnabled(),
                'provider' => $gatewaySettings['provider'],
            ],
            'orders' => OrderResource::collection($orders),
            'subscriptions' => SubscriptionResource::collection($subscriptions),
            'licenses' => LicenseResource::collection($licenses),
        ]);
    }

    public function renew(
        Request $request,
        TenantProvisioningService $provisioner,
        EntitlementService $entitlements,
    ): JsonResponse {
        $data = $request->validate([
            'plan_price_id' => [
                'required',
                Rule::exists('plan_prices', 'id')->where('is_active', true),
            ],
        ]);

        $price = PlanPrice::query()
            ->with('plan')
            ->whereKey($data['plan_price_id'])
            ->where('is_active', true)
            ->firstOrFail();

        if (! $price->plan?->is_active) {
            throw ValidationException::withMessages([
                'plan_price_id' => 'Paket yang dipilih sedang tidak aktif.',
            ]);
        }

        if ($price->purchase_type === PurchaseType::Trial) {
            throw ValidationException::withMessages([
                'plan_price_id' => 'Paket uji coba hanya tersedia saat pendaftaran awal tenant.',
            ]);
        }

        $tenant = TenantContext::tenant();
        $order = $provisioner->purchasePlan($tenant, $price, $request->user());
        $overview = $entitlements->overview($tenant->refresh());

        AuditService::log('subscription.order_created', PlanPrice::class, $price->id, [
            'order_number' => $order->order_number,
            'plan' => $price->plan?->code,
            'total' => (float) $order->total,
        ], $tenant->id);

        return response()->json([
            'message' => 'Order '.$order->order_number.' dibuat. Pembayaran akan diverifikasi oleh superadmin sebelum paket diaktifkan.',
            'order' => new OrderResource($order),
            'active' => [
                'source' => $overview['source'],
                'plan' => $overview['plan'] ? new PlanResource($overview['plan']) : null,
                'ends_at' => $overview['ends_at']?->toIso8601String(),
            ],
            'quotas' => $entitlements->quotas($tenant),
        ], 201);
    }

    public function cancelOrder(Order $order): JsonResponse
    {
        $tenant = TenantContext::tenant();
        abort_unless($order->tenant_id === $tenant->id, 404);

        if ($order->status->value !== 'pending') {
            throw ValidationException::withMessages([
                'order' => 'Hanya order yang menunggu pembayaran yang dapat dibatalkan.',
            ]);
        }

        $order->update(['status' => OrderStatus::Cancelled]);

        AuditService::log('subscription.order_cancelled', Order::class, $order->id, [
            'order_number' => $order->order_number,
        ], $tenant->id);

        return response()->json([
            'order' => new OrderResource($order->fresh()->load(['items.planPrice.plan', 'platformPayments'])),
            'message' => 'Order dibatalkan.',
        ]);
    }

    public function checkout(Request $request, Order $order, PaymentGatewayService $gateway): JsonResponse
    {
        $tenant = TenantContext::tenant();
        abort_unless($order->tenant_id === $tenant->id, 404);

        if ($order->status !== OrderStatus::Pending) {
            throw ValidationException::withMessages(['order' => 'Hanya order yang menunggu pembayaran yang dapat dibayar.']);
        }

        $payment = $gateway->createCheckout($order->load('tenant'));

        AuditService::log('subscription.order_checkout_created', Order::class, $order->id, [
            'order_number' => $order->order_number,
            'provider' => $payment->provider,
        ], $tenant->id);

        $qrDataUrl = $payment->provider === 'wijayapay'
            ? ($payment->gateway_payload['qr_data_url'] ?? null)
            : null;

        return response()->json([
            'order' => new OrderResource($order->fresh()->load(['items.planPrice.plan', 'platformPayments'])),
            'checkout_url' => $payment->checkout_url,
            'qr_data_url' => $qrDataUrl,
            'provider' => $payment->provider,
            'message' => $payment->provider === 'wijayapay'
                ? 'Scan QRIS untuk menyelesaikan pembayaran. Status diperbarui otomatis setelah pembayaran terverifikasi.'
                : 'Transaksi pembayaran dibuat. Selesaikan pembayaran lalu status akan diperbarui otomatis.',
        ], 201);
    }

    public function orderStatus(
        Order $order,
        PaymentGatewayService $gateway,
        PaymentStatusService $statuses,
    ): JsonResponse {
        $tenant = TenantContext::tenant();
        abort_unless($order->tenant_id === $tenant->id, 404);

        $order->load('platformPayments');
        $pendingWijayaPay = $order->platformPayments->contains(
            fn (OrderPayment $payment): bool => $payment->provider === 'wijayapay' && $payment->status === PlatformPaymentStatus::Pending
        );

        if ($order->status?->value === 'pending' && $pendingWijayaPay) {
            $result = $gateway->fetchWijayaPayStatus($order);

            if ($result !== null) {
                $payment = $order->platformPayments->firstWhere('provider', 'wijayapay');
                $statuses->apply(
                    'wijayapay',
                    $order,
                    $payment,
                    $result['payload'],
                    $result['flags']['paid'],
                    $result['flags']['expired'],
                    $result['flags']['refunded'],
                    $result['flags']['partial_refund'],
                    $result['flags']['refund_amount'],
                );
            }
        }

        return response()->json([
            'order' => new OrderResource($order->fresh()->load(['items.planPrice.plan', 'platformPayments'])),
        ]);
    }

    public function uploadProof(Request $request, Order $order, EntitlementService $entitlements): JsonResponse
    {
        $tenant = TenantContext::tenant();
        abort_unless($order->tenant_id === $tenant->id, 404);

        if ($order->status !== OrderStatus::Pending) {
            throw ValidationException::withMessages(['order' => 'Hanya order yang menunggu pembayaran yang dapat diunggah buktinya.']);
        }

        $request->validate([
            'proof' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
        ]);

        if (! $entitlements->withinStorageLimit($tenant, (int) $request->file('proof')->getSize())) {
            throw ValidationException::withMessages([
                'proof' => 'Kuota penyimpanan paket RT tidak mencukupi untuk mengunggah bukti pembayaran ini.',
            ]);
        }

        $old = OrderPayment::query()
            ->where('order_id', $order->id)
            ->where('provider', 'manual')
            ->whereNotNull('proof_path')
            ->first();

        $path = $request->file('proof')->store('order-proofs', 'local');

        if ($old?->proof_path) {
            Storage::disk('local')->delete($old->proof_path);
        }

        OrderPayment::updateOrCreate(
            ['order_id' => $order->id, 'provider' => 'manual'],
            [
                'provider_reference' => 'MANUAL-'.$order->order_number,
                'amount' => $order->total,
                'status' => PlatformPaymentStatus::Pending,
                'proof_path' => $path,
            ],
        );

        AuditService::log('subscription.order_proof_uploaded', Order::class, $order->id, [
            'order_number' => $order->order_number,
        ], $tenant->id);

        return response()->json([
            'order' => new OrderResource($order->fresh()->load(['items.planPrice.plan', 'platformPayments'])),
            'message' => 'Bukti pembayaran diunggah dan menunggu verifikasi superadmin.',
        ], 201);
    }
}
