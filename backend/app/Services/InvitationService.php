<?php

namespace App\Services;

use App\Enums\TenantRole;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Models\UserInvitation;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class InvitationService
{
    /**
     * @param  array<int, string>  $roles
     * @return array{user: User, membership: TenantUser, invitation: UserInvitation, invitation_url: string}
     */
    public function invite(
        Tenant $tenant,
        string $name,
        string $email,
        TenantRole $role,
        array $roles,
        User $actor,
        bool $socialAccess = false,
        ?string $residentId = null,
    ): array {
        $user = User::query()->where('email', $email)->first();

        if ($user !== null) {
            if ($user->is_platform_admin) {
                throw ValidationException::withMessages([
                    'email' => 'Email tersebut digunakan oleh akun platform.',
                ]);
            }

            if (TenantUser::query()->where('user_id', $user->id)->exists()) {
                throw ValidationException::withMessages([
                    'email' => 'Pengguna ini sudah terhubung ke tenant/RT.',
                ]);
            }
        } else {
            $user = User::create([
                'name' => $name,
                'email' => $email,
                'password' => Str::password(40),
            ]);
        }

        $roleValues = collect($roles)
            ->map(fn ($item) => $item instanceof TenantRole ? $item->value : (string) $item)
            ->push($role->value)
            ->unique()
            ->values()
            ->all();

        $membership = TenantUser::create([
            'tenant_id' => $tenant->id,
            'user_id' => $user->id,
            'resident_id' => $residentId,
            'role' => $role,
            'roles' => $roleValues,
            'status' => 'inactive',
            'social_access' => $socialAccess,
            'joined_at' => null,
        ]);

        $token = Str::random(64);
        $invitation = UserInvitation::create([
            'tenant_id' => $tenant->id,
            'user_id' => $user->id,
            'email' => $user->email,
            'token_hash' => hash('sha256', $token),
            'role' => $role->value,
            'roles' => $roleValues,
            'social_access' => $socialAccess,
            'invited_by' => $actor->id,
            'expires_at' => now()->addDays(7),
        ]);

        $invitationUrl = rtrim((string) config('app.frontend_url'), '/').'/accept-invitation?token='.$token;

        Mail::raw(
            "Halo {$user->name},\n\nAnda diundang bergabung dengan ruang kerja RT {$tenant->name} di WargaRT.\n"
            ."Buka tautan berikut untuk membuat kata sandi dan mengaktifkan akun Anda:\n{$invitationUrl}\n\n"
            .'Tautan berlaku selama 7 hari.',
            function ($message) use ($user, $tenant): void {
                $message->to($user->email)->subject('Undangan akun RT '.$tenant->name.' - WargaRT');
            },
        );

        return [
            'user' => $user,
            'membership' => $membership,
            'invitation' => $invitation,
            'invitation_url' => $invitationUrl,
        ];
    }
}
