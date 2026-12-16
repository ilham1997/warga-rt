<?php

namespace App\Http\Middleware;

use App\Services\EntitlementService;
use App\Support\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureFeature
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function handle(Request $request, Closure $next, string $feature): Response
    {
        $tenant = TenantContext::tenant();

        if ($tenant === null) {
            return $next($request);
        }

        if (! $this->entitlements->allows($tenant, $feature)) {
            abort(403, 'Fitur '.$feature.' tidak termasuk dalam paket RT saat ini.');
        }

        return $next($request);
    }
}
