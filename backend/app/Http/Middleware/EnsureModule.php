<?php

namespace App\Http\Middleware;

use App\Services\EntitlementService;
use App\Support\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureModule
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function handle(Request $request, Closure $next, string $module): Response
    {
        $tenant = TenantContext::tenant();

        if ($tenant === null) {
            return $next($request);
        }

        $modules = $this->entitlements->features($tenant)['modules'] ?? null;

        if ($modules === null || trim($modules) === '') {
            return $next($request);
        }

        $allowed = array_map('trim', explode(',', $modules));

        if (! in_array($module, $allowed, true)) {
            abort(403, 'Modul '.$module.' tidak termasuk dalam paket RT saat ini.');
        }

        return $next($request);
    }
}
