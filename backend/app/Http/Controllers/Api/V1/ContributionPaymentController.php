<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ContributionPaymentStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Contribution\RecordPaymentRequest;
use App\Http\Resources\ContributionBillResource;
use App\Http\Resources\ContributionPaymentResource;
use App\Models\ContributionBill;
use App\Models\ContributionPayment;
use App\Services\ContributionService;
use App\Services\EntitlementService;
use App\Support\AuditService;
use App\Support\SensitiveData;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ContributionPaymentController extends Controller
{
    public function __construct(
        private readonly ContributionService $service,
        private readonly EntitlementService $entitlements,
    ) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $query = ContributionPayment::query()
            ->with([
                'bill.contributionType',
                'bill.household.headOfFamily',
                'receiver',
            ])
            ->when($request->filled('bill_id'), fn ($builder) => $builder->where('bill_id', $request->string('bill_id')->toString()))
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('method'), fn ($builder) => $builder->where('method', $request->string('method')->toString()))
            ->when($request->filled('period'), fn ($builder) => $builder->whereHas('bill', fn ($billQuery) => $billQuery->where('period', $request->string('period')->toString())))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $term = trim($request->string('q')->toString());
                $search = '%'.$term.'%';
                $canViewSensitive = TenantContext::can('sensitive.view');

                $builder->where(function ($query) use ($term, $search, $canViewSensitive): void {
                    $query->where('reference', 'like', $search)
                        ->orWhereHas('bill.household', function ($householdQuery) use ($term, $search, $canViewSensitive): void {
                            $householdQuery->where('address', 'like', $search)
                                ->orWhereHas('residents', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search));

                            if ($canViewSensitive && preg_match('/^\d{16}$/', $term)) {
                                $householdQuery->orWhere('kk_hash', SensitiveData::hash($term));
                            }

                            if (preg_match('/^\d{4}$/', $term)) {
                                $householdQuery->orWhere('kk_last4', $term);
                            }
                        });
                });
            })
            ->latest('paid_at');

        $paginator = $query->paginate($request->integer('per_page', 15))->withQueryString();

        $valid = ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Valid)
            ->when($request->filled('period'), fn ($builder) => $builder->whereHas('bill', fn ($billQuery) => $billQuery->where('period', $request->string('period')->toString())))
            ->sum('amount');

        $cancelled = ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Cancelled)
            ->when($request->filled('period'), fn ($builder) => $builder->whereHas('bill', fn ($billQuery) => $billQuery->where('period', $request->string('period')->toString())))
            ->sum('amount');

        $periods = ContributionPayment::query()
            ->join('contribution_bills', 'contribution_bills.id', '=', 'contribution_payments.bill_id')
            ->where('contribution_payments.tenant_id', TenantContext::id())
            ->select('contribution_bills.period')
            ->distinct()
            ->orderByDesc('contribution_bills.period')
            ->limit(24)
            ->pluck('contribution_bills.period');

        return ContributionPaymentResource::collection($paginator)->additional([
            'summary' => [
                'valid_total' => (float) $valid,
                'cancelled_total' => (float) $cancelled,
            ],
            'periods' => $periods,
        ]);
    }

    public function store(RecordPaymentRequest $request, ContributionBill $bill): JsonResponse
    {
        $data = $request->validated();
        unset($data['proof']);

        if ($request->hasFile('proof')) {
            if (! $this->entitlements->withinStorageLimit(TenantContext::tenant(), (int) $request->file('proof')->getSize())) {
                throw ValidationException::withMessages([
                    'proof' => 'Kuota penyimpanan paket RT tidak mencukupi untuk mengunggah bukti ini.',
                ]);
            }

            $data['proof_path'] = $request->file('proof')->store('payment-proofs', 'local');
        }

        $payment = $this->service->recordPayment($bill, $data, $request->user());

        AuditService::forModel('contribution_payment.recorded', $payment, [
            'bill_id' => $bill->id,
            'amount' => (float) $payment->amount,
            'method' => $payment->method?->value,
        ]);

        return response()->json([
            'payment' => new ContributionPaymentResource($payment->load(['bill.contributionType', 'bill.household.headOfFamily', 'receiver'])),
            'bill' => new ContributionBillResource($bill->fresh()->load(['contributionType', 'household.headOfFamily', 'resident'])),
            'message' => 'Pembayaran berhasil dicatat.',
        ], 201);
    }

    public function proof(ContributionPayment $payment): StreamedResponse
    {
        abort_unless($payment->proof_path && Storage::disk('local')->exists($payment->proof_path), 404, 'Bukti pembayaran tidak ditemukan.');
        AuditService::forModel('contribution_payment.proof_viewed', $payment);

        $extension = pathinfo($payment->proof_path, PATHINFO_EXTENSION) ?: 'bin';

        return Storage::disk('local')->download($payment->proof_path, 'bukti-pembayaran-'.$payment->id.'.'.$extension);
    }

    public function cancel(ContributionPayment $payment): JsonResponse
    {
        $this->service->cancelPayment($payment);

        AuditService::forModel('contribution_payment.cancelled', $payment, [
            'bill_id' => $payment->bill_id,
            'amount' => (float) $payment->amount,
        ]);

        return response()->json([
            'payment' => new ContributionPaymentResource($payment->fresh()->load(['bill.contributionType', 'bill.household.headOfFamily', 'receiver'])),
            'message' => 'Pembayaran dibatalkan dan tetap tercatat dalam jejak audit.',
        ]);
    }
}
