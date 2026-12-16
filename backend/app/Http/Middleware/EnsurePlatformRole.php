<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePlatformRole
{
    public function handle(Request $request, Closure $next, string $role = 'superadmin'): Response
    {
        $user = $request->user();

        if (! $user?->is_platform_admin) {
            abort(403, 'Akses khusus platform.');
        }

        if ($user->platform_active === false) {
            abort(403, 'Akun platform dinonaktifkan.');
        }

        $currentRole = $user->platform_role ?: 'superadmin';

        if ($role !== '' && $currentRole !== $role) {
            abort(403, 'Peran akun platform tidak memiliki izin untuk tindakan ini.');
        }

        return $next($request);
    }
}
