<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\TenantRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Tenant\StoreTenantUserRequest;
use App\Http\Requests\Tenant\UpdateTenantUserRequest;
use App\Http\Resources\TenantUserResource;
use App\Models\TenantUser;
use App\Services\EntitlementService;
use App\Services\InvitationService;
use App\Support\AuditService;
use App\Support\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class TenantUserController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function index(Request $request): JsonResponse
    {
        $query = TenantUser::query()
            ->where('tenant_id', TenantContext::id())
            ->with('user')
            ->when($request->filled('role'), fn ($builder) => $builder->where('role', $request->string('role')->toString()))
            ->when($request->filled('status'), fn ($builder) => $builder->where('status', $request->string('status')->toString()))
            ->when($request->filled('q'), function ($builder) use ($request): void {
                $search = '%'.$request->string('q')->toString().'%';
                $builder->whereHas('user', function ($query) use ($search): void {
                    $query->where('name', 'like', $search)->orWhere('email', 'like', $search);
                });
            });

        $query->orderByRaw("FIELD(role, 'owner', 'admin', 'treasurer', 'data_officer', 'viewer')");

        return response()->json([
            ...$query->paginate(20)->toArray(),
            'quotas' => $this->entitlements->quotas(TenantContext::tenant()),
        ]);
    }

    public function show(string $membership): JsonResponse
    {
        return response()->json([
            'membership' => new TenantUserResource($this->findMembership($membership)),
        ]);
    }

    public function store(StoreTenantUserRequest $request, InvitationService $invitations): JsonResponse
    {
        $tenant = TenantContext::tenant();
        $data = $request->validated();

        if (! $this->entitlements->isWithinQuota($tenant, 'users')) {
            throw ValidationException::withMessages([
                'role' => 'Kuota pengguna paket saat ini sudah penuh. Nonaktifkan pengguna lain atau tingkatkan paket.',
            ]);
        }

        $role = TenantRole::from($data['role']);
        $result = $invitations->invite(
            $tenant,
            $data['name'],
            $data['email'],
            $role,
            $data['roles'] ?? [$role->value],
            $request->user(),
            (bool) ($data['social_access'] ?? false),
        );

        $membership = $result['membership'];

        AuditService::forModel('tenant_user.invited', $membership, [
            'role' => $role->value,
            'email' => $result['user']->email,
            'expires_at' => $result['invitation']->expires_at?->toIso8601String(),
        ]);

        return response()->json([
            'membership' => new TenantUserResource($membership->load('user')),
            'invitation_url' => $result['invitation_url'],
            'expires_at' => $result['invitation']->expires_at?->toIso8601String(),
            'message' => 'Undangan pengguna berhasil dibuat. Tautan undangan telah dikirim melalui email.',
        ], 201);
    }

    public function update(UpdateTenantUserRequest $request, string $membership): JsonResponse
    {
        $membership = $this->findMembership($membership);
        $this->ensureNotOwner($membership);

        $data = $request->validated();
        $user = $membership->user;

        if (isset($data['name'])) {
            $user->update(['name' => $data['name']]);
        }

        if (! empty($data['password'])) {
            $user->update(['password' => Hash::make($data['password'])]);
            $user->tokens()->delete();
        }

        if ($membership->user_id === $request->user()->id && ($data['status'] ?? null) === 'inactive') {
            throw ValidationException::withMessages([
                'status' => 'Anda tidak dapat menonaktifkan akun sendiri.',
            ]);
        }

        $updates = [];

        if (isset($data['role'])) {
            $updates['role'] = TenantRole::from($data['role']);
            $updates['roles'] = [$data['role']];
        }

        if (isset($data['roles'])) {
            $roles = collect($data['roles'])->unique()->values()->all();

            if (isset($data['role']) && ! in_array($data['role'], $roles, true)) {
                $roles[] = $data['role'];
            }

            $updates['roles'] = $roles;

            if (! isset($data['role']) && $roles !== []) {
                $updates['role'] = TenantRole::from($roles[0]);
            }
        }

        if (isset($data['status'])) {
            $updates['status'] = $data['status'];
        }

        if (array_key_exists('social_access', $data)) {
            $updates['social_access'] = (bool) $data['social_access'];
        }

        $membership->update($updates);

        AuditService::forModel('tenant_user.updated', $membership, [
            'role' => $membership->role?->value,
            'status' => $membership->status?->value,
            'social_access' => (bool) $membership->social_access,
        ]);

        return response()->json([
            'membership' => new TenantUserResource($membership->fresh()->load('user')),
            'message' => 'Data pengguna diperbarui.',
        ]);
    }

    public function destroy(Request $request, string $membership): JsonResponse
    {
        $membership = $this->findMembership($membership);
        $this->ensureNotOwner($membership);

        if ($membership->user_id === $request->user()->id) {
            throw ValidationException::withMessages([
                'membership' => 'Anda tidak dapat menonaktifkan akun sendiri.',
            ]);
        }

        $membership->update(['status' => 'inactive']);

        AuditService::forModel('tenant_user.deactivated', $membership, ['role' => $membership->role?->value]);

        return response()->json(['message' => 'Pengguna dinonaktifkan.']);
    }

    private function findMembership(string $id): TenantUser
    {
        return TenantUser::query()
            ->where('tenant_id', TenantContext::id())
            ->whereKey($id)
            ->with('user')
            ->firstOrFail();
    }

    private function ensureNotOwner(TenantUser $membership): void
    {
        if ($membership->role === TenantRole::Owner) {
            throw ValidationException::withMessages([
                'membership' => 'Akun pemilik/ketua RT tidak dapat diubah melalui menu ini.',
            ]);
        }
    }
}
