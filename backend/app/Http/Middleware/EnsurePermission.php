<?php

namespace App\Http\Middleware;

use App\Enums\TenantRole;
use App\Services\EntitlementService;
use App\Support\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePermission
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function handle(Request $request, Closure $next, string $permission): Response
    {
        if (! TenantContext::can($permission)) {
            abort(403, 'Anda tidak memiliki izin untuk tindakan ini.');
        }

        $tenant = TenantContext::tenant();

        if ($tenant !== null) {
            $module = match (true) {
                str_starts_with($permission, 'households.') => 'households',
                str_starts_with($permission, 'residents.') => 'residents',
                str_starts_with($permission, 'contributions.') => 'contributions',
                str_starts_with($permission, 'social.') => 'social',
                str_starts_with($permission, 'exports.') => 'exports',
                str_starts_with($permission, 'letters.') => 'letters',
                str_starts_with($permission, 'letter_templates.') => 'templates',
                str_starts_with($permission, 'letter_applications.') => 'letters',
                str_starts_with($permission, 'citizen_submissions.') => 'portal',
                str_starts_with($permission, 'portal.') => 'portal',
                default => null,
            };

            $features = $this->entitlements->features($tenant);
            $modules = $features['modules'] ?? null;
            $ownerPostExpiry = TenantContext::hasRole(TenantRole::Owner) && $this->entitlements->inPostExpiryGrace($tenant);

            if ($module !== null && $modules !== null && trim($modules) !== '') {
                $allowed = array_map('trim', explode(',', $modules));

                if (! in_array($module, $allowed, true)) {
                    abort(403, 'Modul '.$module.' tidak termasuk dalam paket RT saat ini.');
                }
            }

            if (str_starts_with($permission, 'exports.') && ! $this->entitlements->allowsDataExport($tenant, TenantContext::hasRole(TenantRole::Owner))) {
                abort(403, 'Fitur ekspor data tidak termasuk dalam paket RT saat ini.');
            }

            $isAdvancedReport = $request->is('api/v1/reports/finance')
                || $request->is('api/v1/reports/social')
                || $request->is('api/v1/reports/households');

            if ($isAdvancedReport && ! $this->entitlements->allows($tenant, 'advanced_reports') && ! $ownerPostExpiry) {
                abort(403, 'Laporan lanjutan tidak termasuk dalam paket RT saat ini.');
            }
        }

        return $next($request);
    }
}
