<?php

namespace App\Http\Middleware;

use App\Services\EntitlementService;
use App\Support\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureTenantWritable
{
    public function __construct(private readonly EntitlementService $entitlements) {}

    public function handle(Request $request, Closure $next): Response
    {
        $tenant = TenantContext::tenant();

        if ($tenant === null) {
            abort(403, 'Ruang kerja RT tidak ditemukan.');
        }

        $hasActiveEntitlement = $this->entitlements->activeSource($tenant) !== null;

        if (! $tenant->isWritable() || ! $hasActiveEntitlement) {
            abort(403, 'Masa aktif RT sedang dibatasi. Perbarui langganan untuk melakukan perubahan data.');
        }

        return $next($request);
    }
}
