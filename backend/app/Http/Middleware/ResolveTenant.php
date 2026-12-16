<?php

namespace App\Http\Middleware;

use App\Support\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ResolveTenant
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null) {
            abort(401, 'Autentikasi diperlukan.');
        }

        if ($user->is_platform_admin) {
            abort(403, 'Akun platform tidak dapat mengakses ruang kerja RT.');
        }

        $membership = $user->memberships()
            ->where('status', 'active')
            ->with('tenant')
            ->first();

        if ($membership === null || $membership->tenant === null) {
            abort(403, 'Akun tidak terhubung ke RT aktif.');
        }

        TenantContext::set($membership->tenant, $membership);

        try {
            return $next($request);
        } finally {
            TenantContext::reset();
        }
    }
}
