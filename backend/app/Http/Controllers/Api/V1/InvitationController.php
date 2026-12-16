<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\TenantRole;
use App\Http\Controllers\Controller;
use App\Models\PrivacyConsent;
use App\Models\TenantUser;
use App\Models\UserInvitation;
use App\Services\EntitlementService;
use App\Support\AuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class InvitationController extends Controller
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function show(string $token): JsonResponse
    {
        $invitation = $this->findInvitation($token);

        return response()->json([
            'invitation' => [
                'email' => $invitation->email,
                'tenant_name' => $invitation->tenant?->name,
                'role_labels' => collect($invitation->roles ?: [$invitation->role])
                    ->map(fn ($role) => TenantRole::tryFrom($role)?->label() ?? $role)
                    ->all(),
                'expires_at' => $invitation->expires_at?->toIso8601String(),
            ],
        ]);
    }

    public function accept(Request $request, string $token): JsonResponse
    {
        $data = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'privacy_accepted' => ['required', 'accepted'],
        ]);

        $invitation = $this->findInvitation($token);

        DB::transaction(function () use ($invitation, $data, $request): void {
            $tenant = $invitation->tenant;
            $user = $invitation->user;
            $membership = TenantUser::query()
                ->where('tenant_id', $invitation->tenant_id)
                ->where('user_id', $invitation->user_id)
                ->first();

            $activeUsers = TenantUser::query()
                ->where('tenant_id', $tenant->id)
                ->where('status', 'active')
                ->count();

            $wasActive = $membership?->status?->value === 'active';
            $limit = $this->entitlements->activeSource($tenant) !== null
                ? $this->entitlements->limit($tenant, 'max_users')
                : null;

            if (! $wasActive && $limit !== null && $activeUsers >= $limit) {
                throw ValidationException::withMessages([
                    'password' => 'Kuota pengguna paket RT sudah penuh. Hubungi pemilik RT untuk meningkatkan paket.',
                ]);
            }

            $user->update(['password' => $data['password']]);
            $user->tokens()->delete();

            if ($membership !== null) {
                $membership->update([
                    'role' => $invitation->role,
                    'roles' => $invitation->roles ?: [$invitation->role],
                    'social_access' => (bool) $invitation->social_access,
                    'status' => 'active',
                    'joined_at' => $membership->joined_at ?? now(),
                ]);
            } else {
                $membership = TenantUser::create([
                    'tenant_id' => $tenant->id,
                    'user_id' => $user->id,
                    'role' => $invitation->role,
                    'roles' => $invitation->roles ?: [$invitation->role],
                    'social_access' => (bool) $invitation->social_access,
                    'status' => 'active',
                    'joined_at' => now(),
                ]);
            }

            $invitation->update(['accepted_at' => now()]);

            UserInvitation::query()
                ->where('tenant_id', $invitation->tenant_id)
                ->where('user_id', $invitation->user_id)
                ->whereKeyNot($invitation->id)
                ->whereNull('accepted_at')
                ->update(['accepted_at' => now()]);

            AuditService::log('tenant_user.invitation_accepted', TenantUser::class, $membership?->id, [
                'email' => $user->email,
            ], $tenant->id, $user);

            PrivacyConsent::create([
                'tenant_id' => $tenant->id,
                'user_id' => $user->id,
                'policy_version' => (string) config('privacy.policy_version', '1.0'),
                'accepted_at' => now(),
                'ip_address' => $request->ip(),
                'user_agent' => substr((string) $request->userAgent(), 0, 255),
            ]);
        });

        return response()->json([
            'email' => $invitation->email,
            'message' => 'Undangan diterima. Akun Anda sudah aktif, silakan masuk.',
        ]);
    }

    private function findInvitation(string $token): UserInvitation
    {
        $invitation = UserInvitation::query()
            ->with(['tenant', 'user'])
            ->where('token_hash', hash('sha256', $token))
            ->whereNull('accepted_at')
            ->where('expires_at', '>', now())
            ->first();

        if ($invitation === null) {
            throw ValidationException::withMessages([
                'token' => 'Tautan undangan tidak valid, sudah digunakan, atau sudah kedaluwarsa.',
            ]);
        }

        return $invitation;
    }
}
