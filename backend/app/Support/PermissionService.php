<?php

namespace App\Support;

use App\Enums\TenantRole;

final class PermissionService
{
    /**
     * @var array<int, string>
     */
    public const PERMISSIONS = [
        'dashboard.view',
        'households.view',
        'households.manage',
        'residents.view',
        'residents.manage',
        'status_histories.manage',
        'contributions.view',
        'contributions.manage',
        'social.view',
        'social.manage',
        'users.view',
        'users.manage',
        'settings.view',
        'settings.manage',
        'subscription.view',
        'subscription.manage',
        'audit.view',
        'reports.population',
        'reports.finance',
        'reports.social',
        'exports.population',
        'exports.finance',
        'exports.social',
        'letters.view',
        'letters.manage',
        'letter_templates.view',
        'letter_templates.manage',
        'letter_applications.view',
        'letter_applications.manage',
        'citizen_submissions.view',
        'citizen_submissions.manage',
        'portal.view',
        'portal.submit',
        'coordinates.manage',
        'sensitive.view',
    ];

    /**
     * @return array<int, string>
     */
    public static function forRole(TenantRole $role, bool $socialAccess = false): array
    {
        $permissions = match ($role) {
            TenantRole::Owner => self::PERMISSIONS,
            TenantRole::Admin => array_values(array_diff(self::PERMISSIONS, ['subscription.manage', 'sensitive.view', 'letters.view', 'letters.manage', 'portal.view', 'portal.submit', 'coordinates.manage'])),
            TenantRole::Treasurer => [
                'dashboard.view',
                'households.view',
                'residents.view',
                'contributions.view',
                'contributions.manage',
                'reports.finance',
                'exports.finance',
                'subscription.view',
            ],
            TenantRole::DataOfficer => [
                'dashboard.view',
                'households.view',
                'households.manage',
                'residents.view',
                'residents.manage',
                'status_histories.manage',
                'contributions.view',
                'reports.population',
                'exports.population',
            ],
            TenantRole::Viewer => [
                'dashboard.view',
                'households.view',
                'residents.view',
                'contributions.view',
                'reports.population',
            ],
            TenantRole::Resident => [
                'portal.view',
                'portal.submit',
            ],
        };

        if ($socialAccess && in_array($role, [TenantRole::DataOfficer, TenantRole::Treasurer], true)) {
            $permissions = array_merge($permissions, [
                'social.view',
                'social.manage',
                'reports.social',
                'exports.social',
            ]);
        }

        return array_values(array_unique($permissions));
    }

    public static function roleHas(TenantRole $role, string $permission, bool $socialAccess = false): bool
    {
        return in_array($permission, self::forRole($role, $socialAccess), true);
    }

    /**
     * @param  array<int, TenantRole|string>  $roles
     * @return array<int, string>
     */
    public static function forRoles(array $roles, bool $socialAccess = false): array
    {
        $permissions = [];

        foreach ($roles as $role) {
            if (is_string($role)) {
                $role = TenantRole::tryFrom($role);
            }

            if ($role instanceof TenantRole) {
                $permissions = array_merge($permissions, self::forRole($role, $socialAccess));
            }
        }

        return array_values(array_unique($permissions));
    }

    /**
     * @param  array<int, TenantRole|string>  $roles
     */
    public static function rolesHave(array $roles, string $permission, bool $socialAccess = false): bool
    {
        return in_array($permission, self::forRoles($roles, $socialAccess), true);
    }
}
