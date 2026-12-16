<?php

namespace App\Support;

use App\Enums\TenantRole;
use App\Models\Tenant;
use App\Models\TenantUser;

final class TenantContext
{
    private static ?Tenant $tenant = null;

    private static ?TenantUser $membership = null;

    public static function set(Tenant $tenant, TenantUser $membership): void
    {
        self::$tenant = $tenant;
        self::$membership = $membership;
    }

    public static function reset(): void
    {
        self::$tenant = null;
        self::$membership = null;
    }

    public static function tenant(): ?Tenant
    {
        return self::$tenant;
    }

    public static function membership(): ?TenantUser
    {
        return self::$membership;
    }

    public static function id(): ?string
    {
        return self::$tenant?->id;
    }

    public static function has(): bool
    {
        return self::$tenant !== null;
    }

    /**
     * @return array<int, TenantRole>
     */
    public static function roles(): array
    {
        if (self::$membership === null) {
            return [];
        }

        $roles = collect(self::$membership->roles ?? [])
            ->map(fn ($role) => $role instanceof TenantRole ? $role : TenantRole::tryFrom((string) $role))
            ->filter()
            ->values()
            ->all();

        if ($roles === [] && self::$membership->role !== null) {
            $roles = [self::$membership->role];
        }

        return $roles;
    }

    public static function hasRole(TenantRole $role): bool
    {
        return in_array($role, self::roles(), true);
    }

    public static function role(): ?TenantRole
    {
        return self::$membership?->role;
    }

    public static function hasSocialAccess(): bool
    {
        if (self::$membership === null) {
            return false;
        }

        foreach (self::roles() as $role) {
            if (in_array($role, [TenantRole::Owner, TenantRole::Admin], true)) {
                return true;
            }
        }

        return (bool) self::$membership->social_access;
    }

    public static function can(string $permission): bool
    {
        if (self::$membership === null) {
            return false;
        }

        return PermissionService::rolesHave(
            self::roles(),
            $permission,
            self::hasSocialAccess(),
        );
    }
}
