<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ResidentStatus;
use App\Enums\TenantRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Resident\ChangeResidentStatusRequest;
use App\Http\Requests\Resident\StoreResidentRequest;
use App\Http\Requests\Resident\UpdateResidentRequest;
use App\Http\Resources\ResidentResource;
use App\Models\Resident;
use App\Models\ResidentMutation;
use App\Models\ResidentStatusHistory;
use App\Models\TenantUser;
use App\Services\EntitlementService;
use App\Services\InvitationService;
use App\Support\AuditService;
use App\Support\Masking;
use App\Support\SensitiveData;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class ResidentController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Resident::query()
            ->with(['household.headOfFamily', 'latestStatusHistory.recorder'])
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('gender'), fn ($builder) => $builder->where('gender', $request->string('gender')->toString()))
            ->when($request->filled('relationship'), fn ($builder) => $builder->where('relationship', $request->string('relationship')->toString()))
            ->when($request->filled('household_id'), fn ($builder) => $builder->where('household_id', $request->string('household_id')->toString()))
            ->when($request->boolean('moved_in'), fn ($builder) => $builder->whereNotNull('moved_in_at'))
            ->when($request->string('sort')->toString() === 'moved_in_at', fn ($builder) => $builder->orderByDesc('moved_in_at'))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $term = trim($request->string('q')->toString());
                $search = '%'.$term.'%';
                $canViewSensitive = TenantContext::can('sensitive.view');

                $builder->where(function ($query) use ($term, $search, $canViewSensitive): void {
                    $query->where('full_name', 'like', $search)
                        ->orWhere('phone', 'like', $search);

                    if ($canViewSensitive && preg_match('/^\d{16}$/', $term)) {
                        $query->orWhere('nik_hash', SensitiveData::hash($term));
                    }

                    if (preg_match('/^\d{4}$/', $term)) {
                        $query->orWhere('nik_last4', $term);
                    }
                });
            })
            ->orderByDesc('is_head_of_family')
            ->orderBy('full_name');

        $paginator = $query->paginate($request->integer('per_page', 15))->withQueryString();

        if (TenantContext::can('sensitive.view')) {
            AuditService::log('sensitive.resident_list_viewed', Resident::class, null, ['count' => $paginator->count()]);
        }

        return ResidentResource::collection($paginator)->additional([
            'stats' => [
                'total' => Resident::query()->count(),
                'active' => Resident::query()->where('status', ResidentStatus::Active)->count(),
                'male' => Resident::query()->whereNotIn('status', ['moved', 'deceased'])->where('gender', 'L')->count(),
                'female' => Resident::query()->whereNotIn('status', ['moved', 'deceased'])->where('gender', 'P')->count(),
                'needs_verification' => Resident::query()->where('status', ResidentStatus::NeedsVerification)->count(),
            ],
            'quotas' => $this->entitlements->quotas(TenantContext::tenant()),
        ]);
    }

    public function options(Request $request): JsonResponse
    {
        $term = trim($request->string('q')->toString());
        $search = '%'.$term.'%';
        $limit = min(max($request->integer('limit', 50), 1), 100);

        $residents = Resident::query()
            ->with(['household.headOfFamily'])
            ->whereNotIn('status', ['moved', 'deceased'])
            ->when($request->filled('household_id'), fn ($builder) => $builder->where('household_id', $request->string('household_id')->toString()))
            ->when($term !== '', function ($builder) use ($term, $search): void {
                $builder->where(function ($query) use ($term, $search): void {
                    $query->where('full_name', 'like', $search);

                    if (preg_match('/^\d{4}$/', $term)) {
                        $query->orWhere('nik_last4', $term);
                    }

                    if (TenantContext::can('sensitive.view') && preg_match('/^\d{16}$/', $term)) {
                        $query->orWhere('nik_hash', SensitiveData::hash($term));
                    }
                });
            })
            ->orderByDesc('is_head_of_family')
            ->orderBy('full_name')
            ->limit($limit)
            ->get();

        $canViewSensitive = TenantContext::can('sensitive.view');

        if ($canViewSensitive) {
            AuditService::log('sensitive.resident_options_viewed', Resident::class, null, ['count' => $residents->count()]);
        }

        return response()->json([
            'data' => $residents->map(fn (Resident $resident): array => [
                'id' => $resident->id,
                'full_name' => $resident->full_name,
                'nik' => $canViewSensitive ? $resident->nik : Masking::nik($resident->nik),
                'nik_full' => $canViewSensitive ? $resident->nik : null,
                'household_id' => $resident->household_id,
                'kk_number' => $canViewSensitive
                    ? $resident->household?->kk_number
                    : Masking::kkNumber($resident->household?->kk_number),
                'address' => $resident->household?->address,
                'relationship' => $resident->relationship,
                'is_head_of_family' => (bool) $resident->is_head_of_family,
            ])->values(),
        ]);
    }

    public function createAccount(Request $request, Resident $resident, InvitationService $invitations): JsonResponse
    {
        $tenant = TenantContext::tenant();

        if (! $this->entitlements->allowsResidentPortal($tenant)) {
            throw ValidationException::withMessages([
                'email' => 'Akun warga hanya tersedia pada paket Pro, Lifetime Basic, atau Lifetime Pro.',
            ]);
        }

        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
        ]);

        if (TenantUser::query()->where('tenant_id', $tenant->id)->where('resident_id', $resident->id)->exists()) {
            throw ValidationException::withMessages(['email' => 'Warga ini sudah memiliki akun portal.']);
        }

        if (! $this->entitlements->isWithinQuota($tenant, 'users')) {
            throw ValidationException::withMessages([
                'email' => 'Kuota pengguna paket sudah penuh. Tingkatkan paket untuk menambah akun warga.',
            ]);
        }

        $result = $invitations->invite(
            $tenant,
            $resident->full_name,
            $data['email'],
            TenantRole::Resident,
            [TenantRole::Resident->value],
            $request->user(),
            false,
            $resident->id,
        );

        $membership = $result['membership'];

        AuditService::forModel('resident_account.invited', $membership, [
            'resident_id' => $resident->id,
            'email' => $result['user']->email,
            'expires_at' => $result['invitation']->expires_at?->toIso8601String(),
        ]);

        return response()->json([
            'membership' => [
                'id' => $membership->id,
                'email' => $result['user']->email,
                'name' => $result['user']->name,
                'role' => $membership->role->value,
                'role_label' => $membership->role->label(),
            ],
            'invitation_url' => $result['invitation_url'],
            'expires_at' => $result['invitation']->expires_at?->toIso8601String(),
            'message' => 'Undangan akun portal warga berhasil dibuat dan dikirim melalui email.',
        ], 201);
    }

    public function show(Resident $resident): JsonResponse
    {
        $resident->load(['household.headOfFamily', 'statusHistories.recorder', 'latestStatusHistory.recorder']);

        if (TenantContext::can('sensitive.view')) {
            AuditService::forModel('sensitive.resident_viewed', $resident);
        }

        return response()->json(['resident' => new ResidentResource($resident)]);
    }

    public function store(StoreResidentRequest $request): JsonResponse
    {
        $tenant = TenantContext::tenant();

        if (! $this->entitlements->isWithinQuota($tenant, 'residents')) {
            throw ValidationException::withMessages([
                'nik' => 'Kuota warga paket saat ini sudah penuh. Tingkatkan paket untuk menambah warga.',
            ]);
        }

        $data = $request->validated();
        $this->ensureValidHeadOfFamily($data);

        $duplicateNik = Resident::query()
            ->where('nik_hash', SensitiveData::hash($data['nik']))
            ->exists();

        $resident = Resident::create([
            ...$data,
            'tenant_id' => $tenant->id,
        ]);

        ResidentStatusHistory::create([
            'tenant_id' => $tenant->id,
            'resident_id' => $resident->id,
            'status' => $resident->status,
            'effective_date' => now()->toDateString(),
            'reason' => 'Pencatatan awal',
            'recorded_by' => $request->user()->id,
        ]);

        if (! empty($resident->moved_in_at)) {
            ResidentMutation::create([
                'tenant_id' => $tenant->id,
                'resident_id' => $resident->id,
                'type' => 'arrival',
                'effective_date' => $resident->moved_in_at,
                'previous_household_id' => null,
                'new_household_id' => $resident->household_id,
                'reason' => 'Pencatatan warga datang / baru tinggal',
                'recorded_by' => $request->user()->id,
            ]);
        }

        $warnings = $duplicateNik
            ? ['NIK sudah terdaftar pada RT ini. Data tetap disimpan sebagai peringatan tanpa penggabungan otomatis.']
            : [];

        AuditService::forModel('resident.created', $resident, [
            'status' => $resident->status?->value,
            'duplicate_nik_warning' => $duplicateNik,
        ]);

        return response()->json([
            'resident' => new ResidentResource($resident->load('household.headOfFamily')),
            'warnings' => $warnings,
            'message' => $duplicateNik
                ? 'Data warga disimpan dengan peringatan: NIK sudah terdaftar pada RT ini.'
                : 'Data warga berhasil ditambahkan.',
        ], 201);
    }

    public function update(UpdateResidentRequest $request, Resident $resident): JsonResponse
    {
        $data = $request->validated();

        if (! TenantContext::can('sensitive.view')) {
            unset($data['nik']);
        }

        $headConflict = false;

        if (isset($data['household_id']) && $data['household_id'] !== $resident->household_id && $resident->is_head_of_family) {
            $targetHasHead = Resident::query()
                ->where('household_id', $data['household_id'])
                ->where('is_head_of_family', true)
                ->whereKeyNot($resident->id)
                ->exists();

            if ($targetHasHead) {
                $data['is_head_of_family'] = false;
                if (($data['relationship'] ?? $resident->relationship) === 'kepala_keluarga') {
                    $data['relationship'] = 'famili_lain';
                }
                $headConflict = true;
            }
        }

        $this->ensureValidHeadOfFamily($data, $resident);

        $duplicateNik = isset($data['nik'])
            && Resident::query()
                ->where('nik_hash', SensitiveData::hash($data['nik']))
                ->whereKeyNot($resident->id)
                ->exists();

        $previousStatus = $resident->status;
        $previousHouseholdId = $resident->household_id;
        $resident->update($data);

        if ($previousHouseholdId !== $resident->household_id) {
            ResidentMutation::create([
                'tenant_id' => $resident->tenant_id,
                'resident_id' => $resident->id,
                'type' => 'kk_change',
                'effective_date' => now()->toDateString(),
                'previous_household_id' => $previousHouseholdId,
                'new_household_id' => $resident->household_id,
                'reason' => 'Perubahan data warga',
                'recorded_by' => $request->user()->id,
            ]);
        }

        if ($previousStatus !== $resident->status) {
            $mutationType = match ($resident->status?->value) {
                'moved' => 'departure',
                'deceased' => 'death',
                'active' => 'arrival',
                default => null,
            };

            if ($mutationType !== null) {
                ResidentMutation::create([
                    'tenant_id' => $resident->tenant_id,
                    'resident_id' => $resident->id,
                    'type' => $mutationType,
                    'effective_date' => now()->toDateString(),
                    'previous_household_id' => $resident->household_id,
                    'new_household_id' => $resident->household_id,
                    'reason' => 'Perubahan data warga',
                    'recorded_by' => $request->user()->id,
                ]);
            }

            ResidentStatusHistory::create([
                'tenant_id' => $resident->tenant_id,
                'resident_id' => $resident->id,
                'status' => $resident->status,
                'effective_date' => now()->toDateString(),
                'reason' => 'Perubahan data warga',
                'recorded_by' => $request->user()->id,
            ]);
        }

        AuditService::forModel('resident.updated', $resident, [
            'status' => $resident->status?->value,
            'duplicate_nik_warning' => $duplicateNik,
        ]);

        $warnings = [];

        if ($duplicateNik) {
            $warnings[] = 'NIK sudah terdaftar pada RT ini. Data tetap disimpan sebagai peringatan tanpa penggabungan otomatis.';
        }

        if ($headConflict) {
            $warnings[] = 'Kepala keluarga tujuan sudah ada; status kepala keluarga warga ini dilepas otomatis di KK tujuan.';
        }

        return response()->json([
            'resident' => new ResidentResource($resident->fresh()->load(['household.headOfFamily', 'statusHistories.recorder'])),
            'warnings' => $warnings,
            'message' => $warnings !== []
                ? 'Data warga diperbarui dengan peringatan: '.$warnings[0]
                : 'Data warga berhasil diperbarui.',
        ]);
    }

    public function changeStatus(ChangeResidentStatusRequest $request, Resident $resident): JsonResponse
    {
        $data = $request->validated();
        $resident->update(['status' => $data['status']]);

        $history = ResidentStatusHistory::create([
            'tenant_id' => $resident->tenant_id,
            'resident_id' => $resident->id,
            'status' => $data['status'],
            'effective_date' => $data['effective_date'],
            'reason' => $data['reason'] ?? null,
            'recorded_by' => $request->user()->id,
        ]);

        $mutationType = match ($data['status']) {
            'moved' => 'departure',
            'deceased' => 'death',
            'active' => 'arrival',
            default => null,
        };

        if ($mutationType !== null) {
            if ($data['status'] === 'deceased') {
                $resident->update(['life_status' => 'deceased']);
            }

            ResidentMutation::create([
                'tenant_id' => $resident->tenant_id,
                'resident_id' => $resident->id,
                'type' => $mutationType,
                'effective_date' => $data['effective_date'],
                'previous_household_id' => $resident->household_id,
                'new_household_id' => $resident->household_id,
                'reason' => $data['reason'] ?? null,
                'recorded_by' => $request->user()->id,
            ]);
        }

        AuditService::forModel('resident.status_changed', $resident, [
            'status' => $resident->status?->value,
            'effective_date' => $data['effective_date'],
        ]);

        return response()->json([
            'resident' => new ResidentResource($resident->fresh()->load(['household.headOfFamily', 'statusHistories.recorder', 'latestStatusHistory.recorder'])),
            'history_id' => $history->id,
            'message' => 'Status kependudukan diperbarui.',
        ]);
    }

    public function destroy(Request $request, Resident $resident): JsonResponse
    {
        $resident->update(['status' => ResidentStatus::Moved]);

        ResidentStatusHistory::create([
            'tenant_id' => $resident->tenant_id,
            'resident_id' => $resident->id,
            'status' => ResidentStatus::Moved,
            'effective_date' => now()->toDateString(),
            'reason' => 'Dinonaktifkan dari daftar warga',
            'recorded_by' => $request->user()->id,
        ]);

        ResidentMutation::create([
            'tenant_id' => $resident->tenant_id,
            'resident_id' => $resident->id,
            'type' => 'departure',
            'effective_date' => now()->toDateString(),
            'previous_household_id' => $resident->household_id,
            'new_household_id' => $resident->household_id,
            'reason' => 'Dinonaktifkan dari daftar warga',
            'recorded_by' => $request->user()->id,
        ]);

        AuditService::forModel('resident.deactivated', $resident);

        return response()->json(['message' => 'Warga ditandai pindah/tidak aktif. Riwayat tetap tersimpan.']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function ensureValidHeadOfFamily(array $data, ?Resident $except = null): void
    {
        if (empty($data['is_head_of_family'])) {
            return;
        }

        if (($data['relationship'] ?? null) !== 'kepala_keluarga') {
            throw ValidationException::withMessages([
                'relationship' => 'Anggota yang ditandai kepala keluarga harus memiliki hubungan "kepala_keluarga".',
            ]);
        }

        $existing = Resident::query()
            ->where('household_id', $data['household_id'])
            ->where('is_head_of_family', true)
            ->when($except !== null, fn ($query) => $query->whereKeyNot($except->id))
            ->exists();

        if ($existing) {
            throw ValidationException::withMessages([
                'is_head_of_family' => 'KK ini sudah memiliki kepala keluarga. Ubah penanda anggota lain terlebih dahulu.',
            ]);
        }
    }
}
