<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\TenantRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ChangePasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterTenantRequest;
use App\Http\Requests\Auth\UpdateProfileRequest;
use App\Http\Resources\TenantResource;
use App\Http\Resources\UserResource;
use App\Models\PrivacyConsent;
use App\Models\User;
use App\Services\EntitlementService;
use App\Services\MfaService;
use App\Services\TenantProvisioningService;
use App\Support\AuditService;
use App\Support\PermissionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function __construct(
        private readonly EntitlementService $entitlements,
        private readonly MfaService $mfa,
    ) {}

    public function register(RegisterTenantRequest $request, TenantProvisioningService $provisioner): JsonResponse
    {
        $result = $provisioner->register($request->validated());

        PrivacyConsent::create([
            'tenant_id' => $result['tenant']->id,
            'user_id' => $result['user']->id,
            'policy_version' => (string) config('privacy.policy_version', '1.0'),
            'accepted_at' => now(),
            'ip_address' => $request->ip(),
            'user_agent' => substr((string) $request->userAgent(), 0, 255),
        ]);

        $token = $result['user']->createToken('wargart-spa')->plainTextToken;

        AuditService::log(
            'auth.register',
            'tenant',
            $result['tenant']->id,
            ['plan_code' => $request->string('plan_code')->toString(), 'purchase_type' => $request->string('purchase_type')->toString()],
            $result['tenant']->id,
            $result['user'],
        );

        return response()->json($this->sessionPayload($result['user']->fresh(), $token), 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $credentials = $request->validated();

        $user = User::query()->where('email', $credentials['email'])->first();

        if ($user === null || ! Hash::check($credentials['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'Email atau kata sandi tidak sesuai.',
            ]);
        }

        if ($user->hasMfaEnabled()) {
            $otp = trim((string) ($credentials['otp'] ?? ''));

            if ($otp === '') {
                throw ValidationException::withMessages([
                    'otp' => 'Kode MFA diperlukan. Masukkan kode 6 digit dari aplikasi autentikator.',
                ]);
            }

            if (! $this->mfa->verify($user, $otp)) {
                throw ValidationException::withMessages([
                    'otp' => 'Kode MFA tidak valid atau sudah kedaluwarsa.',
                ]);
            }
        }

        if ($user->is_platform_admin) {
            if ($user->platform_active === false) {
                throw ValidationException::withMessages([
                    'email' => 'Akun platform ini sedang dinonaktifkan.',
                ]);
            }

            $token = $user->createToken('wargart-platform')->plainTextToken;

            AuditService::log('auth.login', 'user', $user->id, [], null, $user);

            return response()->json($this->sessionPayload($user, $token));
        }

        $membership = $user->memberships()
            ->where('status', 'active')
            ->with('tenant')
            ->first();

        if ($membership === null) {
            throw ValidationException::withMessages([
                'email' => 'Akun tidak memiliki keanggotaan RT aktif.',
            ]);
        }

        $token = $user->createToken('wargart-spa')->plainTextToken;

        AuditService::log('auth.login', 'user', $user->id, [], $membership->tenant_id, $user);

        return response()->json($this->sessionPayload($user, $token));
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json($this->sessionPayload($request->user()));
    }

    public function consentPrivacy(Request $request): JsonResponse
    {
        $user = $request->user();
        $version = (string) config('privacy.policy_version', '1.0');
        $membership = $user->memberships()->where('status', 'active')->first();

        PrivacyConsent::firstOrCreate(
            [
                'tenant_id' => $membership?->tenant_id,
                'user_id' => $user->id,
                'policy_version' => $version,
            ],
            [
                'accepted_at' => now(),
                'ip_address' => $request->ip(),
                'user_agent' => substr((string) $request->userAgent(), 0, 255),
            ],
        );

        AuditService::log('auth.privacy_consent_accepted', User::class, $user->id, ['policy_version' => $version], null, $user);

        return response()->json([
            'message' => 'Persetujuan kebijakan privasi versi '.$version.' telah dicatat.',
            'privacy' => ['policy_version' => $version, 'consent_current' => true],
        ]);
    }

    public function updateProfile(UpdateProfileRequest $request): JsonResponse
    {
        $user = $request->user();
        $user->update($request->validated());

        AuditService::log('auth.profile.updated', 'user', $user->id, ['fields' => array_keys($request->validated())], null, $user);

        return response()->json(['user' => new UserResource($user->fresh())]);
    }

    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $user = $request->user();

        if (! Hash::check($request->string('current_password')->toString(), $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => 'Kata sandi saat ini tidak sesuai.',
            ]);
        }

        $user->update(['password' => $request->string('password')->toString()]);
        $user->tokens()->where('id', '!=', $request->user()->currentAccessToken()?->id)->delete();

        AuditService::log('auth.password.updated', 'user', $user->id, [], null, $user);

        return response()->json(['message' => 'Kata sandi berhasil diperbarui.']);
    }

    public function mfaSetup(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user->hasMfaEnabled()) {
            throw ValidationException::withMessages(['otp' => 'MFA sudah aktif pada akun ini.']);
        }

        $secret = $user->two_factor_secret ?: $this->mfa->generateSecret();
        $user->forceFill(['two_factor_secret' => $secret])->save();

        return response()->json([
            'secret' => $secret,
            'otpauth_url' => $this->mfa->otpauthUrl($user, $secret),
            'qr_data_uri' => $this->mfa->qrDataUri($user, $secret),
        ]);
    }

    public function mfaConfirm(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate(['otp' => ['required', 'string', 'max:20']]);

        if (! $user->two_factor_secret) {
            throw ValidationException::withMessages(['otp' => 'Mulai pengaturan MFA terlebih dahulu.']);
        }

        if (! $this->mfa->verifyTotp((string) $user->two_factor_secret, $data['otp'])) {
            throw ValidationException::withMessages(['otp' => 'Kode MFA tidak valid.']);
        }

        $codes = $this->mfa->generateRecoveryCodes();
        $user->forceFill([
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => $this->mfa->hashRecoveryCodes($codes),
        ])->save();

        AuditService::log('auth.mfa.enabled', 'user', $user->id, [], null, $user);

        return response()->json([
            'recovery_codes' => $codes,
            'message' => 'MFA berhasil diaktifkan. Simpan recovery code ini di tempat aman.',
        ]);
    }

    public function mfaDisable(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'password' => ['required', 'string'],
            'otp' => ['nullable', 'string', 'max:20'],
        ]);

        if (! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['password' => 'Kata sandi tidak sesuai.']);
        }

        if ($user->hasMfaEnabled() && ! $this->mfa->verify($user, (string) ($data['otp'] ?? ''))) {
            throw ValidationException::withMessages(['otp' => 'Kode MFA tidak valid.']);
        }

        $user->forceFill([
            'two_factor_secret' => null,
            'two_factor_recovery_codes' => null,
            'two_factor_confirmed_at' => null,
        ])->save();

        AuditService::log('auth.mfa.disabled', 'user', $user->id, [], null, $user);

        return response()->json(['message' => 'MFA dinonaktifkan.']);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();
        $membership = $user->memberships()->where('status', 'active')->first();

        AuditService::log('auth.logout', 'user', $user->id, [], $membership?->tenant_id, $user);

        $user->currentAccessToken()?->delete();

        return response()->json(['message' => 'Berhasil keluar.']);
    }

    public function forgotPassword(Request $request): JsonResponse
    {
        $request->validate([
            'email' => ['required', 'email'],
        ]);

        Password::sendResetLink($request->only('email'));

        return response()->json([
            'message' => 'Jika email terdaftar, tautan pengaturan ulang kata sandi telah dikirim.',
        ]);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $status = Password::reset($data, function (User $user, string $password): void {
            $user->forceFill(['password' => $password])->save();
            $user->tokens()->delete();

            AuditService::log('auth.password.reset', 'user', $user->id, [], null, $user);
        });

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages([
                'email' => 'Tautan pengaturan ulang tidak valid atau sudah kedaluwarsa.',
            ]);
        }

        return response()->json([
            'message' => 'Kata sandi berhasil diatur ulang. Silakan masuk dengan kata sandi baru.',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function sessionPayload(User $user, ?string $token = null): array
    {
        $policyVersion = (string) config('privacy.policy_version', '1.0');
        $consentCurrent = $user->is_platform_admin
            || PrivacyConsent::query()->where('user_id', $user->id)->where('policy_version', $policyVersion)->exists();

        $payload = [
            'user' => new UserResource($user),
            'token' => $token,
            'context' => $user->is_platform_admin ? 'platform' : 'tenant',
            'tenant' => null,
            'membership' => null,
            'permissions' => [],
            'entitlement' => null,
            'privacy' => [
                'policy_version' => $policyVersion,
                'consent_current' => $consentCurrent,
            ],
        ];

        if ($user->is_platform_admin) {
            return $payload;
        }

        $membership = $user->memberships()
            ->where('status', 'active')
            ->with(['tenant', 'user'])
            ->first();

        if ($membership === null) {
            return $payload;
        }

        $tenant = $membership->tenant;
        $entitlement = $this->entitlements->overview($tenant);
        $roleValues = collect($membership->roles ?: [$membership->role->value])
            ->map(fn ($role) => $role instanceof TenantRole ? $role->value : (string) $role)
            ->values()
            ->all();
        $hasSocialAccess = collect($roleValues)->contains(fn ($role) => in_array($role, ['owner', 'admin'], true))
            || (bool) $membership->social_access;

        return [
            ...$payload,
            'tenant' => new TenantResource($tenant),
            'membership' => [
                'id' => $membership->id,
                'role' => $membership->role->value,
                'role_label' => $membership->role->label(),
                'roles' => $roleValues,
                'role_labels' => collect($roleValues)
                    ->map(fn ($role) => TenantRole::tryFrom($role)?->label() ?? $role)
                    ->all(),
                'resident_id' => $membership->resident_id,
                'social_access' => (bool) $membership->social_access,
                'joined_at' => $membership->joined_at?->toIso8601String(),
            ],
            'permissions' => PermissionService::forRoles($roleValues, $hasSocialAccess),
            'entitlement' => [
                'source' => $entitlement['source'],
                'plan' => $entitlement['plan'] ? [
                    'id' => $entitlement['plan']->id,
                    'name' => $entitlement['plan']->name,
                    'code' => $entitlement['plan']->code,
                ] : null,
                'features' => $entitlement['features'],
                'starts_at' => $entitlement['starts_at']?->toIso8601String(),
                'ends_at' => $entitlement['ends_at']?->toIso8601String(),
                'quotas' => $this->entitlements->quotas($tenant),
            ],
        ];
    }
}
