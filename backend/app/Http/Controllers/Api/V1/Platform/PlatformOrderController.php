<?php

namespace App\Http\Controllers\Api\V1\Platform;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Services\TenantProvisioningService;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PlatformOrderController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Order::query()
            ->with(['tenant', 'items.planPrice.plan', 'platformPayments'])
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->where(function ($query) use ($search): void {
                    $query->where('order_number', 'like', $search)
                        ->orWhereHas('tenant', fn ($tenantQuery) => $tenantQuery->where('name', 'like', $search)->orWhere('slug', 'like', $search));
                });
            })
            ->latest('ordered_at');

        return OrderResource::collection(
            $query->paginate($request->integer('per_page', 20))->withQueryString()
        );
    }

    public function markPaid(Order $order, TenantProvisioningService $provisioner): JsonResponse
    {
        if ($order->status === OrderStatus::Paid) {
            return response()->json([
                'order' => new OrderResource($order->fresh()->load(['tenant', 'items.planPrice.plan', 'platformPayments'])),
                'message' => 'Order sudah berstatus dibayar. Tidak ada aktivasi ganda.',
            ]);
        }

        if ($order->status === OrderStatus::Cancelled) {
            throw ValidationException::withMessages([
                'order' => 'Order yang dibatalkan tidak dapat diaktifkan.',
            ]);
        }

        $provisioner->activateOrder($order, request()->user());

        AuditService::log(
            'platform.order.paid',
            Order::class,
            $order->id,
            ['order_number' => $order->order_number, 'total' => (float) $order->total],
            $order->tenant_id,
        );

        return response()->json([
            'order' => new OrderResource($order->fresh()->load(['tenant', 'items.planPrice.plan', 'platformPayments'])),
            'message' => 'Order ditandai dibayar dan entitlement tenant diperbarui.',
        ]);
    }

    public function proof(Order $order): StreamedResponse
    {
        $payment = $order->platformPayments()->whereNotNull('proof_path')->latest()->firstOrFail();

        abort_unless(Storage::disk('local')->exists($payment->proof_path), 404, 'Bukti pembayaran tidak ditemukan.');

        AuditService::log('platform.order_proof_viewed', Order::class, $order->id, [
            'order_number' => $order->order_number,
        ], $order->tenant_id);

        $extension = pathinfo($payment->proof_path, PATHINFO_EXTENSION) ?: 'bin';

        return Storage::disk('local')->download($payment->proof_path, 'bukti-order-'.$order->order_number.'.'.$extension);
    }

    public function cancel(Order $order): JsonResponse
    {
        if ($order->status === OrderStatus::Paid) {
            throw ValidationException::withMessages([
                'order' => 'Order yang sudah dibayar tidak dapat dibatalkan.',
            ]);
        }

        $order->update(['status' => OrderStatus::Cancelled]);

        AuditService::log(
            'platform.order.cancelled',
            Order::class,
            $order->id,
            ['order_number' => $order->order_number],
            $order->tenant_id,
        );

        return response()->json(['message' => 'Order dibatalkan.']);
    }
}
