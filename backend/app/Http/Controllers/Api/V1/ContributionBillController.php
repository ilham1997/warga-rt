<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\BillStatus;
use App\Enums\ContributionPaymentStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Contribution\GenerateBillsRequest;
use App\Http\Requests\Contribution\StoreBillRequest;
use App\Http\Requests\Contribution\UpdateBillRequest;
use App\Http\Resources\ContributionBillResource;
use App\Models\ContributionBill;
use App\Models\ContributionPayment;
use App\Models\ContributionType;
use App\Models\Resident;
use App\Services\ContributionService;
use App\Support\AuditService;
use App\Support\SensitiveData;
use App\Support\TenantContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class ContributionBillController extends Controller
{
    public function __construct(private readonly ContributionService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $query = $this->filteredQuery($request)
            ->with([
                'contributionType',
                'household.headOfFamily',
                'resident',
            ])
            ->withSum(['payments as paid_total' => fn ($payments) => $payments->where('status', ContributionPaymentStatus::Valid)], 'amount')
            ->orderByDesc('due_date')
            ->orderByDesc('created_at');

        $paginator = $query->paginate($request->integer('per_page', 15))->withQueryString();

        $summaryQuery = $this->filteredQuery($request)
            ->where('status', '!=', BillStatus::Cancelled);

        $billed = (float) (clone $summaryQuery)->selectRaw('COALESCE(SUM(amount + adjustment), 0) as total')->value('total');
        $paid = (float) ContributionPayment::query()
            ->where('status', ContributionPaymentStatus::Valid)
            ->whereIn('bill_id', (clone $summaryQuery)->select('id'))
            ->sum('amount');

        $statusCounts = $this->filteredQuery($request)
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $periods = ContributionBill::query()
            ->select('period')
            ->distinct()
            ->orderByDesc('period')
            ->limit(24)
            ->pluck('period');

        return ContributionBillResource::collection($paginator)->additional([
            'summary' => [
                'billed' => $billed,
                'paid' => $paid,
                'outstanding' => max(0, round($billed - $paid, 2)),
                'total' => (int) $statusCounts->sum(),
                'paid_count' => (int) ($statusCounts[BillStatus::Paid->value] ?? 0),
                'partial_count' => (int) ($statusCounts[BillStatus::Partial->value] ?? 0),
                'unpaid_count' => (int) ($statusCounts[BillStatus::Unpaid->value] ?? 0),
                'cancelled_count' => (int) ($statusCounts[BillStatus::Cancelled->value] ?? 0),
            ],
            'periods' => $periods,
        ]);
    }

    public function show(ContributionBill $bill): JsonResponse
    {
        $bill->load([
            'contributionType',
            'household.headOfFamily',
            'household.residents',
            'resident',
            'payments' => fn ($query) => $query->with('receiver')->latest('paid_at'),
        ]);

        return response()->json(['bill' => new ContributionBillResource($bill)]);
    }

    public function store(StoreBillRequest $request): JsonResponse
    {
        $data = $request->validated();
        $this->ensureResidentMatchesHousehold($data);

        $exists = ContributionBill::query()
            ->where('contribution_type_id', $data['contribution_type_id'])
            ->where('period', $data['period'])
            ->where('household_id', $data['household_id'])
            ->when(
                empty($data['resident_id']),
                fn ($query) => $query->whereNull('resident_id'),
                fn ($query) => $query->where('resident_id', $data['resident_id']),
            )
            ->where('status', '!=', BillStatus::Cancelled)
            ->exists();

        if ($exists) {
            throw ValidationException::withMessages([
                'period' => 'Tagihan untuk target dan periode ini sudah ada.',
            ]);
        }

        $bill = ContributionBill::create([
            ...$data,
            'tenant_id' => TenantContext::id(),
            'adjustment' => $data['adjustment'] ?? 0,
            'status' => BillStatus::Unpaid,
        ]);

        AuditService::forModel('contribution_bill.created', $bill, [
            'period' => $bill->period,
            'amount' => (float) $bill->amount,
        ]);

        return response()->json([
            'bill' => new ContributionBillResource($bill->load(['contributionType', 'household.headOfFamily', 'resident'])),
            'message' => 'Tagihan berhasil dibuat.',
        ], 201);
    }

    public function update(UpdateBillRequest $request, ContributionBill $bill): JsonResponse
    {
        if ($bill->status === BillStatus::Cancelled) {
            throw ValidationException::withMessages([
                'bill' => 'Tagihan yang dibatalkan tidak dapat diubah.',
            ]);
        }

        $data = $request->validated();
        $newNet = round((float) $data['amount'] + (float) ($data['adjustment'] ?? 0), 2);
        $paid = $bill->paidTotal();

        if ($newNet < $paid) {
            throw ValidationException::withMessages([
                'amount' => 'Nominal tagihan tidak boleh lebih kecil dari total pembayaran sah (Rp '.number_format($paid, 0, ',', '.').').',
            ]);
        }

        $bill->update([
            'amount' => $data['amount'],
            'adjustment' => $data['adjustment'] ?? 0,
            'due_date' => $data['due_date'],
            'notes' => $data['notes'] ?? null,
        ]);
        $bill->refresh()->recalculateStatus();

        AuditService::forModel('contribution_bill.updated', $bill, ['period' => $bill->period]);

        return response()->json([
            'bill' => new ContributionBillResource($bill->load(['contributionType', 'household.headOfFamily', 'resident'])),
            'message' => 'Tagihan diperbarui.',
        ]);
    }

    public function generate(GenerateBillsRequest $request): JsonResponse
    {
        $data = $request->validated();
        $type = ContributionType::query()->findOrFail($data['contribution_type_id']);

        if (! $type->is_active) {
            throw ValidationException::withMessages([
                'contribution_type_id' => 'Jenis iuran ini sedang tidak aktif.',
            ]);
        }

        $result = $this->service->generateBills(
            TenantContext::tenant(),
            $type,
            $data['period'],
            $data['due_date'] ?? null,
            $data['household_ids'] ?? null,
        );

        AuditService::log('contribution_bill.generated', ContributionBill::class, null, [
            'contribution_type' => $type->name,
            'period' => $data['period'],
            'created' => $result['created'],
            'skipped' => $result['skipped'],
        ], TenantContext::id());

        return response()->json([
            'created' => $result['created'],
            'skipped' => $result['skipped'],
            'message' => $result['created'].' tagihan dibuat, '.$result['skipped'].' dilewati karena sudah ada.',
        ]);
    }

    public function cancel(ContributionBill $bill): JsonResponse
    {
        $this->service->cancelBill($bill);

        AuditService::forModel('contribution_bill.cancelled', $bill);

        return response()->json([
            'bill' => new ContributionBillResource($bill->fresh()->load(['contributionType', 'household.headOfFamily', 'resident'])),
            'message' => 'Tagihan dibatalkan.',
        ]);
    }

    private function filteredQuery(Request $request): Builder
    {
        return ContributionBill::query()
            ->when($request->filled('period'), fn ($builder) => $builder->where('period', $request->string('period')->toString()))
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('contribution_type_id'), fn ($builder) => $builder->where('contribution_type_id', $request->string('contribution_type_id')->toString()))
            ->when($request->boolean('arrears'), fn ($builder) => $builder->whereIn('status', [BillStatus::Unpaid, BillStatus::Partial]))
            ->when($request->filled('household_id'), fn ($builder) => $builder->where('household_id', $request->string('household_id')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $term = trim($request->string('q')->toString());
                $search = '%'.$term.'%';
                $canViewSensitive = TenantContext::can('sensitive.view');

                $builder->where(function ($query) use ($term, $search, $canViewSensitive): void {
                    $query->whereHas('resident', fn ($residentQuery) => $residentQuery->where('full_name', 'like', $search))
                        ->orWhereHas('household', function ($householdQuery) use ($term, $search, $canViewSensitive): void {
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
            });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function ensureResidentMatchesHousehold(array $data): void
    {
        if (empty($data['resident_id'])) {
            return;
        }

        $matches = Resident::query()
            ->whereKey($data['resident_id'])
            ->where('household_id', $data['household_id'])
            ->exists();

        if (! $matches) {
            throw ValidationException::withMessages([
                'resident_id' => 'Warga yang dipilih bukan anggota KK tersebut.',
            ]);
        }
    }
}
