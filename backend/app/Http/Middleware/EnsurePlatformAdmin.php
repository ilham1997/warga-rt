<?php

namespace App\Http\Middleware;

use App\Support\AuditService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePlatformAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()?->is_platform_admin || $request->user()?->platform_active === false) {
            abort(403, 'Akses khusus superadmin platform.');
        }

        if (! $request->user()->hasMfaEnabled()) {
            abort(403, 'MFA wajib diaktifkan sebelum mengakses konsol platform.');
        }

        AuditService::log('platform.access', 'platform', null, [
            'method' => $request->method(),
            'path' => '/'.$request->path(),
            'role' => $request->user()->platform_role ?: 'superadmin',
        ], null, $request->user());

        return $next($request);
    }
}
